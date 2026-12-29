/* ------------------------------------------------------------
   ข่าวประจำสัปดาห์ + มินิเกมประจำสัปดาห์
   (แยกจาก src/lib/queries.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { createHash, randomBytes } from "node:crypto";
import { db, uid } from "../db";
import { sanitizeExternalHref } from "../links";
import { PLAYABLES } from "../playables";
import { weekId, weekLabel } from "../week";
import { UserView, ProjectView } from "./shared";
import { getUsersByIds } from "./users";
import { getProjectById } from "./projects-core";

/* ------------------------------------------------------------
   ข่าวประจำสัปดาห์
   ------------------------------------------------------------ */

export type NewsItem = {
  id: string;
  week: string;
  publishedAt: string;
  tag: string;
  title: string;
  body: string;
  href: string;
};

export async function weeklyNews(week?: string, limit = 12): Promise<NewsItem[]> {
  const rows = week
    ? await db
        .prepare("SELECT * FROM news WHERE week = ? ORDER BY published_at ASC LIMIT ?")
        .all<{
          id: string;
          week: string;
          published_at: string;
          tag: string | null;
          title: string;
          body: string | null;
          href: string | null;
        }>(week, limit)
    : await db
        .prepare("SELECT * FROM news ORDER BY published_at DESC LIMIT ?")
        .all<{
          id: string;
          week: string;
          published_at: string;
          tag: string | null;
          title: string;
          body: string | null;
          href: string | null;
        }>(limit);

  return rows.map((r) => ({
    id: r.id,
    week: r.week,
    publishedAt: r.published_at,
    tag: r.tag ?? "",
    title: r.title,
    body: r.body ?? "",
    href: sanitizeExternalHref(r.href),
  }));
}

/* ------------------------------------------------------------
   มินิเกมประจำสัปดาห์
   ------------------------------------------------------------ */

export type GamePlayer = {
  user: UserView;
  wins: number;
  score: number;
  note: string;
  at: string;
};

export type GameView = {
  id: string;
  week: string;
  label: string;
  featured: ProjectView | null;
  players: GamePlayer[];
  leader: GamePlayer | null;
};

type GameRow = { id: string; week: string; project_id: string; created_at: string };

/* สร้างเกมของสัปดาห์นี้ถ้ายังไม่มี (คัดเฉพาะโปรเจคเกมที่เล่นได้จริงหรือมีลิงก์ live ที่ไม่เสียก่อน) */

export async function ensureCurrentGame(): Promise<GameRow | null> {
  const week = weekId();
  const existing = await db.prepare("SELECT * FROM games WHERE week = ?").get<GameRow>(week);
  if (existing) return existing;

  const playableSlugs = Object.keys(PLAYABLES);

  // ลำดับ 1: หมวด "เกม" ที่เล่นในเว็บได้เลย (/play/*) หรือมีลิงก์ live จริงที่ไม่ใช่ '#' และไม่ dead
  let pool = await db
    .prepare(
      `SELECT p.id, p.author_id
       FROM projects p
       WHERE p.category = 'เกม'
         AND coalesce(p.moderation_status, 'approved') = 'approved'
         AND coalesce(p.link_status, 'unknown') <> 'dead'
         AND (
           p.slug = ANY(?)
           OR EXISTS (
             SELECT 1 FROM project_links pl
             WHERE pl.project_id = p.id
               AND pl.kind = 'live'
               AND pl.href IS NOT NULL
               AND trim(pl.href) <> ''
               AND trim(pl.href) <> '#'
           )
         )
       ORDER BY RANDOM()`,
    )
    .all<{ id: string; author_id: string }>(playableSlugs);

  // ลำดับ 2: fallback หมวดเกมทั่วไป
  if (!pool.length) {
    pool = await db
      .prepare(
        "SELECT id, author_id FROM projects WHERE category = 'เกม' AND coalesce(moderation_status, 'approved') = 'approved' ORDER BY RANDOM()",
      )
      .all<{ id: string; author_id: string }>();
  }

  // ลำดับ 3: fallback โปรเจคอื่นที่ approved กันหน้าพังใน DB ว่าง
  if (!pool.length) {
    pool = await db
      .prepare(
        "SELECT id, author_id FROM projects WHERE coalesce(moderation_status, 'approved') = 'approved' ORDER BY RANDOM()",
      )
      .all<{ id: string; author_id: string }>();
  }

  const featured = pool[0];
  if (!featured) return null;

  const id = `game-${week}`;
  const ts = new Date().toISOString();
  try {
    await db
      .prepare("INSERT INTO games (id, week, project_id, created_at) VALUES (?, ?, ?, ?)")
      .run(id, week, featured.id, ts);
  } catch {
    return (await db.prepare("SELECT * FROM games WHERE week = ?").get<GameRow>(week))!;
  }

  const seen = new Set<string>();
  const entrants: { id: string; author_id: string }[] = [];
  for (const p of pool) {
    if (seen.has(p.author_id)) continue;
    seen.add(p.author_id);
    entrants.push(p);
    if (entrants.length === 4) break;
  }

  const ins = db.prepare(
    `INSERT INTO game_entries (id, game_id, project_id, user_id, created_at)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  );
  for (const p of entrants) await ins.run(`entry-${id}-${p.id}`, id, p.id, p.author_id, ts);

  return (await db.prepare("SELECT * FROM games WHERE id = ?").get<GameRow>(id))!;
}

/**
 * ออก play session token สำหรับหน้า /game โดยยกเลิก token เก่าที่ยังไม่ได้ใช้ของ (userId, gameId) ทิ้งก่อนเสมอ
 * ทำให้ผู้ใช้สะสม token จากการรีเฟรชหน้าเว็บหลายรอบเพื่อยิงสแปมไม่ได้ (มี active token ได้สูงสุด 1 ใบต่อคน)
 */

export async function issueGameSession(userId: string, gameId: string): Promise<string> {
  try {
    await db
      .prepare(
        "DELETE FROM game_sessions WHERE expires_at < now() OR (user_id = ? AND game_id = ? AND consumed_at IS NULL)",
      )
      .run(userId, gameId);
    const playToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(playToken).digest("hex");
    await db
      .prepare(
        "INSERT INTO game_sessions (id, token_hash, user_id, game_id, expires_at) VALUES (?, ?, ?, ?, now() + interval '45 minutes')",
      )
      .run(uid(), tokenHash, userId, gameId);
    return playToken;
  } catch {
    return "";
  }
}

export async function currentGame(viewerId?: string | null): Promise<GameView> {
  const g = await ensureCurrentGame();
  if (!g) {
    return { id: "", week: weekId(), label: weekLabel(), featured: null, players: [], leader: null };
  }

  const [rows, featured] = await Promise.all([
    db
      .prepare(
        `SELECT gp.user_id, gp.wins, gp.score, gp.note, gp.updated_at
         FROM game_plays gp
         JOIN users u ON u.id = gp.user_id
         WHERE gp.game_id = ?
           AND coalesce(u.banned, 0) = 0
         ORDER BY gp.wins DESC, gp.score DESC, gp.updated_at ASC
         LIMIT 50`,
      )
      .all<{ user_id: string; wins: number; score: number; note: string | null; updated_at: string }>(
        g.id,
      ),
    getProjectById(g.project_id, viewerId),
  ]);

  const usersById = await getUsersByIds(rows.map((r) => r.user_id));
  const players: GamePlayer[] = [];
  for (const r of rows) {
    const user = usersById.get(r.user_id);
    if (!user) continue;
    players.push({ user, wins: r.wins, score: r.score, note: r.note ?? "", at: r.updated_at });
  }

  return {
    id: g.id,
    week: g.week,
    label: weekLabel(),
    featured,
    players,
    leader: players[0] ?? null,
  };
}
