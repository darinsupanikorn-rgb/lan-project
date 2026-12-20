import { randomInt } from "node:crypto";
import { db, now, transaction, uid } from "./db";
import { getUsersByIds, type UserView } from "./queries";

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
const ROUND_MS = 60_000;
const SUBMIT_GRACE_MS = 30_000; // เผื่อ clock skew / เครือข่ายช้าของฝั่ง client

function makeCode(): string {
  return Array.from(
    { length: 5 },
    () => CODE_CHARS[randomInt(CODE_CHARS.length)],
  ).join("");
}

/** คะแนนสูงสุดที่เป็นไปได้จริงเมื่อได้คำตอบถูก c ข้อติดกันตามสูตร +10 + min(streak, 5) * 2 */
export function maxComboScore(c: number): number {
  if (c <= 0) return 0;
  if (c <= 5) return 10 * c + c * (c - 1);
  return 70 + (c - 5) * 20;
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
    const result = await db
      .prepare("UPDATE mb_rooms SET guest_id = ? WHERE id = ? AND guest_id IS NULL")
      .run(guestId, room.id);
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
  const ends = new Date(Date.now() + ROUND_MS).toISOString();
  await db
    .prepare("UPDATE mb_rooms SET status = 'playing', starts_at = ?, ends_at = ? WHERE id = ? AND status = 'waiting'")
    .run(ts, ends, room.id);
}

export async function submitRoomScore(
  roomId: string,
  userId: string,
  score: number,
  correct: number,
): Promise<void> {
  await transaction(async (tx) => {
    const room = await tx
      .prepare("SELECT * FROM mb_rooms WHERE id = ? AND ? IN (host_id, guest_id) FOR UPDATE")
      .get<RoomRow>(roomId, userId);
    if (!room || room.status !== "playing") return;

    const nowMs = Date.now();
    const startsAt = room.starts_at ? Date.parse(room.starts_at) : 0;
    const endsAt = room.ends_at ? Date.parse(room.ends_at) : startsAt + ROUND_MS;
    if (!startsAt || nowMs < startsAt + 2_000) return;

    // ถ้าเกินหน้าต่างเวลาผ่อนผันแล้ว ปิดห้องทันที ไม่รับคะแนนย้อนหลัง
    if (nowMs > endsAt + SUBMIT_GRACE_MS) {
      await tx.prepare("UPDATE mb_rooms SET status = 'done' WHERE id = ? AND status = 'playing'").run(roomId);
      return;
    }

    // ส่งได้แค่ 1 ครั้งต่อคนต่อห้อง (ห้ามยิงซ้ำอัปเกรดคะแนนตัวเอง)
    const already = await tx
      .prepare("SELECT finished_at FROM mb_scores WHERE room_id = ? AND user_id = ?")
      .get<{ finished_at: string | null }>(roomId, userId);
    if (already?.finished_at) return;

    // ตรวจความสมเหตุสมผลตามเวลาจริงและสูตรคอมโบ (+10 + min(streak, 5) * 2 เป็นเลขคู่เสมอ)
    const elapsedSec = Math.min(60, Math.max(1, (Math.min(nowMs, endsAt + 5_000) - startsAt) / 1000));
    const maxCorrectByTime = Math.min(75, Math.ceil(elapsedSec * 1.5) + 2);
    const rawCorrect = Number.isFinite(correct) ? Math.round(correct) : -1;
    const rawScore = Number.isFinite(score) ? Math.round(score) : -1;

    const valid =
      rawCorrect >= 0 &&
      rawCorrect <= maxCorrectByTime &&
      rawScore >= rawCorrect * 10 &&
      rawScore <= maxComboScore(rawCorrect) &&
      rawScore % 2 === 0;

    // ถ้ายิงตัวเลขปลอมผ่าน DevTools ให้บันทึกเป็น 0 แต้ม (forfeit) เพื่อปิดห้องให้คู่แข่งที่เล่นสุจริตไม่ค้าง
    const finalCorrect = valid ? rawCorrect : 0;
    const finalScore = valid ? rawScore : 0;
    const ts = now();

    await tx
      .prepare(
        `INSERT INTO mb_scores (room_id, user_id, score, correct, finished_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (room_id, user_id) DO NOTHING`,
      )
      .run(roomId, userId, finalScore, finalCorrect, ts);

    if (!room.guest_id) return;

    const done = await tx
      .prepare(
        `SELECT COUNT(*) AS n FROM mb_scores
         WHERE room_id = ? AND finished_at IS NOT NULL AND user_id IN (?, ?)`,
      )
      .get<{ n: number }>(roomId, room.host_id, room.guest_id);

    if ((done?.n ?? 0) >= 2) {
      await tx.prepare("UPDATE mb_rooms SET status = 'done' WHERE id = ?").run(roomId);
    }
  });
}

export async function getRoom(rawCode: string, viewerId?: string): Promise<MbRoom | null> {
  if (!viewerId) return null;
  const code = rawCode.trim().toUpperCase();
  const room = await db
    .prepare("SELECT * FROM mb_rooms WHERE code = ? AND ? IN (host_id, guest_id)")
    .get<RoomRow>(code, viewerId);
  if (!room) return null;

  // ถ้าคู่แข่งหลุดหรือปิดแท็บเกินเวลาจบเกม + 30 วินาที ปิดห้องอัตโนมัติไม่ให้ผู้เล่นอีกฝั่งค้างหน้า "รอคู่แข่ง…"
  if (
    room.status === "playing" &&
    room.ends_at &&
    Date.now() > Date.parse(room.ends_at) + SUBMIT_GRACE_MS
  ) {
    await db
      .prepare("UPDATE mb_rooms SET status = 'done' WHERE id = ? AND status = 'playing'")
      .run(room.id);
    room.status = "done";
  }

  const rows = await db
    .prepare("SELECT user_id, score, correct, finished_at FROM mb_scores WHERE room_id = ?")
    .all<{ user_id: string; score: number; correct: number; finished_at: string | null }>(room.id);

  const userIds = [
    room.host_id,
    ...(room.guest_id ? [room.guest_id] : []),
    ...rows.map((r) => r.user_id),
  ];
  const usersMap = await getUsersByIds(userIds);

  const host = usersMap.get(room.host_id);
  if (!host) return null;
  const guest = room.guest_id ? (usersMap.get(room.guest_id) ?? null) : null;

  const players: MbPlayer[] = [];
  for (const r of rows) {
    const u = usersMap.get(r.user_id);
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
