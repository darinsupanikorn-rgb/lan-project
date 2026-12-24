import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { db, now, transaction, uid } from "@/lib/db";
import { createSessionForUser, hashPassword } from "@/lib/session";
import { attemptHash, type WindowPolicy } from "@/lib/rate-limit";
import { isOverLimit, recordAttempt, sweepAttempts } from "@/lib/rate-limit-store";
import { sanitizeNext } from "@/lib/google-oauth";
import {
  GITHUB_NEXT_COOKIE,
  GITHUB_STATE_COOKIE,
  githubClientId,
  githubClientSecret,
  githubConfigured,
  githubCookieOptions,
  githubRedirectUri,
} from "@/lib/github-oauth";

/** ป้องกัน callback ถูกยิงรัว ๆ (code ใช้ได้ครั้งเดียว แต่กัน DB/GitHub ถูกกดหนัก) */
const CALLBACK_IP: WindowPolicy = { max: 20, windowSec: 60 };

type Resolution = { ok: true; id: string } | { ok: false };
type GitHubProfile = { login?: unknown; name?: unknown };

function sameValue(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** กลับหน้า login พร้อมล้างคุกกี้ชั่วคราว */
function fail(req: NextRequest): NextResponse {
  const res = NextResponse.redirect(new URL("/login?error=github", req.url));
  const opts = { ...githubCookieOptions(), maxAge: 0 };
  for (const name of [GITHUB_STATE_COOKIE, GITHUB_NEXT_COOKIE]) {
    res.cookies.set(name, "", opts);
  }
  return res;
}

/** หา/สร้างบัญชีจากอีเมล GitHub ที่ยืนยันแล้ว — ห้ามผูกกับบัญชีที่ยังไม่ยืนยันอีเมลเด็ดขาด (กัน Pre-Account Takeover) */
async function resolveUser(email: string, profile: GitHubProfile): Promise<Resolution> {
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
      return { ok: true as const, id: verifiedRows[0].id };
    }

    const ghName = typeof profile.name === "string" ? profile.name.trim() : "";
    const name =
      (ghName || (typeof profile.login === "string" ? profile.login : "")).slice(0, 60) ||
      email.split("@")[0];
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
               banned, created_at
             )
             VALUES (?, ?, ?, ?, ?, ?, true, now(), '', 0, ?)`,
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

const GH_HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "lan-project",
  "X-GitHub-Api-Version": "2022-11-28",
};

/** รับ code จาก GitHub → แลก token → ดึงอีเมลที่ยืนยันแล้ว → ล็อกอิน */
export async function GET(req: NextRequest) {
  if (!githubConfigured()) return fail(req);

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  const ipKey = attemptHash("github-cb", "", ip);
  if (await isOverLimit(ipKey, "github-cb", CALLBACK_IP)) return fail(req);
  await recordAttempt(ipKey, "github-cb");
  await sweepAttempts();

  const params = req.nextUrl.searchParams;
  const store = await cookies();
  const cookieState = store.get(GITHUB_STATE_COOKIE)?.value ?? "";
  const next = sanitizeNext(store.get(GITHUB_NEXT_COOKIE)?.value);

  if (params.get("error") || !params.get("code")) return fail(req);
  if (cookieState.length < 32 || !sameValue(params.get("state") ?? "", cookieState)) return fail(req);

  // 1) แลก code → access_token
  let accessToken = "";
  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: githubClientId(),
        client_secret: githubClientSecret(),
        code: params.get("code") ?? "",
        redirect_uri: githubRedirectUri(req.nextUrl.origin),
      }),
      cache: "no-store",
    });
    if (tokenRes.ok) {
      const data = (await tokenRes.json()) as { access_token?: unknown };
      if (typeof data.access_token === "string") accessToken = data.access_token;
    }
  } catch {
    // เน็ตเวิร์กพัง → ถือว่าล้มเหลวแบบรวม ไม่บันทึกรายละเอียด/โทเคน
  }
  if (!accessToken) return fail(req);

  // 2) ดึงโปรไฟล์ + อีเมลจาก /user/emails เท่านั้น (ต้องมี verified === true อย่างเคร่งครัด ห้ามใช้ profile.email ที่อาจยังไม่ยืนยัน)
  let profile: GitHubProfile = {};
  let email = "";
  try {
    const [userRes, emailsRes] = await Promise.all([
      fetch("https://api.github.com/user", {
        headers: { ...GH_HEADERS, Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }),
      fetch("https://api.github.com/user/emails", {
        headers: { ...GH_HEADERS, Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }),
    ]);
    if (userRes.ok) profile = (await userRes.json()) as GitHubProfile;
    if (emailsRes.ok) {
      const list = (await emailsRes.json()) as Array<{ email?: unknown; primary?: unknown; verified?: unknown }>;
      const verified = Array.isArray(list)
        ? list.filter((e) => e?.verified === true && typeof e.email === "string")
        : [];
      const pick = verified.find((e) => e.primary === true) ?? verified[0];
      if (pick && pick.verified === true && typeof pick.email === "string") {
        email = pick.email.trim().toLowerCase();
      }
    }
  } catch {
    // ล้มเหลวแบบรวม
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(req);

  const resolution = await resolveUser(email, profile);
  if (!resolution.ok) return fail(req);

  await createSessionForUser(resolution.id);

  const onboarding = await db
    .prepare("SELECT done FROM onboarding WHERE user_id = ?")
    .get<{ done: number }>(resolution.id);
  const target = next || (onboarding?.done === 1 ? "/" : "/welcome");

  const res = NextResponse.redirect(new URL(target, req.url));
  const opts = { ...githubCookieOptions(), maxAge: 0 };
  for (const name of [GITHUB_STATE_COOKIE, GITHUB_NEXT_COOKIE]) {
    res.cookies.set(name, "", opts);
  }
  return res;
}
