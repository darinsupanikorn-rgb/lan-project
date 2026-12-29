import "../server-only";
import { createHash } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { ensureCurrentGame } from "@/lib/queries";
import { AI_ASK_IP, GAME_DAILY_SAVE_MAX, GAME_SUBMIT_IP, attemptHash } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { cleanUgcText } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/session";

export async function askAiImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/ai");
  if (user.banned) redirect("/login?banned=1");

  const ip = await requestIp();
  if (!(await allowAttempt("ai-ask", user.id, ip, AI_ASK_IP))) redirect("/ai?error=limit");

  const q = String(formData.get("q") ?? "").trim().slice(0, 500);
  if (!q) return;

  const { assist } = await import("@/lib/ai");
  const ts = new Date().toISOString();

  await db
    .prepare(
      "INSERT INTO ai_messages (id, user_id, role, body, meta, created_at) VALUES (?, ?, 'user', ?, '{}', ?)",
    )
    .run(uid(), user.id, q, ts);

  const reply = await assist(q, user.id);
  const meta = JSON.stringify({
    href: reply.href,
    hrefLabel: reply.hrefLabel,
    projects: reply.projects.map((p) => p.slug),
    options: reply.options,
  });

  await db
    .prepare(
      "INSERT INTO ai_messages (id, user_id, role, body, meta, created_at) VALUES (?, ?, 'bot', ?, ?, ?)",
    )
    .run(uid(), user.id, reply.text, meta, new Date(Date.now() + 1).toISOString());

  revalidatePath("/ai");
  redirect("/ai#latest");
}

export async function askAiPreviewImpl(question: string) {
  const ip = await requestIp();
  const limited = !(await allowAttempt("ai-ask", "guest", ip, AI_ASK_IP));
  const q = String(question ?? "").trim().slice(0, 500);
  if (limited || !q) {
    return {
      text: "ถามบ่อยเกินไปนิดนึงครับ — รอสักครู่แล้วลองใหม่",
      projects: [],
      href: "",
      hrefLabel: "",
      options: [],
    };
  }
  const { assist } = await import("@/lib/ai");
  const reply = await assist(q, null);
  return {
    text: reply.text,
    projects: reply.projects.map((p) => ({
      slug: p.slug,
      title: p.title,
      tagline: p.tagline,
      category: p.category,
      authorName: p.author.name,
    })),
    href: reply.href,
    hrefLabel: reply.hrefLabel,
    options: reply.options ?? [],
  };
}

export async function clearAiImpl() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("DELETE FROM ai_messages WHERE user_id = ?").run(user.id);
  revalidatePath("/ai");
}

const GAME_SCORE_CAPS: Record<string, number> = {
  "math-battle": 1000,
  "mystery-box-challenge": 2000,
  "math-escape-room": 300,
  "lie-detector-quiz": 100,
  "science-lab": 500,
  "what-if-scenario": 500,
  "mini-restaurant": 2500,
  "guitar-fretboard-notes": 500,
  "buffalo-monster-rpg": 5000,
  "snake-simulator": 5000,
  "mock-exam-generator": 1000,
};
const DEFAULT_GAME_SCORE_CAP = 10000;

function bangkokDayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
}

export async function submitGameResultImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/game");
  if (user.banned) redirect("/login?banned=1");

  const win = formData.get("win") ? 1 : 0;
  const scoreRaw = Number(formData.get("score") ?? 0);
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.round(scoreRaw)) : 0;
  const note = cleanUgcText(formData.get("note"), 80, { singleLine: true });
  const token = String(formData.get("token") ?? "").trim();

  if (!win && !score && !note) redirect("/game?error=empty");
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/game?error=token");

  const ip = await requestIp();
  if (!(await allowAttempt("game-submit", user.id, ip, GAME_SUBMIT_IP))) {
    redirect("/game?error=toosoon");
  }

  const game = await ensureCurrentGame();
  if (!game) redirect("/game");
  const ts = now();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const bkkDay = bangkokDayKey();
  const openKey = attemptHash("game-open", user.id, game.id);
  const dailySaveKey = attemptHash("game-save", user.id, `${game.id}:${bkkDay}`);
  const dailyWinKey = attemptHash("game-win", user.id, `${game.id}:${bkkDay}`);

  await transaction(async (tx) => {
    await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`game-play:${game.id}:${user.id}`);

    const sess = await tx
      .prepare(
        `SELECT gs.id, gs.created_at, gs.expires_at, gs.consumed_at, gs.user_id, gs.game_id, g.project_id, p.slug
         FROM game_sessions gs
         JOIN games g ON g.id = gs.game_id
         JOIN projects p ON p.id = g.project_id
         WHERE gs.token_hash = ? FOR UPDATE OF gs`,
      )
      .get<{
        id: string;
        created_at: string;
        expires_at: string;
        consumed_at: string | null;
        user_id: string;
        game_id: string;
        project_id: string;
        slug: string;
      }>(tokenHash);
    if (
      !sess ||
      sess.user_id !== user.id ||
      sess.game_id !== game.id ||
      sess.consumed_at ||
      new Date(sess.expires_at).getTime() <= Date.now()
    ) {
      redirect("/game?error=token");
    }
    if (Date.now() - new Date(sess.created_at).getTime() < 10_000) {
      redirect("/game?error=toosoon");
    }
    const cap = GAME_SCORE_CAPS[sess.slug] ?? DEFAULT_GAME_SCORE_CAP;
    if (score > cap) redirect("/game?error=cap");

    const engaged = await tx
      .prepare(
        `SELECT 1 AS x
         WHERE EXISTS (
           SELECT 1 FROM login_attempts
           WHERE key_hash = ? AND kind = 'game-open' AND ts > now() - interval '24 hours'
         ) OR EXISTS (
           SELECT 1 FROM project_ping_dedupes
           WHERE project_id = ? AND viewer_key = ? AND day >= current_date - 1
         )`,
      )
      .get(openKey, sess.project_id, `u:${user.id}`);
    if (!engaged) redirect("/game?error=toosoon");

    const savesToday = await tx
      .prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key_hash = ? AND kind = 'game-save'")
      .get<{ n: number }>(dailySaveKey);
    if ((savesToday?.n ?? 0) >= GAME_DAILY_SAVE_MAX) {
      redirect("/game?error=toosoon");
    }

    const consumed = await tx
      .prepare("UPDATE game_sessions SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL")
      .run(ts, sess.id);
    if (!consumed.changes) redirect("/game?error=token");

    await tx
      .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'game-save')")
      .run(dailySaveKey);

    let effectiveWin = 0;
    if (win === 1) {
      const wonToday = await tx
        .prepare("SELECT 1 AS x FROM login_attempts WHERE key_hash = ? AND kind = 'game-win'")
        .get(dailyWinKey);
      if (!wonToday) {
        effectiveWin = 1;
        await tx
          .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'game-win')")
          .run(dailyWinKey);
      }
    }

    await tx
      .prepare(
        `INSERT INTO game_plays (game_id, user_id, wins, score, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(game_id, user_id) DO UPDATE SET
           wins = game_plays.wins + excluded.wins,
           score = GREATEST(game_plays.score, excluded.score),
           note = CASE
             WHEN excluded.wins > 0 OR excluded.score > game_plays.score OR (game_plays.note = '' AND excluded.note <> '')
               THEN excluded.note
             ELSE game_plays.note
           END,
           updated_at = excluded.updated_at`,
      )
      .run(game.id, user.id, effectiveWin, score, note, ts, ts);
  });

  updateTag("home-feed");
  revalidatePath("/game");
  revalidatePath("/");
  redirect("/game?saved=1");
}
