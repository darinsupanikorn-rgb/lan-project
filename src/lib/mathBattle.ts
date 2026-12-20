import { randomInt } from "node:crypto";
import { db, now, uid } from "./db";
import { getUserById, type UserView } from "./queries";

/* ------------------------------------------------------------
   Math Battle ออนไลน์ (แข่งกันในแอป)
   ------------------------------------------------------------ */

export type Difficulty = "easy" | "medium" | "hard";
export type MbStatus = "waiting" | "playing" | "done";

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: "ง่าย",
  medium: "กลาง",
  hard: "ยาก",
};

export type MbPlayer = {
  user: UserView;
  score: number;
  correct: number;
  finishedAt: string;
};

export type MbRoom = {
  id: string;
  code: string;
  difficulty: Difficulty;
  seed: number;
  status: MbStatus;
  host: UserView;
  guest: UserView | null;
  startsAt: string;
  endsAt: string;
  players: MbPlayer[];
};

type RoomRow = {
  id: string;
  code: string;
  difficulty: string;
  seed: number;
  host_id: string;
  guest_id: string | null;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode(): string {
  return Array.from(
    { length: 5 },
    () => CODE_CHARS[randomInt(CODE_CHARS.length)],
  ).join("");
}

export async function createRoom(hostId: string, difficulty: Difficulty): Promise<string> {
  const id = uid();
  let code = makeCode();

  for (let i = 0; i < 5; i++) {
    const clash = await db.prepare("SELECT 1 AS x FROM mb_rooms WHERE code = ?").get(code);
    if (!clash) break;
    code = makeCode();
  }

  const seed = randomInt(2 ** 31);
  await db
    .prepare(
      `INSERT INTO mb_rooms (id, code, difficulty, seed, host_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'waiting', ?)`,
    )
    .run(id, code, difficulty, seed, hostId, now());

  return code;
}

/** เข้าห้องด้วยรหัส — คืนรหัสห้องถ้าสำเร็จ */
export async function joinRoom(rawCode: string, guestId: string): Promise<string | null> {
  const code = rawCode.trim().toUpperCase();
  const room = await db.prepare("SELECT * FROM mb_rooms WHERE code = ?").get<RoomRow>(code);
  if (!room) return null;
  if (room.host_id === guestId) return room.code;
  if (room.guest_id && room.guest_id !== guestId) return null;
  if (!room.guest_id) {
    const result = await db.prepare("UPDATE mb_rooms SET guest_id = ? WHERE id = ? AND guest_id IS NULL").run(guestId, room.id);
    if (!result.changes) return null;
  }
  return room.code;
}

export async function startRoom(code: string, hostId: string): Promise<void> {
  const room = await db
    .prepare("SELECT * FROM mb_rooms WHERE code = ?")
    .get<RoomRow>(code.trim().toUpperCase());
  if (!room || room.host_id !== hostId || room.status !== "waiting" || !room.guest_id) return;

  const ts = now();
  const ends = new Date(Date.now() + 60_000).toISOString();
  await db
    .prepare("UPDATE mb_rooms SET status = 'playing', starts_at = ?, ends_at = ? WHERE id = ?")
    .run(ts, ends, room.id);
}

export async function submitRoomScore(
  roomId: string,
  userId: string,
  score: number,
  correct: number,
): Promise<void> {
  // อย่าเชื่อคะแนนจาก client: ต้องเป็นผู้เล่นในห้องที่เริ่มแล้ว และคะแนนต้อง
  // สอดคล้องกับจำนวนข้อที่ถูก (สูงสุด 20 คะแนน/ข้อ) ตามกติกา 60 วินาที
  const room = await db
    .prepare("SELECT * FROM mb_rooms WHERE id = ? AND ? IN (host_id, guest_id)")
    .get<RoomRow>(roomId, userId);
  if (!room || room.status === "waiting") return;
  const startsAt = room.starts_at ? Date.parse(room.starts_at) : 0;
  if (!startsAt || Date.now() < startsAt) return;

  const saneCorrect = Math.max(0, Math.min(200, Math.round(correct)));
  const saneScore = Math.max(0, Math.min(Math.round(score), saneCorrect * 20, 4000));

  const ts = now();
  await db
    .prepare(
      `INSERT INTO mb_scores (room_id, user_id, score, correct, finished_at)
       SELECT id, ?, ?, ?, ? FROM mb_rooms WHERE id = ? AND ? IN (host_id, guest_id)
       ON CONFLICT (room_id, user_id) DO UPDATE SET
         score = GREATEST(mb_scores.score, excluded.score),
         correct = GREATEST(mb_scores.correct, excluded.correct),
         finished_at = excluded.finished_at`,
    )
    .run(userId, saneScore, saneCorrect, ts, roomId, userId);

  if (!room.guest_id) return;

  const done = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM mb_scores
       WHERE room_id = ? AND finished_at IS NOT NULL AND user_id IN (?, ?)`,
    )
    .get<{ n: number }>(roomId, room.host_id, room.guest_id);

  if ((done?.n ?? 0) >= 2) {
    await db.prepare("UPDATE mb_rooms SET status = 'done' WHERE id = ?").run(roomId);
  }
}

export async function getRoom(rawCode: string, viewerId?: string): Promise<MbRoom | null> {
  if (!viewerId) return null;
  const code = rawCode.trim().toUpperCase();
  const room = await db.prepare("SELECT * FROM mb_rooms WHERE code = ? AND ? IN (host_id, guest_id)").get<RoomRow>(code, viewerId);
  if (!room) return null;

  const host = await getUserById(room.host_id);
  if (!host) return null;
  const guest = room.guest_id ? await getUserById(room.guest_id) : null;

  const rows = await db
    .prepare("SELECT user_id, score, correct, finished_at FROM mb_scores WHERE room_id = ?")
    .all<{ user_id: string; score: number; correct: number; finished_at: string | null }>(room.id);

  const players: MbPlayer[] = [];
  for (const r of rows) {
    const u = await getUserById(r.user_id);
    if (u) {
      players.push({
        user: u,
        score: r.score,
        correct: r.correct,
        finishedAt: r.finished_at ?? "",
      });
    }
  }

  return {
    id: room.id,
    code: room.code,
    difficulty: (room.difficulty as Difficulty) ?? "medium",
    seed: room.seed,
    status: room.status as MbStatus,
    host,
    guest,
    startsAt: room.starts_at ?? "",
    endsAt: room.ends_at ?? "",
    players,
  };
}
