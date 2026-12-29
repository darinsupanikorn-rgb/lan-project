/* ------------------------------------------------------------
   Users
   (แยกจาก src/lib/queries.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { cache } from "react";
import { db } from "../db";
import { hiddenUsernames } from "../hidden-users";
import { UserView, parseJson, UserRow, USER_SELECT, rankTable, toUser, isFollowing } from "./shared";

/* ------------------------------------------------------------
   Users
   ------------------------------------------------------------ */

export const getUserById = cache(async (id: string, ownSettings = false): Promise<UserView | null> => {
  const row = await db.prepare(`${USER_SELECT} WHERE u.id = ?`).get<UserRow>(id);
  if (!row) return null;
  const ranks = await rankTable();
  return toUser(row, ranks[row.id] ?? 0, ownSettings);
});

/** ดึงข้อมูลผู้ใช้หลายคนพร้อมกันใน 1 Query (ตัดปัญหา N+1 บนหน้าแรก โปรไฟล์ คอมเมนต์ แชท และตารางคะแนน) */

export async function getUsersByIds(ids: string[]): Promise<Map<string, UserView>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return new Map();
  const [rows, ranks] = await Promise.all([
    db.prepare(`${USER_SELECT} WHERE u.id = ANY(?)`).all<UserRow>(unique),
    rankTable(),
  ]);
  return new Map(rows.map((r) => [r.id, toUser(r, ranks[r.id] ?? 0)] as const));
}

export const getUserByUsername = cache(async (username: string, viewerId?: string): Promise<UserView | null> => {
  const row = await db.prepare(`${USER_SELECT} WHERE u.username = ?`).get<UserRow>(username);
  if (!row) return null;
  const ranks = await rankTable();
  const visible =
    viewerId === row.id ||
    (!!viewerId && row.visibility === "followers" && (await isFollowing(viewerId, row.id)));
  return toUser(row, ranks[row.id] ?? 0, false, visible);
});

export async function listUsers(limit = 20): Promise<UserView[]> {
  const hidden = hiddenUsernames();
  const where = hidden.length
    ? `WHERE lower(u.username) NOT IN (${hidden.map(() => "?").join(",")})`
    : "";
  const [rows, ranks] = await Promise.all([
    db.prepare(`${USER_SELECT} ${where} ORDER BY u.created_at LIMIT ?`).all<UserRow>(...hidden, limit),
    rankTable(),
  ]);
  return rows.map((r) => toUser(r, ranks[r.id] ?? 0));
}

/** ค้นหาผู้ใช้จากชื่อผู้ใช้หรือชื่อที่แสดง (ไม่รวมบัญชีที่ถูกระงับ) */

export async function searchUsers(term: string, limit = 6): Promise<UserView[]> {
  const t = term.trim().toLowerCase();
  if (!t) return [];
  const hidden = hiddenUsernames();
  const hiddenWhere = hidden.length
    ? `AND lower(username) NOT IN (${hidden.map(() => "?").join(",")})`
    : "";
  const like = `%${t.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db
    .prepare(
      `SELECT id FROM users
       WHERE coalesce(banned, 0) = 0
         ${hiddenWhere}
         AND (lower(username) LIKE ? ESCAPE '\\' OR lower(name) LIKE ? ESCAPE '\\')
       ORDER BY (lower(username) = ?) DESC, username
       LIMIT ?`,
    )
    .all<{ id: string }>(...hidden, like, like, t, limit);
  const byId = await getUsersByIds(rows.map((r) => r.id));
  return rows.map((r) => byId.get(r.id)).filter((u): u is UserView => Boolean(u));
}

export type OnboardingView = {
  age: number;
  audience: string;
  studyLevel: string;
  interests: string[];
  workStyle: string[];
  done: boolean;
};

export async function getOnboarding(userId: string): Promise<OnboardingView | null> {
  const r = await db
    .prepare("SELECT * FROM onboarding WHERE user_id = ?")
    .get<{
      age: number;
      audience: string;
      study_level: string;
      interests: string;
      work_style: string;
      done: number;
    }>(userId);
  if (!r) return null;
  return {
    age: r.age,
    audience: r.audience,
    studyLevel: r.study_level,
    interests: parseJson<string[]>(r.interests, []),
    workStyle: parseJson<string[]>(r.work_style, []),
    done: r.done === 1,
  };
}
