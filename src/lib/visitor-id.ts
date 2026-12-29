import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const VISITOR_COOKIE = "sila_vid";
const VISITOR_MAX_AGE_SEC = 60 * 60 * 24 * 365;

function visitorSecret(): string {
  return (
    process.env.VISITOR_TOKEN_SECRET?.trim() ||
    process.env.DEMO_LOCK_KEY?.trim() ||
    process.env.SUPABASE_DB_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "lan-visitor-local-secret"
  );
}

function signPayload(payload: string): string {
  return createHmac("sha256", visitorSecret()).update(`vid|${payload}`).digest("hex").slice(0, 24);
}

/** ออกรหัสผู้เยี่ยมชมแบบเซ็น HMAC-SHA256 (ออกให้เฉพาะตอนโหลดหน้า GET เท่านั้น ห้ามออกตอนยิง POST นับยอด) */
export function createSignedVisitorId(nowMs = Date.now()): string {
  const id = randomUUID();
  const issuedSec = Math.floor(nowMs / 1000);
  const payload = `${id}.${issuedSec}`;
  return `${payload}.${signPayload(payload)}`;
}

/** ตรวจลายเซ็น HMAC ของคุกกี้ผู้เยี่ยมชม คืน null หากไม่มีคุกกี้หรือถูกปลอมแปลง */
export function verifySignedVisitorId(
  raw: string | undefined | null,
  nowMs = Date.now(),
): { id: string; issuedSec: number } | null {
  if (!raw) return null;
  const parts = raw.trim().split(".");
  if (parts.length !== 3) return null;
  const [id, issuedStr, sig] = parts;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return null;
  }
  if (!/^\d{9,12}$/.test(issuedStr) || !/^[0-9a-f]{24}$/.test(sig)) {
    return null;
  }
  const issuedSec = Number(issuedStr);
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(issuedSec) || issuedSec > nowSec + 60 || nowSec - issuedSec > VISITOR_MAX_AGE_SEC) {
    return null;
  }
  const expected = signPayload(`${id}.${issuedStr}`);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  return { id: id.toLowerCase(), issuedSec };
}

export function visitorCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: VISITOR_MAX_AGE_SEC,
  };
}
