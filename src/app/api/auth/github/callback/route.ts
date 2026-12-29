import { randomBytes, timingSafeEqual } from "node:crypto";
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

/** หา/สร้างบัญชีจากอีเมล GitHub ที่ยืนยันแล้ว — ต้องอยู่ใน transaction เดียวเพื่อกัน race */
async function resolveUser(email: string, profile: GitHubProfile): Promise<Resolution> {
  return transaction(async tx => {
    const rows = await tx
      .prepare("SELECT id, banned FROM users WHERE lower(email) = lower(?) ORDER BY created_at")
      .all<{ id: string; banned: number | boolean | null }>(email);
    // อีเมลซ้ำหลายบัญชี = แยกไม่ได้ → ปฏิเสธ ไม่เดา
    if (rows.length > 1) return { ok: false as const };
    if (rows.length === 1) {
      if (rows[0].banned) return { ok: false as const };
      await claimByProvenEmail(tx, rows[0].id);
      return { ok: true as const, id: rows[0].id };
    }

    const ghName = typeof profile.name === "string" ? profile.name.trim() : "";
    const name = (ghName || (typeof profile.login === "string" ? profile.login : "")).slice(0, 60)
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
        `INSERT INTO users (id, username, name, initial, password_hash, email, social_line, banned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 2, 0, ?)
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

const GH_HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "lan-project",
  "X-GitHub-Api-Version": "2022-11-28",
};

/** รับ code จาก GitHub → แลก token → ดึงอีเมลที่ยืนยันแล้ว → ล็อกอิน */
export async function GET(req: NextRequest) {
  if (!githubConfigured()) return fail(req);

  const ip = await clientIp();
  const ipKey = attemptHash("github-cb", "", ip);
  if (!(await reserveWindowAttempts([{ keyHash: ipKey, kind: "github-cb", policy: CALLBACK_IP }]))) {
    return fail(req);
  }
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

  // 2) ดึงโปรไฟล์ + อีเมล (ต้องมี scope user:email และอีเมลต้อง verified)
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
      if (pick && typeof pick.email === "string") email = pick.email.trim().toLowerCase();
    }
  } catch {
    // ล้มเหลวแบบรวม
  }
  if (!email) return fail(req);

  const resolution = await resolveUser(email, profile);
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
  const opts = { ...githubCookieOptions(), maxAge: 0 };
  for (const name of [GITHUB_STATE_COOKIE, GITHUB_NEXT_COOKIE]) {
    res.cookies.set(name, "", opts);
  }
  return res;
}
