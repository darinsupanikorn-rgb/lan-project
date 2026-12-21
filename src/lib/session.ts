import { cookies } from "next/headers";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cache } from "react";
import { db, transaction } from "./db";
import { getUserById } from "./queries";

const derive = promisify(scrypt);
const COOKIE = "sila_session";
export const SESSION_COOKIE = COOKIE;
const lifetime = 30 * 24 * 60 * 60;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

/** options ของคุกกี้ session — ใช้ร่วมกันระหว่าง login (Server Action) และ OAuth callback (Route Handler) */
export function sessionCookieOptions(maxAge = lifetime) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${(await derive(password, salt, 64) as Buffer).toString("hex")}`;
}

async function verify(password: string, stored?: string | null) {
  const valid = !!stored && /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored);
  const [salt, hash] = valid ? stored!.split(":") : ["0".repeat(32), "0".repeat(128)];
  if (!password || Buffer.byteLength(password) > 4096) return false;
  const key = await derive(password, salt, 64) as Buffer;
  return timingSafeEqual(key, Buffer.from(hash, "hex")) && valid;
}

/** สร้าง session ใหม่ใน DB แทน session ของ token เดิม (ถ้ามี) */
async function rotateSession(tx: typeof db, userId: string, token: string, previousToken: string) {
  await tx.prepare("DELETE FROM sila_private.sessions WHERE token_hash = ?").run(digest(previousToken));
  await tx.prepare(`INSERT INTO sila_private.sessions(token_hash, user_id, expires_at)
    VALUES (?, ?, now() + ? * interval '1 second')`).run(digest(token), userId, lifetime);
}

export async function login(username: string, password: string) {
  const token = randomBytes(32).toString("hex");
  const store = await cookies();
  const id = await transaction(async tx => {
    const row = await tx.prepare(`SELECT id, password_hash FROM users WHERE username = ?
      AND coalesce(banned, 0) = 0 FOR SHARE`).get<{id: string; password_hash: string}>(username);
    if (!await verify(password, row?.password_hash) || !row) return null;
    await rotateSession(tx, row.id, token, store.get(COOKIE)?.value ?? "");
    return row.id;
  });
  if (id) {
    store.delete("sila_uid");
    store.set(COOKIE, token, sessionCookieOptions());
  }
  return id;
}

/** สร้าง session ใหม่ใน DB (แทนของ cookie เดิมถ้ามี) แล้วคืน token ดิบ */
export async function issueSession(userId: string, previousToken = ""): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await transaction(async tx => {
    await rotateSession(tx, userId, token, previousToken);
  });
  return token;
}

/** สร้าง session + ตั้งคุกกี้ให้ผู้ใช้ (ใช้ได้ทั้ง Server Action และ Route Handler) */
export async function createSessionForUser(userId: string): Promise<void> {
  const store = await cookies();
  const token = await issueSession(userId, store.get(COOKIE)?.value ?? "");
  store.delete("sila_uid");
  store.set(COOKIE, token, sessionCookieOptions());
}

async function tokenHash() {
  const value = (await cookies()).get(COOKIE)?.value;
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : null;
}

const active = `FROM users u JOIN sila_private.sessions s ON s.user_id = u.id
  WHERE s.token_hash = ? AND s.expires_at > clock_timestamp() AND coalesce(u.banned, 0) = 0 AND coalesce(u.password_hash, '') <> ''`;

export type SessionUser = {
  id: string;
  username: string;
  name: string;
  initial: string;
  avatar: [string, string];
  avatarUrl: string;
  role: string;
  email: string;
  lang: string;
  themePref: "light" | "dark" | "system";
  onboarded: boolean;
  interests: string[];
  banned: boolean;
};

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * โหลดข้อมูลผู้ใช้สำหรับ Layout, Navigation, หน้าฟีด และ Server Actions ด้วย 1 PK-JOIN Query เบา ๆ
 * (ไม่มี Correlated Subqueries 12 ตัว และไม่ดึงตารางอันดับนักพัฒนาทั้งระบบทุกคลิก)
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const hash = await tokenHash();
  if (!hash) return null;
  const row = await db
    .prepare(
      `SELECT u.id, u.username, u.name, u.initial, u.avatar_a, u.avatar_b, u.avatar_url,
              u.role, u.email, u.lang, u.theme, u.banned,
              ob.done AS onboarded, ob.interests
       FROM sila_private.sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN onboarding ob ON ob.user_id = u.id
       WHERE s.token_hash = ?
         AND s.expires_at > clock_timestamp()
         AND coalesce(u.banned, 0) = 0
         AND coalesce(u.password_hash, '') <> ''`,
    )
    .get<{
      id: string;
      username: string;
      name: string;
      initial: string;
      avatar_a: string | null;
      avatar_b: string | null;
      avatar_url: string | null;
      role: string | null;
      email: string | null;
      lang: string | null;
      theme: string | null;
      banned: number | null;
      onboarded: number | null;
      interests: string | null;
    }>(hash);
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    initial: row.initial,
    avatar: [row.avatar_a ?? "#1a6ef5", row.avatar_b ?? "#0f9d58"],
    avatarUrl: row.avatar_url ?? "",
    role: row.role ?? "both",
    email: row.email ?? "",
    lang: row.lang ?? "th",
    themePref:
      row.theme === "dark" || row.theme === "light" ? row.theme : "system",
    onboarded: row.onboarded === 1,
    interests: parseStringArray(row.interests),
    banned: row.banned === 1,
  };
});

/** แค่ข้อมูล session เบา ๆ (แชร์ผลลัพธ์เดียวกับ getSessionUser ภายใน Request เดียวกัน) */
export const getCurrentUserLite = cache(async (): Promise<SessionUser | null> => {
  return getSessionUser();
});

export const getCurrentUser = cache(async () => {
  const lite = await getSessionUser();
  return lite ? getUserById(lite.id, true) : null;
});

export async function proveCurrentPassword(tx: typeof db, id: string, password: string) {
  const row = await tx.prepare(`SELECT u.password_hash ${active} AND u.id = ? FOR UPDATE OF u, s`)
    .get<{password_hash: string}>(await tokenHash(), id);
  return verify(password, row?.password_hash);
}

export async function clearSession() {
  const store = await cookies();
  const hash = await tokenHash();
  if (hash) await db.prepare("DELETE FROM sila_private.sessions WHERE token_hash = ?").run(hash);
  store.delete(COOKIE);
  store.delete("sila_uid");
}
