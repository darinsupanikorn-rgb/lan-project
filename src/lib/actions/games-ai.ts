/* ------------------------------------------------------------
   AI ผู้ช่วย + มินิเกมประจำสัปดาห์
   (แยกจาก src/app/actions.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { createHash } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { ensureCurrentGame } from "@/lib/queries";
import { cleanUgcText } from "@/lib/sanitize";
import { getCurrentUser, getCurrentUserLite } from "@/lib/session";
import { AI_ASK_IP, GAME_DAILY_SAVE_MAX, GAME_SUBMIT_IP, attemptHash } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { localizeProjects } from "../translate";

/* ---------------- ผู้ช่วย AI (แชทเก็บประวัติ) ---------------- */

export type AiAnswer = {
  text: string;
  projects: { slug: string; title: string; tagline: string; category: string; authorName: string }[];
  href?: string;
  hrefLabel?: string;
  options: { label: string; q: string }[];
  /** เรื่องที่กำลังคุย — client ส่งกลับมาตอนถาม "มีอีกไหม" */
  topic?: string;
};

/**
 * ถามแชทบอท ใช้ได้ทั้งผู้เยี่ยมชมและสมาชิก (สมาชิกเก็บประวัติไว้ในบัญชี)
 * คืนเฉพาะฟิลด์ที่ต้องแสดงผล
 */

export async function askAiActionImpl(question: string, context?: { topic?: string; seen?: string[] }): Promise<AiAnswer> {
  const user = await getCurrentUserLite();
  const q = String(question ?? "").trim().slice(0, 240);
  if (!q) return { text: "พิมพ์คำถามก่อนส่งนะครับ", projects: [], options: [] };
  if (!(await allowAttempt("ai-ask", user?.id ?? "guest", await requestIp(), AI_ASK_IP))) {
    return { text: "ถามถี่เกินไปนิดนึงครับ รอสักครู่แล้วลองใหม่", projects: [], options: [] };
  }

  const { assist, isMoreRequest } = await import("@/lib/ai");
  const oldTopic = String(context?.topic ?? "").slice(0, 240);
  const seen = (Array.isArray(context?.seen) ? context.seen : []).slice(0, 60).map(String);
  const reply = await assist(q, user?.id ?? null, { topic: oldTopic, seen });
  const topic = reply.projects.length ? (isMoreRequest(q) ? oldTopic : q) : undefined;

  if (user) {
    const meta = JSON.stringify({
      href: reply.href,
      hrefLabel: reply.hrefLabel,
      projects: reply.projects.map((p) => p.slug),
      options: reply.options,
      topic,
    });
    const asked = Date.now();
    await db
      .prepare(
        `INSERT INTO ai_messages (id, user_id, role, body, meta, created_at)
         VALUES (?, ?, 'user', ?, '{}', ?), (?, ?, 'bot', ?, ?, ?)`,
      )
      .run(uid(), user.id, q, new Date(asked).toISOString(), uid(), user.id, reply.text, meta, new Date(asked + 1).toISOString());
  }

  return {
    text: reply.text,
    projects: (await localizeProjects(reply.projects)).map((p) => ({
      slug: p.slug,
      title: p.title,
      tagline: p.tagline,
      category: p.category,
      authorName: p.author.name,
    })),
    href: reply.href,
    hrefLabel: reply.hrefLabel,
    options: reply.options ?? [],
    topic,
  };
}

export async function clearAiActionImpl() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("DELETE FROM ai_messages WHERE user_id = ?").run(user.id);
  revalidatePath("/ai");
}

/* ---------------- มินิเกมประจำสัปดาห์ ---------------- */

/**
 * บันทึกผลการเล่นในโปรเจคเกมที่ถูกสุ่มสัปดาห์นี้
 * - ชนะสะสม (บวกเพิ่ม)
 * - คะแนนเก็บค่าสูงสุด
 */

/**
 * เพดานคะแนนต่อเกม (กันกรอกเลขมั่วขึ้นอันดับ 1):
 * - math-battle: ได้สูงสุด +20/ข้อ (10+streak bonus) ใน 60 วิ → เผื่อสายเทพ 1,000
 * - mystery-box-challenge: +10+3×streak/ข้อ → 2,000
 * - lie-detector-quiz: +1/ข้อถูก → 100 · guitar-fretboard-notes: +1/โน้ต → 500
 * - snake-simulator: +1/อาหาร ความเร็วจำกัด → 5,000
 * - เกมอื่น/ลิงก์ภายนอก: DEFAULT 10,000
 * หมายเหตุตามจริง: เกมฝั่ง client ยังปลอมคะแนนใต้เพดานได้ — token+cap+elapsed ช่วยยกกำแพง ไม่ใช่หลักฐานการเล่นจริง
 */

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

export function bangkokDayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
}

export async function submitGameResultActionImpl(formData: FormData) {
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

    // ต้องมีหลักฐานว่าผู้เล่นเปิดเข้าเล่นเกมจริงในรอบ 24 ชม. (ผ่าน /api/game/play หรือเข้าเล่น /play/* ที่มี kind = 'play' เท่านั้น — แค่เปิดดูหน้า /p/* ไม่นับ)
    const engaged = await tx
      .prepare(
        `SELECT 1 AS x
         WHERE EXISTS (
           SELECT 1 FROM login_attempts
           WHERE key_hash = ? AND kind = 'game-open' AND ts > now() - interval '24 hours'
         ) OR EXISTS (
           SELECT 1 FROM project_ping_dedupes
           WHERE project_id = ? AND viewer_key = ? AND kind = 'play' AND day >= (?::date - 1)
         )`,
      )
      .get(openKey, sess.project_id, `u:${user.id}`, bkkDay);
    if (!engaged) redirect("/game?error=toosoon");

    // จำกัดโควต้าส่งผลสำเร็จไม่เกิน 3 ครั้งต่อวัน (ตัวเลือกที่ 2: รองรับเกมภายนอกแต่กันปั๊มรัว)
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

    // บวกจำนวนชนะ (wins) ได้สูงสุดวันละ 1 ครั้งต่อคน (ส่งซ้ำในวันเดิมอัปเดตได้เฉพาะคะแนนสูงสุด)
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

    await tx.prepare(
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
    ).run(game.id, user.id, effectiveWin, score, note, ts, ts);
  });

  updateTag("home-feed");
  revalidatePath("/game");
  revalidatePath("/");
  redirect("/game?saved=1");
}
