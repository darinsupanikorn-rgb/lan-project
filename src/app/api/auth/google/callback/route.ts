import { randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { db, now, transaction, uid } from "@/lib/db";
import { createSessionForUser, hashPassword } from "@/lib/session";
import { attemptHash, type WindowPolicy } from "@/lib/rate-limit";
import { isOverLimit, recordAttempt, sweepAttempts } from "@/lib/rate-limit-store";
import {
  GOOGLE_NEXT_COOKIE,
  GOOGLE_STATE_COOKIE,
  GOOGLE_VERIFIER_COOKIE,
  googleClientId,
  googleClientSecret,
  googleConfigured,
  googleCookieOptions,
  googleRedirectUri,
  sanitizeNext,
} from "@/lib/google-oauth";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

/** ป้องกัน callback ถูกยิงรัว ๆ (code ใช้ได้ครั้งเดียว แต่กัน DB/Google ถูกกดหนัก) */
const CALLBACK_IP: WindowPolicy = { max: 20, windowSec: 60 };

type Resolution = { ok: true; id: string } | { ok: false };

function sameValue(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** กลับหน้า login พร้อมล้างคุกกี้ชั่วคราว */
function fail(req: NextRequest): NextResponse {
  const res = NextResponse.redirect(new URL("/login?error=google", req.url));
  const opts = { ...googleCookieOptions(), maxAge: 0 };
  for (const name of [GOOGLE_STATE_COOKIE, GOOGLE_VERIFIER_COOKIE, GOOGLE_NEXT_COOKIE]) {
    res.cookies.set(name, "", opts);
  }
  return res;
}

/** หา/สร้างบัญชีจากอีเมล Google ที่ยืนยันแล้ว — ห้ามผูกกับบัญชีที่ยังไม่ยืนยันอีเมลเด็ดขาด (กัน Pre-Account Takeover) */
async function resolveUser(email: string, payload: JWTPayload): Promise<Resolution> {
  // คำนวณ scrypt นอก transaction เพื่อไม่ถือ row/advisory lock นานเกินจำเป็นหากต้องสร้างบัญชีใหม่
  const randomPasswordHash = await hashPassword(randomBytes(32).toString("hex"));

  return transaction(async (tx) => {
    await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`email:${email.toLowerCase()}`);

    // ล้าง pending_email ที่ยังไม่ยืนยันของบัญชีอื่นซึ่งพยายามขอใช้อีเมลนี้ค้างไว้
    await tx
      .prepare(
        `UPDATE users
         SET pending_email = '',
             email_verify_token_hash = NULL,
             email_verify_expires_at = NULL
         WHERE pending_email <> '' AND lower(pending_email) = lower(?)`,
      )
      .run(email);

    const rows = await tx
      .prepare(
        `SELECT id, banned, coalesce(email_verified, false) AS email_verified
         FROM users
         WHERE email <> '' AND lower(email) = lower(?)
         ORDER BY created_at
         FOR UPDATE`,
      )
      .all<{ id: string; banned: number | boolean | null; email_verified: boolean | number | null }>(email);

    const isVerified = (v: boolean | number | null) => v === true || v === 1;
    const verifiedRows = rows.filter((r) => isVerified(r.email_verified));
    const unverifiedRows = rows.filter((r) => !isVerified(r.email_verified));

    // อีเมลที่ยืนยันแล้วซ้ำหลายบัญชี = แยกไม่ได้ → ปฏิเสธแบบ fail-closed
    if (verifiedRows.length > 1) return { ok: false as const };

    // หากมีบัญชีที่สมัครดักจองอีเมลนี้ไว้แต่ยังไม่ยืนยัน (email_verified = false):
    // ห้าม auto-link เด็ดขาด และปลดอีเมลที่ยังไม่ยืนยันออกจากบัญชีนั้นเพื่อไม่ให้รหัสผ่าน/session ของผู้ดักจองเข้าถึงบัญชี OAuth ได้
    if (unverifiedRows.length > 0) {
      await tx
        .prepare(
          `UPDATE users
           SET email = '',
               email_verified = false,
               email_verified_at = NULL,
               email_verify_token_hash = CASE WHEN coalesce(pending_email, '') = '' THEN NULL ELSE email_verify_token_hash END,
               email_verify_expires_at = CASE WHEN coalesce(pending_email, '') = '' THEN NULL ELSE email_verify_expires_at END
           WHERE email <> '' AND coalesce(email_verified, false) = false AND lower(email) = lower(?)`,
        )
        .run(email);
    }

    if (verifiedRows.length === 1) {
      if (verifiedRows[0].banned) return { ok: false as const };
      await tx.prepare("UPDATE users SET social_google = 1 WHERE id = ?").run(verifiedRows[0].id);
      return { ok: true as const, id: verifiedRows[0].id };
    }

    const name =
      (typeof payload.name === "string" ? payload.name : "").trim().slice(0, 60) || email.split("@")[0];
    const initial = (Array.from(name)[0] ?? "U").toUpperCase();

    let base = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
    if (!/^[a-z0-9_]{3,24}$/.test(base)) base = `user_${randomBytes(3).toString("hex")}`;

    const candidates = [
      base,
      ...[2, 3, 4, 5].map((i) => `${base.slice(0, 24 - `_${i}`.length)}_${i}`),
      `${base.slice(0, 17)}_${randomBytes(3).toString("hex")}`,
    ];

    for (const candidate of candidates) {
      const clash = await tx.prepare("SELECT id FROM users WHERE lower(username) = lower(?)").get(candidate);
      if (clash) continue;
      const id = uid();
      try {
        await tx
          .prepare(
            `INSERT INTO users (
               id, username, name, initial, password_hash, email,
               email_verified, email_verified_at, pending_email,
               social_google, banned, created_at
             )
             VALUES (?, ?, ?, ?, ?, ?, true, now(), '', 1, 0, ?)`,
          )
          .run(id, candidate, name, initial, randomPasswordHash, email, now());
        return { ok: true as const, id };
      } catch (err) {
        const e = err as { code?: string; message?: string };
        if (e?.code === "23505" || /duplicate key|unique/i.test(e?.message ?? "")) continue;
        throw err;
      }
    }
    return { ok: false as const };
  });
}

/** รับ code จาก Google → แลก token → ตรวจ id_token → ล็อกอิน */
export async function GET(req: NextRequest) {
  if (!googleConfigured()) return fail(req);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const ipKey = attemptHash("google-cb", "", ip);
  if (await isOverLimit(ipKey, "google-cb", CALLBACK_IP)) return fail(req);
  await recordAttempt(ipKey, "google-cb");
  await sweepAttempts();

  const params = req.nextUrl.searchParams;
  const store = await cookies();
  const cookieState = store.get(GOOGLE_STATE_COOKIE)?.value ?? "";
  const verifier = store.get(GOOGLE_VERIFIER_COOKIE)?.value ?? "";
  const next = sanitizeNext(store.get(GOOGLE_NEXT_COOKIE)?.value);

  if (params.get("error") || !params.get("code")) return fail(req);
  if (cookieState.length < 32 || !sameValue(params.get("state") ?? "", cookieState)) return fail(req);
  if (verifier.length < 32) return fail(req);

  const clientId = googleClientId();
  let idToken = "";
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: googleClientSecret(),
        code: params.get("code") ?? "",
        grant_type: "authorization_code",
        redirect_uri: googleRedirectUri(req.nextUrl.origin),
        code_verifier: verifier,
      }),
      cache: "no-store",
    });
    if (tokenRes.ok) {
      const data = (await tokenRes.json()) as { id_token?: unknown };
      if (typeof data.id_token === "string") idToken = data.id_token;
    }
  } catch {
    // เน็ตเวิร์กพัง → ถือว่าล้มเหลวแบบรวม ไม่บันทึกรายละเอียด/โทเคน
  }
  if (!idToken) return fail(req);

  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(idToken, JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
    }));
  } catch {
    return fail(req);
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!email || payload.email_verified !== true) return fail(req);

  const resolution = await resolveUser(email, payload);
  if (!resolution.ok) return fail(req);

  await createSessionForUser(resolution.id);

  const onboarding = await db
    .prepare("SELECT done FROM onboarding WHERE user_id = ?")
    .get<{ done: number }>(resolution.id);
  const target = next || (onboarding?.done === 1 ? "/" : "/welcome");

  const res = NextResponse.redirect(new URL(target, req.url));
  const opts = { ...googleCookieOptions(), maxAge: 0 };
  for (const name of [GOOGLE_STATE_COOKIE, GOOGLE_VERIFIER_COOKIE, GOOGLE_NEXT_COOKIE]) {
    res.cookies.set(name, "", opts);
  }
  return res;
}
