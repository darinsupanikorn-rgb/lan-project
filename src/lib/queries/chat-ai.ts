/* ------------------------------------------------------------
   Chat & ประวัติแชทผู้ช่วย AI
   (แยกจาก src/lib/queries.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { db } from "../db";
import { UserView, parseJson } from "./shared";
import { getUsersByIds } from "./users";

/* ------------------------------------------------------------
   ประวัติแชทกับผู้ช่วย AI
   ------------------------------------------------------------ */

export type AiMeta = {
  /** คำถามที่ทำให้ได้โปรเจคชุดนี้ — ใช้ต่อเรื่องตอนถาม "มีอีกไหม" */
  topic?: string;
  href?: string;
  hrefLabel?: string;
  projects?: string[];
  options?: { label: string; q: string }[];
};

export type AiMessage = {
  id: string;
  role: "user" | "bot";
  body: string;
  meta: AiMeta;
  at: string;
};

export async function aiHistory(userId: string, limit = 80): Promise<AiMessage[]> {
  const rows = await db
    .prepare(
      // เอา "ล่าสุด" มา limit แล้วเรียงกลับเป็นเก่า → ใหม่ (ไม่งั้นคุยเกิน 80 ข้อความแล้วคำตอบใหม่จะไม่โผล่)
      `SELECT * FROM (
         SELECT id, role, body, meta, created_at FROM ai_messages
         WHERE user_id = ? ORDER BY created_at DESC LIMIT ?
       ) recent ORDER BY created_at ASC`,
    )
    .all<{ id: string; role: string; body: string; meta: string | null; created_at: string }>(
      userId,
      limit,
    );

  return rows.map((r) => ({
    id: r.id,
    role: r.role === "user" ? "user" : "bot",
    body: r.body,
    meta: parseJson<AiMeta>(r.meta, {}),
    at: r.created_at,
  }));
}

/* ------------------------------------------------------------
   Chat
   ------------------------------------------------------------ */

export type Conversation = {
  user: UserView;
  last: string;
  /** ข้อความล่าสุดเป็นของเราเอง */
  lastMine: boolean;
  lastAt: string;
  unread: number;
};

export async function conversationsFor(userId: string): Promise<Conversation[]> {
  const [rows, blockedRows] = await Promise.all([
    db
      .prepare(
        `SELECT
           CASE WHEN from_id = ? THEN to_id ELSE from_id END AS other,
           body, created_at, read_at, from_id
         FROM messages
         WHERE from_id = ? OR to_id = ?
         ORDER BY created_at DESC`,
      )
      .all<{
        other: string;
        body: string;
        created_at: string;
        read_at: string | null;
        from_id: string;
      }>(userId, userId, userId),
    db
      .prepare(
        "SELECT blocked_id AS other FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?",
      )
      .all<{ other: string }>(userId, userId),
  ]);

  const blocked = new Set(blockedRows.map((r) => r.other));
  const summaryMap = new Map<string, { last: string; lastMine: boolean; lastAt: string; unread: number }>();

  for (const r of rows) {
    if (blocked.has(r.other)) continue;
    const existing = summaryMap.get(r.other);
    if (existing) {
      if (r.from_id !== userId && !r.read_at) existing.unread += 1;
      continue;
    }
    summaryMap.set(r.other, {
      last: r.body,
      lastMine: r.from_id === userId,
      lastAt: r.created_at,
      unread: r.from_id !== userId && !r.read_at ? 1 : 0,
    });
  }

  const usersById = await getUsersByIds(Array.from(summaryMap.keys()));
  const out: Conversation[] = [];
  for (const [otherId, info] of summaryMap.entries()) {
    const other = usersById.get(otherId);
    if (!other) continue;
    out.push({
      user: other,
      last: info.last,
      lastMine: info.lastMine,
      lastAt: info.lastAt,
      unread: info.unread,
    });
  }
  return out;
}

export type MessageView = {
  id: string;
  body: string;
  at: string;
  mine: boolean;
};

export async function messagesWith(userId: string, otherId: string): Promise<MessageView[]> {
  // อ่านข้อความ + ทำเครื่องหมายว่าอ่านแล้ว พร้อมกัน (คิวรีอิสระต่อกัน)
  const [rows] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM messages
         WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)
         ORDER BY created_at ASC LIMIT 200`,
      )
      .all<{ id: string; from_id: string; body: string; created_at: string }>(
        userId,
        otherId,
        otherId,
        userId,
      ),
    db
      .prepare("UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL")
      .run(new Date().toISOString(), otherId, userId),
  ]);

  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    at: r.created_at,
    mine: r.from_id === userId,
  }));
}

export async function unreadMessages(userId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM messages WHERE to_id = ? AND read_at IS NULL")
    .get<{ n: number }>(userId);
  return row?.n ?? 0;
}
