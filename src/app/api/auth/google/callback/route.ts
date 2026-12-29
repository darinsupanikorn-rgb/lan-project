import { randomBytes, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { db, now, transaction, uid } from "@/lib/db";
import {
  AUTH_MARKER_COOKIE,
  SESSION_COOKIE,
  authMarkerCookieOptions,
  hashPassword,
  issueSession,
  sessionCookieOptions,
} from "@/lib/session";
import { claimByProvenEmail, isReservedUsername } from "@/lib/identity";
import { attemptHash, type WindowPolicy } from "@/lib/rate-limit";
import { reserveWindowAttempts, sweepAttempts } from "@/lib/rate-limit-store";
import { clientIp } from "@/lib/request-ip";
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

/** หา/สร้างบัญชีจากอีเมล Google ที่ยืนยันแล้ว — ต้องอยู่ใน transaction เดียวเพื่อกัน race */
async function resolveUser(email: string, payload: JWTPayload): Promise<Resolution> {
  return transaction(async tx => {
    const rows = await tx
      .prepare("SELECT id, banned FROM users WHERE lower(email) = lower(?) ORDER BY created_at")
      .all<{ id: string; banned: number | boolean | null }>(email);
    // อีเมลซ้ำหลายบัญชี = แยกไม่ได้ → ปฏิเสธ ไม่เดา
    if (rows.length > 1) return { ok: false as const };
    if (rows.length === 1) {
      if (rows[0].banned) return { ok: false as const };
      await claimByProvenEmail(tx, rows[0].id);
      await tx.prepare("UPDATE users SET social_google = 1 WHERE id = ?").run(rows[0].id);
      return { ok: true as const, id: rows[0].id };
    }

    const name = (typeof payload.name === "string" ? payload.name : "").trim().slice(0, 60)
      || email.split("@")[0];
    const initial = (Array.from(name)[0] ?? "U").toUpperCase();
    // รหัสผ่านสุ่มที่ไม่รู้ค่า: เข้าสู่ระบบด้วยรหัสผ่านไม่ได้ แต่คงเงื่อนไข session เดิม (ต้องมี password_hash)
    const passwordHash = await hashPassword(randomBytes(32).toString("hex"));

    let base = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
    if (!/^[a-z0-9_]{3,24}$/.test(base)) base = `user_${randomBytes(3).toString("hex")}`;

    for (let i = 1; i <= 5; i++) {
      const suffix = i === 1 ? "" : `_${i}`;
      const candidate = `${base.slice(0, 24 - suffix.length)}${suffix}`;
      if (isReservedUsername(candidate)) continue;
      const clash = await tx.prepare("SELECT id FROM users WHERE lower(username) = lower(?)").get(candidate);
      if (clash) continue;
      const id = uid();
      // ON CONFLICT แทนการจับ error: ใน Postgres พอ INSERT ชน unique แล้วทั้ง transaction ใช้ต่อไม่ได้
      const made = await tx.prepare(
        `INSERT INTO users (id, username, name, initial, password_hash, email, social_google, social_line, banned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, 2, 0, ?)
         ON CONFLICT DO NOTHING`,
      ).run(id, candidate, name, initial, passwordHash, email, now());
      if (made.changes) return { ok: true as const, id };
      // ชนเพราะมีคนสมัครด้วยอีเมลเดียวกันในเสี้ยววินาทีเดียวกัน → ใช้บัญชีนั้น · ชนที่ชื่อผู้ใช้ → ลองชื่อถัดไป
      const raced = await tx
        .prepare("SELECT id, banned FROM users WHERE lower(email) = lower(?)")
        .get<{ id: string; banned: number | boolean | null }>(email);
      if (raced?.banned) return { ok: false as const };
      if (raced) {
        await claimByProvenEmail(tx, raced.id);
        return { ok: true as const, id: raced.id };
      }
    }
    return { ok: false as const };
  });
}

/** รับ code จาก Google → แลก token → ตรวจ id_token → ล็อกอิน */
export async function GET(req: NextRequest) {
  if (!googleConfigured()) return fail(req);

  const ip = await clientIp();
  const ipKey = attemptHash("google-cb", "", ip);
  if (!(await reserveWindowAttempts([{ keyHash: ipKey, kind: "google-cb", policy: CALLBACK_IP }]))) {
    return fail(req);
  }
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

  const sessionToken = await issueSession(
    resolution.id,
    store.get(SESSION_COOKIE)?.value ?? "",
  );
  // session เปลี่ยนแล้ว → invalidate layout ให้ทุกแท็บเห็นสถานะล่าสุด
  revalidatePath("/", "layout");

  const onboarding = await db
    .prepare("SELECT done FROM onboarding WHERE user_id = ?")
    .get<{ done: number }>(resolution.id);
  const target = next || (onboarding?.done === 1 ? "/" : "/welcome");

  // ตั้งคุกกี้ session และล้างคุกกี้ชั่วคราวบน NextResponse เดียวกันโดยตรง
  // เพื่อรับประกันว่า Set-Cookie ของ sila_session ไม่สูญหายตอนสร้าง manual NextResponse.redirect()
  const res = NextResponse.redirect(new URL(target, req.url));
  res.cookies.set(SESSION_COOKIE, sessionToken, sessionCookieOptions());
  // ต้องตั้ง marker คู่กับ session เสมอ (เหมือน createSessionForUser) — ไม่อย่างนั้น AuthSync ข้ามแท็บพัง/refresh วน
  res.cookies.set(AUTH_MARKER_COOKIE, resolution.id, authMarkerCookieOptions());
  res.cookies.set("sila_uid", "", { path: "/", maxAge: 0 });
  const opts = { ...googleCookieOptions(), maxAge: 0 };
  for (const name of [GOOGLE_STATE_COOKIE, GOOGLE_VERIFIER_COOKIE, GOOGLE_NEXT_COOKIE]) {
    res.cookies.set(name, "", opts);
  }
  return res;
}
