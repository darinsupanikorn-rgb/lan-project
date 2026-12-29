import "./server-only";
import { cookies } from "next/headers";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cache } from "react";
import { db, transaction } from "./db";
import { getUserById } from "./queries";

const derive = promisify(scrypt);
const COOKIE = "sila_session";
export const SESSION_COOKIE = COOKIE;
export const AUTH_MARKER_COOKIE = "sila_auth";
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

/**
 * marker ระบุตัวตนแบบอ่านได้จาก JS (ไม่มี sensitive data — แค่ uid หรือ "guest")
 * ใช้ให้แท็บอื่นรู้ว่า session เปลี่ยน (login/logout) แล้วสั่ง refresh layout
 */
export function authMarkerCookieOptions(maxAge = lifetime) {
  return {
    httpOnly: false,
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
    store.set(AUTH_MARKER_COOKIE, id, authMarkerCookieOptions());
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
  store.set(AUTH_MARKER_COOKIE, userId, authMarkerCookieOptions());
}

async function tokenHash() {
  const value = (await cookies()).get(COOKIE)?.value;
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : null;
}

const active = `FROM users u JOIN sila_private.sessions s ON s.user_id = u.id
  WHERE s.token_hash = ? AND s.expires_at > clock_timestamp() AND coalesce(u.banned, 0) = 0 AND coalesce(u.password_hash, '') <> ''`;

/** แค่ id ผู้ใช้จาก session (1 คิวรีเบา ๆ) — ใช้ใน action ที่ไม่ต้องโหลด UserView เต็ม */
export const getCurrentUserLite = cache(async (): Promise<{ id: string } | null> => {
  const hash = await tokenHash();
  if (!hash) return null;
  const row = await db.prepare(`SELECT u.id ${active}`).get<{id: string}>(hash);
  return row ?? null;
});

export const getCurrentUser = cache(async () => {
  const lite = await getCurrentUserLite();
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
  store.set(AUTH_MARKER_COOKIE, "guest", authMarkerCookieOptions());
}
