"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { ensureCurrentGame, getProjectById } from "@/lib/queries";
import { isAdminSessionUser, isAdminUser } from "@/lib/admin";
import { hasIllegalGuaranteeClaim, isValidProjectUrl } from "@/lib/links";
import { optimizeImageForStorage } from "@/lib/image-optimize";
import {
  createEmailVerifyToken,
  getRequestOrigin,
  sendAppEmail,
  sendVerificationEmail,
} from "@/lib/mailer";
import { cleanUgcText, hasValidMediaSignature } from "@/lib/sanitize";
import { createSignedUploadUrl, deleteObject, objectSize, storageConfigured, uploadObject } from "@/lib/storage";
import { clearSession, getCurrentUser, getCurrentUserLite, hashPassword, login, proveCurrentPassword } from "@/lib/session";
import {
  AI_ASK_IP,
  COMMENT_IP,
  FORGOT_EMAIL,
  FORGOT_IP,
  GAME_DAILY_SAVE_MAX,
  GAME_SUBMIT_IP,
  LIKE_IP,
  MESSAGE_IP,
  PROFILE_RATE_IP,
  REGISTER_IDENTITY,
  REGISTER_IP,
  REPORT_IP,
  RESET_IP,
  VERIFY_EMAIL_IP,
  VERIFY_EMAIL_TARGET,
  attemptHash,
} from "@/lib/rate-limit";
import {
  allowAttempt,
  countAttempts,
  isOverLimit,
  recordAttempt,
  releaseLogin,
  reserveLogin,
  sweepAttempts,
} from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";

/* ---------------- auth ---------------- */

export async function loginAction(formData: FormData) {
  const target = String(formData.get("next") ?? "");
  const next = /^\/(?!\/)/.test(target) && !/[\\\s]/.test(target) ? target : "";
  const username = String(formData.get("username") ?? "").trim().toLowerCase();

  // กันเดารหัสผ่าน: 5 ครั้งแรกผ่านได้ หลังจากนั้นมี cooldown แบบ exponential (60s → … → 15 นาที)
  // ต่อคู่ IP + ชื่อผู้ใช้, เพิ่มเพดานรวมต่อ IP (กัน spraying ข้ามชื่อผู้ใช้)
  // การจองสิทธิ์เป็น atomic (advisory lock + insert ใน transaction) → request พร้อมกันก็ไม่เกินเพดาน
  // ข้อความ error เป็นแบบรวม ไม่บอกว่าชื่อผู้ใช้มีจริงหรือไม่
  const ip = await requestIp();
  const key = attemptHash("login", username, ip);
  const ipKey = attemptHash("login-ip", "", ip);
  const reserved = await reserveLogin(key, ipKey);
  if (reserved.wait > 0) {
    redirect(`/login?error=locked&wait=${reserved.wait}&next=${encodeURIComponent(next)}`);
  }

  const userId = await login(username, String(formData.get("password") ?? ""));
  if (!userId) {
    await sweepAttempts();
    redirect(`/login?error=credentials&next=${encodeURIComponent(next)}`);
  }
  await releaseLogin(key, reserved.accountRowId, reserved.ipRowId);
  if (next) redirect(next);

  // ผู้ใช้ใหม่ → ถามข้อมูลสั้น ๆ ก่อน
  const ob = await db
    .prepare("SELECT done FROM onboarding WHERE user_id = ?")
    .get<{ done: number }>(userId);
  redirect(ob?.done === 1 ? "/" : "/welcome");
}

export type RegisterFormState = {
  error?: string;
  values?: { username: string; email: string };
} | null;

export async function registerAction(
  _prevState: RegisterFormState,
  formData: FormData,
): Promise<RegisterFormState> {
  const username = String(formData.get("username") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const email = String(formData.get("email") ?? "").trim().slice(0, 120);
  const values = { username, email };

  if (!/^[a-z0-9_]{3,24}$/.test(username)) return { error: "invalid", values };
  if (password.length < 8) return { error: "short", values };
  if (password !== confirm) return { error: "mismatch", values };
  if (Buffer.byteLength(password) > 4096) return { error: "long", values };

  if (formData.get("terms") !== "on") return { error: "terms", values };
  // อีเมลไม่บังคับ — ถ้ากรอกมาต้องถูกรูปแบบ และต้องไม่ซ้ำกับอีเมลที่ยืนยันแล้วของบัญชีอื่น
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "email", values };

  // กันสแปมสมัคร: 5 ครั้ง/ชั่วโมง ต่อ IP + 5 ครั้ง/ชั่วโมง ต่อ username + ต่อ email
  // (นับเฉพาะครั้งที่ข้อมูลผ่านครบแล้ว) ข้อความ error เป็นแบบรวม ไม่บอกว่าอะไรซ้ำ
  const ip = await requestIp();
  const ipKey = attemptHash("register", "any", ip);
  const userKey = attemptHash("register-user", username, "");
  const emailKey = email ? attemptHash("register-email", email, "") : "";
  const verifyTargetKey = email ? attemptHash("verify-email-target", email, "") : "";
  const [ipBlocked, userBlocked, emailBlocked, verifyBlocked] = await Promise.all([
    isOverLimit(ipKey, "register", REGISTER_IP),
    isOverLimit(userKey, "register-user", REGISTER_IDENTITY),
    emailKey ? isOverLimit(emailKey, "register-email", REGISTER_IDENTITY) : Promise.resolve(false),
    verifyTargetKey
      ? isOverLimit(verifyTargetKey, "verify-email-target", VERIFY_EMAIL_TARGET)
      : Promise.resolve(false),
  ]);
  if (ipBlocked || userBlocked || emailBlocked || verifyBlocked) return { error: "slow", values };
  await Promise.all([
    recordAttempt(ipKey, "register"),
    recordAttempt(userKey, "register-user"),
    ...(emailKey ? [recordAttempt(emailKey, "register-email")] : []),
    ...(verifyTargetKey ? [recordAttempt(verifyTargetKey, "verify-email-target")] : []),
  ]);

  // ตรวจชื่อซ้ำและอีเมลที่ยืนยันแล้วซ้ำก่อนคำนวณ scrypt (แล้วยังเช็คซ้ำใน transaction กัน race)
  const clash = await db
    .prepare("SELECT id FROM users WHERE lower(username) = lower(?)")
    .get(username);
  if (clash) return { error: "taken", values };
  if (email) {
    const emailClash = await db
      .prepare(
        "SELECT id FROM users WHERE email <> '' AND coalesce(email_verified, false) = true AND lower(email) = lower(?)",
      )
      .get(email);
    if (emailClash) return { error: "emailTaken", values };
  }

  const passwordHash = await hashPassword(password);
  const verifyToken = email ? createEmailVerifyToken() : null;

  let taken = "";
  try {
    await transaction(async (tx) => {
      // ล็อกระดับ transaction ต่อชื่อผู้ใช้และอีเมล กัน race condition
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`user:${username}`);
      if (email) await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`email:${email.toLowerCase()}`);
      const clash = await tx
        .prepare("SELECT id FROM users WHERE lower(username) = lower(?)")
        .get(username);
      if (clash) {
        taken = "taken";
        return;
      }
      if (email) {
        const emailClash = await tx
          .prepare(
            "SELECT id FROM users WHERE email <> '' AND coalesce(email_verified, false) = true AND lower(email) = lower(?)",
          )
          .get(email);
        if (emailClash) {
          taken = "emailTaken";
          return;
        }
      }
      // บัญชีสมัครผ่านฟอร์มเริ่มด้วย email_verified = false / email_verified_at = NULL เสมอ
      await tx
        .prepare(
          `INSERT INTO users (
             id, username, name, initial, password_hash, email,
             email_verified, email_verified_at, pending_email,
             email_verify_token_hash, email_verify_expires_at,
             banned, created_at
           )
           VALUES (?, ?, ?, ?, ?, ?, false, NULL, '', ?, ?, 0, ?)`,
        )
        .run(
          uid(),
          username,
          username,
          username.charAt(0).toUpperCase(),
          passwordHash,
          email,
          verifyToken?.hash ?? null,
          verifyToken?.expiresAt ?? null,
          now(),
        );
    });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e?.code === "23505" || /duplicate key|unique/i.test(e?.message ?? "")) {
      const isEmailConstraint = /email/i.test(e?.message ?? "");
      return { error: isEmailConstraint ? "emailTaken" : "taken", values };
    }
    throw err;
  }
  if (taken) return { error: taken, values };

  if (email && verifyToken) {
    await sendVerificationEmail(email, verifyToken.token, "signup");
  }

  const userId = await login(username, password);
  redirect(userId ? "/welcome" : "/login");
}

/* ---------------- แบบสอบถามตอนเข้าแอป ---------------- */

export async function saveOnboardingAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/welcome");
  if (me.banned) redirect("/login?banned=1");

  const ageRaw = Number(formData.get("age") ?? 0);
  const age = Number.isFinite(ageRaw) ? Math.min(120, Math.max(0, Math.round(ageRaw))) : 0;

  const audienceRaw = String(formData.get("audience") ?? "other");
  const audience = ["student", "working", "freelance", "other"].includes(audienceRaw)
    ? audienceRaw
    : "other";

  const studyLevel = String(formData.get("studyLevel") ?? "").slice(0, 20);
  const interests = formData.getAll("interests").map(String).filter(Boolean).slice(0, 9);
  const workStyle = formData.getAll("style").map(String).filter(Boolean).slice(0, 6);
  const ts = now();

  await db
    .prepare(
      `INSERT INTO onboarding (user_id, age, audience, study_level, interests, work_style, done, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         age = excluded.age,
         audience = excluded.audience,
         study_level = excluded.study_level,
         interests = excluded.interests,
         work_style = excluded.work_style,
         done = 1,
         updated_at = excluded.updated_at`,
    )
    .run(
      me.id,
      age,
      audience,
      studyLevel,
      JSON.stringify(interests),
      JSON.stringify(workStyle),
      ts,
      ts,
    );

  // ให้อายุที่ตอบตอนเริ่มใช้ไปโผล่ในโปรไฟล์/ตั้งค่า (users.age) ด้วย
  if (age > 0) {
    await db.prepare("UPDATE users SET age = ? WHERE id = ?").run(age, me.id);
  }

  revalidatePath("/");
  redirect("/");
}

/* ---------------- ลืม/รีเซ็ตรหัสผ่าน ---------------- */

export async function forgotPasswordAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (email) {
    // กัน email bomb + ค่าใช้จ่าย Resend: 1 คำขอ/อีเมล/15 นาที และ 5 คำขอ/IP/ชั่วโมง
    // บันทึก attempt ทุกครั้ง (แม้อีเมลไม่มีบัญชี) เพื่อไม่ให้ตัว limiter เองกลายเป็นช่องทางเช็คว่าอีเมลมีจริง
    const ipKey = attemptHash("forgot-ip", "", await requestIp());
    const emailKey = attemptHash("forgot-email", email, "");
    const [emailCount, ipCount] = await Promise.all([
      countAttempts(emailKey, "forgot-email", FORGOT_EMAIL.windowSec),
      countAttempts(ipKey, "forgot-ip", FORGOT_IP.windowSec),
    ]);
    const blocked = emailCount.n >= FORGOT_EMAIL.max || ipCount.n >= FORGOT_IP.max;
    if (!blocked) {
      await Promise.all([
        recordAttempt(emailKey, "forgot-email"),
        recordAttempt(ipKey, "forgot-ip"),
      ]);
      await sweepAttempts();

      // รีเซ็ตรหัสผ่านอนุญาตเฉพาะอีเมลที่ได้รับการยืนยันแล้วเท่านั้น (email_verified = true)
      const user = await db
        .prepare(
          `SELECT id, username, (reset_expires_at > now()) AS still_valid
           FROM users
           WHERE email <> ''
             AND coalesce(email_verified, false) = true
             AND lower(email) = lower(?)`,
        )
        .get<{ id: string; username: string; still_valid: boolean }>(email);
      // ถ้ามีลิงก์ที่ยังไม่หมดอายุ: ไม่สร้างใหม่และไม่ส่งซ้ำ (เก็บเฉพาะ hash จึงส่งลิงก์เดิมซ้ำไม่ได้)
      // เพื่อไม่ invalidate ลิงก์เดิมของผู้ใช้ที่ยังใช้งานได้
      if (user && !user.still_valid) {
        const token = randomBytes(32).toString("hex");
        const hash = createHash("sha256").update(token).digest("hex");
        const expires = new Date(Date.now() + 30 * 60_000).toISOString();
        await db
          .prepare("UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?")
          .run(hash, expires, user.id);

        const resendKey = (process.env.RESEND_API_KEY ?? "").trim();
        if (resendKey) {
          const origin = await getRequestOrigin();
          const link = `${origin}/reset?token=${token}`;
          const sent = await sendAppEmail({
            to: email,
            tag: "password-reset",
            subject: "รีเซ็ตรหัสผ่าน Lan Project",
            text: `สวัสดีครับ\n\nได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี Lan Project ของคุณ\nเปิดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่ (หมดอายุใน 30 นาที):\n${link}\n\nหากคุณไม่ได้ร้องขอ โปรดละเว้นอีเมลนี้ได้เลย รหัสผ่านของคุณจะไม่ถูกเปลี่ยน\n\n— Lan Project`,
          });
          // ส่งไม่สำเร็จ → ล้าง token เพื่อให้ขอลิงก์ใหม่ได้หลังพ้น cooldown (ไม่ทิ้งลิงก์ที่ไม่มีใครได้รับ)
          if (!sent) {
            await db
              .prepare("UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?")
              .run(user.id);
          }
        } else {
          // ยังไม่มีผู้ให้บริการอีเมล: บันทึกฝั่งเซิร์ฟเวอร์เท่านั้น (ไม่บันทึก token เด็ดขาด)
          console.warn(`password reset requested: user=${user.username}`);
        }
      }
    }
  }
  // ตอบแบบเดียวกันเสมอ ไม่เปิดเผยว่าอีเมลมีบัญชีอยู่หรือไม่
  redirect("/forgot?sent=1");
}

export async function resetPasswordAction(formData: FormData) {
  // จำกัดต่อ IP รวมกับฝั่ง login (RL-04): 10 ความพยายาม/15 นาที
  const ipKey = attemptHash("reset", "", await requestIp());
  const { n } = await countAttempts(ipKey, "reset", RESET_IP.windowSec);
  if (n >= RESET_IP.max) redirect("/reset?error=slow");
  await recordAttempt(ipKey, "reset");

  const token = String(formData.get("token") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/reset?error=invalid");
  if (password.length < 8) redirect(`/reset?token=${token}&error=short`);
  if (password !== confirm) redirect(`/reset?token=${token}&error=mismatch`);
  if (Buffer.byteLength(password) > 4096) redirect(`/reset?token=${token}&error=long`);

  const hash = createHash("sha256").update(token).digest("hex");
  let done = false;
  await transaction(async (tx) => {
    const user = await tx
      .prepare(
        "SELECT id FROM users WHERE reset_token_hash = ? AND reset_expires_at > now() FOR UPDATE",
      )
      .get<{ id: string }>(hash);
    if (!user) return;
    await tx
      .prepare("UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?")
      .run(await hashPassword(password), user.id);
    await tx.prepare("DELETE FROM sila_private.sessions WHERE user_id = ?").run(user.id);
    done = true;
  });
  if (!done) redirect("/reset?error=invalid");
  await clearSession();
  redirect("/login?changed=1");
}

export async function logoutAction() {
  await clearSession();
  redirect("/");
}

/* ---------------- likes ---------------- */

export async function toggleLikeAction(projectId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");

  if (!(await allowAttempt("like", user.id, await requestIp(), LIKE_IP))) return;
  if (!(await getProjectById(projectId, user.id))) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM likes WHERE user_id = ? AND project_id = ?")
      .run(user.id, projectId);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO likes (user_id, project_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, project_id) DO NOTHING",
        )
        .run(user.id, projectId, now());
    }
  });

  revalidateTag("home-feed", "max");
  revalidateTag("ranks", "max");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/");
  revalidatePath("/saved");
}

/* ---------------- forks ---------------- */

export async function toggleForkAction(projectId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("like", user.id, await requestIp(), LIKE_IP))) return;
  if (!(await getProjectById(projectId, user.id))) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM forks WHERE user_id = ? AND project_id = ?")
      .run(user.id, projectId);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO forks (user_id, project_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, project_id) DO NOTHING",
        )
        .run(user.id, projectId, now());
    }
  });

  revalidateTag("home-feed", "max");
  revalidateTag("ranks", "max");
  revalidatePath(`/p/${slug}`);
  revalidatePath(`/u/${user.username}`);
  revalidatePath("/");
}

/* ---------------- ผู้ช่วย AI (แชทเก็บประวัติ) ---------------- */

export async function askAiAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/ai");
  if (user.banned) redirect("/login?banned=1");

  const ip = await requestIp();
  if (!(await allowAttempt("ai-ask", user.id, ip, AI_ASK_IP))) redirect("/ai?error=limit");

  const q = String(formData.get("q") ?? "").trim().slice(0, 500);
  if (!q) return;

  const { assist } = await import("@/lib/ai");
  const ts = new Date().toISOString();

  await db.prepare(
    "INSERT INTO ai_messages (id, user_id, role, body, meta, created_at) VALUES (?, ?, 'user', ?, '{}', ?)",
  ).run(uid(), user.id, q, ts);

  const reply = await assist(q, user.id);
  const meta = JSON.stringify({
    href: reply.href,
    hrefLabel: reply.hrefLabel,
    projects: reply.projects.map((p) => p.slug),
    options: reply.options,
  });

  await db.prepare(
    "INSERT INTO ai_messages (id, user_id, role, body, meta, created_at) VALUES (?, ?, 'bot', ?, ?, ?)",
  ).run(uid(), user.id, reply.text, meta, new Date(Date.now() + 1).toISOString());

  revalidatePath("/ai");
  redirect("/ai#latest");
}

/**
 * ผู้ยังไม่เข้าสู่ระบบ: ถาม AI แบบ POST ในหน้าเดิม (ไม่เอา ?q= ลง URL)
 * คืนคำตอบแบบตัดให้เหลือเฉพาะฟิลด์ที่ต้องแสดงผล
 */
export async function askAiPreviewAction(question: string) {
  const ip = await requestIp();
  const limited = !(await allowAttempt("ai-ask", "guest", ip, AI_ASK_IP));
  const q = String(question ?? "").trim().slice(0, 500);
  if (limited || !q) {
    return { text: "ถามบ่อยเกินไปนิดนึงครับ — รอสักครู่แล้วลองใหม่", projects: [], href: "", hrefLabel: "", options: [] };
  }
  const { assist } = await import("@/lib/ai");
  const reply = await assist(q, null);
  return {
    text: reply.text,
    projects: reply.projects.map((p) => ({
      slug: p.slug,
      title: p.title,
      tagline: p.tagline,
      category: p.category,
      authorName: p.author.name,
    })),
    href: reply.href,
    hrefLabel: reply.hrefLabel,
    options: reply.options ?? [],
  };
}

export async function clearAiAction() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("DELETE FROM ai_messages WHERE user_id = ?").run(user.id);
  revalidatePath("/ai");
}

/* ---------------- มินิเกมประจำสัปดาห์ ---------------- */

/**
 * บันทึกผลการเล่นในโปรเจคเกมที่ถูกสุ่มสัปดาห์นี้
 * - ชนะสะสม (บวกเพิ่ม)
 * - คะแนนเก็บค่าสูงสุด
 */
/**
 * เพดานคะแนนต่อเกม (กันกรอกเลขมั่วขึ้นอันดับ 1):
 * - math-battle: ได้สูงสุด +20/ข้อ (10+streak bonus) ใน 60 วิ → เผื่อสายเทพ 1,000
 * - mystery-box-challenge: +10+3×streak/ข้อ → 2,000
 * - lie-detector-quiz: +1/ข้อถูก → 100 · guitar-fretboard-notes: +1/โน้ต → 500
 * - snake-simulator: +1/อาหาร ความเร็วจำกัด → 5,000
 * - เกมอื่น/ลิงก์ภายนอก: DEFAULT 10,000
 * หมายเหตุตามจริง: เกมฝั่ง client ยังปลอมคะแนนใต้เพดานได้ — token+cap+elapsed ช่วยยกกำแพง ไม่ใช่หลักฐานการเล่นจริง
 */
const GAME_SCORE_CAPS: Record<string, number> = {
  "math-battle": 1000,
  "mystery-box-challenge": 2000,
  "math-escape-room": 300,
  "lie-detector-quiz": 100,
  "science-lab": 500,
  "what-if-scenario": 500,
  "mini-restaurant": 2500,
  "guitar-fretboard-notes": 500,
  "buffalo-monster-rpg": 5000,
  "snake-simulator": 5000,
  "mock-exam-generator": 1000,
};
const DEFAULT_GAME_SCORE_CAP = 10000;

function bangkokDayKey(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
}

export async function submitGameResultAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/game");
  if (user.banned) redirect("/login?banned=1");

  const win = formData.get("win") ? 1 : 0;
  const scoreRaw = Number(formData.get("score") ?? 0);
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.round(scoreRaw)) : 0;
  const note = cleanUgcText(formData.get("note"), 80, { singleLine: true });
  const token = String(formData.get("token") ?? "").trim();

  if (!win && !score && !note) redirect("/game?error=empty");
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/game?error=token");

  const ip = await requestIp();
  if (!(await allowAttempt("game-submit", user.id, ip, GAME_SUBMIT_IP))) {
    redirect("/game?error=toosoon");
  }

  const game = await ensureCurrentGame();
  if (!game) redirect("/game");
  const ts = now();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const bkkDay = bangkokDayKey();
  const openKey = attemptHash("game-open", user.id, game.id);
  const dailySaveKey = attemptHash("game-save", user.id, `${game.id}:${bkkDay}`);
  const dailyWinKey = attemptHash("game-win", user.id, `${game.id}:${bkkDay}`);

  await transaction(async (tx) => {
    await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`game-play:${game.id}:${user.id}`);

    const sess = await tx
      .prepare(
        `SELECT gs.id, gs.created_at, gs.expires_at, gs.consumed_at, gs.user_id, gs.game_id, g.project_id, p.slug
         FROM game_sessions gs
         JOIN games g ON g.id = gs.game_id
         JOIN projects p ON p.id = g.project_id
         WHERE gs.token_hash = ? FOR UPDATE OF gs`,
      )
      .get<{
        id: string;
        created_at: string;
        expires_at: string;
        consumed_at: string | null;
        user_id: string;
        game_id: string;
        project_id: string;
        slug: string;
      }>(tokenHash);
    if (
      !sess ||
      sess.user_id !== user.id ||
      sess.game_id !== game.id ||
      sess.consumed_at ||
      new Date(sess.expires_at).getTime() <= Date.now()
    ) {
      redirect("/game?error=token");
    }
    if (Date.now() - new Date(sess.created_at).getTime() < 10_000) {
      redirect("/game?error=toosoon");
    }
    const cap = GAME_SCORE_CAPS[sess.slug] ?? DEFAULT_GAME_SCORE_CAP;
    if (score > cap) redirect("/game?error=cap");

    // ต้องมีหลักฐานว่าผู้เล่นเปิดเข้าเล่นเกมจริงในรอบ 24 ชม. (ผ่าน /api/game/play หรือเปิดหน้า /play, /p ของเกมนั้น)
    const engaged = await tx
      .prepare(
        `SELECT 1 AS x
         WHERE EXISTS (
           SELECT 1 FROM login_attempts
           WHERE key_hash = ? AND kind = 'game-open' AND ts > now() - interval '24 hours'
         ) OR EXISTS (
           SELECT 1 FROM project_ping_dedupes
           WHERE project_id = ? AND viewer_key = ? AND day >= current_date - 1
         )`,
      )
      .get(openKey, sess.project_id, `u:${user.id}`);
    if (!engaged) redirect("/game?error=toosoon");

    // จำกัดโควต้าส่งผลสำเร็จไม่เกิน 3 ครั้งต่อวัน (ตัวเลือกที่ 2: รองรับเกมภายนอกแต่กันปั๊มรัว)
    const savesToday = await tx
      .prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key_hash = ? AND kind = 'game-save'")
      .get<{ n: number }>(dailySaveKey);
    if ((savesToday?.n ?? 0) >= GAME_DAILY_SAVE_MAX) {
      redirect("/game?error=toosoon");
    }

    const consumed = await tx
      .prepare("UPDATE game_sessions SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL")
      .run(ts, sess.id);
    if (!consumed.changes) redirect("/game?error=token");

    await tx
      .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'game-save')")
      .run(dailySaveKey);

    // บวกจำนวนชนะ (wins) ได้สูงสุดวันละ 1 ครั้งต่อคน (ส่งซ้ำในวันเดิมอัปเดตได้เฉพาะคะแนนสูงสุด)
    let effectiveWin = 0;
    if (win === 1) {
      const wonToday = await tx
        .prepare("SELECT 1 AS x FROM login_attempts WHERE key_hash = ? AND kind = 'game-win'")
        .get(dailyWinKey);
      if (!wonToday) {
        effectiveWin = 1;
        await tx
          .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'game-win')")
          .run(dailyWinKey);
      }
    }

    await tx.prepare(
      `INSERT INTO game_plays (game_id, user_id, wins, score, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(game_id, user_id) DO UPDATE SET
         wins = game_plays.wins + excluded.wins,
         score = GREATEST(game_plays.score, excluded.score),
         note = CASE
           WHEN excluded.wins > 0 OR excluded.score > game_plays.score OR (game_plays.note = '' AND excluded.note <> '')
             THEN excluded.note
           ELSE game_plays.note
         END,
         updated_at = excluded.updated_at`,
    ).run(game.id, user.id, effectiveWin, score, note, ts, ts);
  });

  updateTag("home-feed");
  revalidatePath("/game");
  revalidatePath("/");
  redirect("/game?saved=1");
}

/* ---------------- comments ---------------- */

export async function addCommentAction(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const body = cleanUgcText(formData.get("body"), 2000);
  const parentId = String(formData.get("parentId") ?? "") || null;

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");
  if (!body || !projectId) return;
  if (!await getProjectById(projectId,user.id)) return;

  const ip = await requestIp();
  if (!(await allowAttempt("comment", user.id, ip, COMMENT_IP))) return;

  // ตอบกลับได้เฉพาะคอมเมนต์ที่อยู่ในโปรเจคเดียวกัน
  if (parentId) {
    const parent = await db
      .prepare("SELECT 1 AS x FROM comments WHERE id = ? AND project_id = ?")
      .get(parentId, projectId);
    if (!parent) return;
  }

  await db.prepare(
    "INSERT INTO comments (id, project_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(uid(), projectId, user.id, parentId, body, now());

  revalidateTag("home-feed", "max");
  revalidateTag("ranks", "max");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/notifications");
}

/** แก้ความคิดเห็นของตัวเอง */
export async function editCommentAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const slug = String(formData.get("slug") ?? "");
  const body = cleanUgcText(formData.get("body"), 2000);
  if (!id || !body) return;

  await db
    .prepare("UPDATE comments SET body = ? WHERE id = ? AND user_id = ?")
    .run(body, id, user.id);

  revalidatePath(`/p/${slug}`);
}

/** ลบความคิดเห็นของตัวเอง — ถ้ามีการตอบกลับอยู่ให้เหลือข้อความแทน (ไม่ให้ลูกกำพร้า) */
export async function deleteCommentAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const slug = String(formData.get("slug") ?? "");
  if (!id) return;

  await transaction(async (tx) => {
    const row = await tx
      .prepare("SELECT id, user_id FROM comments WHERE id = ?")
      .get<{ id: string; user_id: string }>(id);
    if (!row || row.user_id !== user.id) return;
    const replies = await tx
      .prepare("SELECT COUNT(*) AS n FROM comments WHERE parent_id = ?")
      .get<{ n: number }>(id);
    if ((replies?.n ?? 0) > 0) {
      await tx.prepare("UPDATE comments SET body = ? WHERE id = ?").run("(ความคิดเห็นถูกลบ)", id);
    } else {
      await tx.prepare("DELETE FROM comments WHERE id = ?").run(id);
    }
  });

  revalidatePath(`/p/${slug}`);
}

/** กดหัวใจให้ความคิดเห็น (ต้องล็อกอิน) */
export async function toggleCommentLikeAction(commentId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");

  // คอมเมนต์ต้องมีจริงและอยู่ในโปรเจคของ slug นี้
  const comment = await db
    .prepare(
      "SELECT c.id FROM comments c JOIN projects p ON p.id = c.project_id WHERE c.id = ? AND p.slug = ?",
    )
    .get(commentId, slug);
  if (!comment) return;

  const ip = await requestIp();
  if (!(await allowAttempt("like", user.id, ip, LIKE_IP))) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?")
      .run(commentId, user.id);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO comment_likes (comment_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
        )
        .run(commentId, user.id);
    }
  });

  revalidatePath(`/p/${slug}`);
}

/* ---------------- follows ---------------- */

export async function toggleFollowAction(username: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${username}`);
  if (user.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("like", user.id, await requestIp(), LIKE_IP))) return;

  // ใช้ id เป็นหลัก เพื่อให้เปลี่ยนชื่อผู้ใช้ได้โดยไม่พัง
  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(username) as { id: string } | undefined;
  if (!target || target.id === user.id) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM follows WHERE follower_id = ? AND following_id = ?")
      .run(user.id, target.id);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?) ON CONFLICT (follower_id, following_id) DO NOTHING",
        )
        .run(user.id, target.id, now());
    }
  });

  revalidatePath(`/u/${username}`);
  revalidatePath("/notifications");
}

/* ---------------- profile ---------------- */

export async function updateProfileAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const name = cleanUgcText(formData.get("name"), 60, { singleLine: true });
  const bio = cleanUgcText(formData.get("bio"), 400);
  const skills = String(formData.get("skills") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 12);
  const websiteRaw = String(formData.get("website") ?? "").trim().slice(0, 200);
  if (websiteRaw && !isValidProjectUrl(websiteRaw)) {
    redirect("/settings?error=website#profile");
  }
  const website = websiteRaw;

  const links = website ? [{ label: website, href: website }] : [];

  await db.prepare(
    "UPDATE users SET name = ?, bio = ?, skills = ?, links = ? WHERE id = ?",
  ).run(name || user.name, bio, JSON.stringify(skills), JSON.stringify(links), user.id);

  revalidatePath(`/u/${user.username}`);
  revalidatePath("/settings");
  redirect(`/u/${user.username}`);
}


/* ---------------- ให้ดาวโปรไฟล์ ---------------- */

export async function rateProfileAction(targetUsername: string, stars: number) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${targetUsername}`);
  if (user.banned) redirect("/login?banned=1");
  if (user.username === targetUsername) return;

  const ip = await requestIp();
  if (!(await allowAttempt("profile-rate", user.id, ip, PROFILE_RATE_IP))) return;

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(targetUsername) as { id: string } | undefined;
  if (!target) return;

  const s = Math.min(5, Math.max(1, Math.round(stars)));

  await db.prepare(
    `INSERT INTO profile_ratings (rater_id, target_id, stars, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(rater_id, target_id)
     DO UPDATE SET stars = excluded.stars, created_at = excluded.created_at`,
  ).run(user.id, target.id, s, now());

  revalidatePath(`/u/${targetUsername}`);
}

/* ---------------- uploads ---------------- */

const MAX_IMAGE = 4 * 1024 * 1024; // 4 MB
const MAX_VIDEO = 12 * 1024 * 1024; // 12 MB

const IMAGE_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
};

async function saveUpload(file: unknown, kind: "image" | "video"): Promise<string> {
  if (!file || typeof file === "string") return "";
  const f = file as File;
  if (!f.size) return "";

  const map = kind === "image" ? IMAGE_TYPES : VIDEO_TYPES;
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  const ext = map[f.type];
  if (!ext || f.size > max) return "";

  const name = `${kind}-${uid()}${ext}`;
  const rawBuf = Buffer.from(await f.arrayBuffer());
  if (!hasValidMediaSignature(rawBuf, f.type)) return "";
  const buf = kind === "image" ? await optimizeImageForStorage(rawBuf, f.type) : rawBuf;

  // Storage เป็นที่เก็บหลักเมื่อตั้งค่าไว้: อัปโหลดก่อนตัดสินผล
  // (บน Vercel filesystem อ่านอย่างเดียว — การเขียนดิสก์ต้องไม่ทำให้ request พังเด็ดขาด)
  if (storageConfigured()) {
    const ok = await uploadObject(name, buf, f.type);
    if (!ok) return "";
    try {
      const dir = path.join(process.cwd(), "data", "uploads");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), buf);
    } catch {
      /* best-effort mirror บนดิสก์ (dev) เท่านั้น — Storage สำเร็จแล้วถือว่าไฟล์ผ่าน */
    }
    return `/uploads/${name}`;
  }

  // ไม่มี Storage (dev ไม่ตั้ง service key): ใช้ไฟล์ในดิสก์แบบเดิม
  const dir = path.join(process.cwd(), "data", "uploads");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buf);

  return `/uploads/${name}`;
}

/* ---------- อัปโหลดตรงจากเบราว์เซอร์ขึ้น Storage ---------- */

export type MediaUploadTicket = { ok: true; name: string; uploadUrl: string } | { ok: false; error: string };

/**
 * ออก "ตั๋ว" อัปโหลด: ชื่อไฟล์ที่เซิร์ฟเวอร์ตั้ง + signed URL ให้เบราว์เซอร์ PUT ไฟล์ขึ้น Storage เอง
 * ไฟล์ใหญ่จึงไม่ต้องวิ่งผ่าน Vercel Function (จำกัด request 4.5 MB)
 * error "unconfigured" = ไม่มี Storage (dev) → ฝั่งฟอร์มส่งไฟล์แบบเดิม
 */
export async function createMediaUploadAction(
  kind: "image" | "video",
  contentType: string,
  size: number,
): Promise<MediaUploadTicket> {
  const user = await getCurrentUser();
  if (!user || user.banned) return { ok: false, error: "auth" };
  if (!storageConfigured()) return { ok: false, error: "unconfigured" };
  const map = kind === "image" ? IMAGE_TYPES : kind === "video" ? VIDEO_TYPES : null;
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  const ext = map?.[contentType];
  if (!map || !ext || !Number.isFinite(size) || size <= 0 || size > max) {
    return { ok: false, error: kind === "image" ? "cover" : "video" };
  }

  // กันสแปมขอตั๋ว: ไม่เกิน 30 ใบ/ชั่วโมง/ผู้ใช้
  const key = attemptHash("upload", user.id, "-");
  const n = await db
    .prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key_hash = ? AND kind = 'upload' AND ts > now() - interval '1 hour'")
    .get<{ n: number }>(key);
  if ((n?.n ?? 0) >= 30) return { ok: false, error: "slow" };
  await db.prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'upload')").run(key);

  const name = `${kind}-${uploaderTag(user.id)}-${uid()}${ext}`;
  const uploadUrl = await createSignedUploadUrl(name);
  if (!uploadUrl) return { ok: false, error: kind === "image" ? "cover" : "video" };
  return { ok: true, name, uploadUrl };
}

/** ป้ายเจ้าของในชื่อไฟล์ — ให้ผู้ใช้อ้างได้เฉพาะไฟล์ที่ตัวเองขอตั๋วอัปโหลดไว้ */
function uploaderTag(userId: string) {
  return "u" + createHash("sha256").update(`upload|${userId}`).digest("hex").slice(0, 12);
}

const UPLOADED_NAME: Record<"image" | "video", RegExp> = {
  image: /^image-u[0-9a-f]{12}-[0-9a-f-]{36}\.(png|jpg|webp|gif)$/,
  video: /^video-u[0-9a-f]{12}-[0-9a-f-]{36}\.(mp4|webm)$/,
};

/**
 * รับไฟล์ที่เบราว์เซอร์อัปขึ้น Storage แล้ว (ชื่ออยู่ในช่อง hidden) — ตรวจชื่อ + มีไฟล์จริง + ขนาดไม่เกิน
 * คืน "/uploads/<name>" · "" ถ้าไม่ได้ส่งมา · null ถ้าไม่ผ่าน (ไฟล์เกินจะถูกลบทิ้ง)
 */
async function claimUploaded(
  raw: FormDataEntryValue | null,
  kind: "image" | "video",
  userId: string,
): Promise<string | null> {
  const name = String(raw ?? "").trim();
  if (!name) return "";
  if (!UPLOADED_NAME[kind].test(name)) return null;
  if (!name.startsWith(`${kind}-${uploaderTag(userId)}-`)) return null;
  const size = await objectSize(name);
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  if (size === null) return null;
  if (size > max) {
    await deleteObject(name);
    return null;
  }
  return `/uploads/${name}`;
}

/* ---------------- projects ---------------- */

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `project-${Date.now().toString(36)}`;
}

/** ลบไฟล์ที่อัปโหลดไว้เอง (เฉพาะ /uploads/ ของโปรเจคนี้) — best-effort */
async function removeUploadFile(url: string) {
  if (!url.startsWith("/uploads/")) return;
  const name = path.basename(url);
  // ไฟล์ของผู้ใช้อยู่ใน Storage (บน Vercel) — เดิมลบแค่ในดิสก์ ไฟล์จึงค้างใน Storage ตลอด
  if (/^(image|video)-/.test(name)) await deleteObject(name);
  try {
    fs.unlinkSync(path.join(process.cwd(), "data", "uploads", name));
  } catch {
    /* ไม่มีไฟล์อยู่แล้ว — ไม่ต้องทำอะไร */
  }
}

export type ProjectFormValues = {
  title: string;
  tagline: string;
  description: string;
  problem: string;
  category: string;
  status: string;
  gradient: string;
  liveUrl: string;
  repoUrl: string;
  videoUrl: string;
  tech: string;
};
export type ProjectFormState = { error?: string; values?: ProjectFormValues } | null;

export async function createProjectAction(
  _prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/new");
  if (user.banned) redirect("/login?banned=1");

  const title = cleanUgcText(formData.get("title"), 80, { singleLine: true });
  const tagline = cleanUgcText(formData.get("tagline"), 160, { singleLine: true });
  const description = cleanUgcText(formData.get("description"), 2000);
  const problem = cleanUgcText(formData.get("problem"), 400);
  const category =
    cleanUgcText(formData.get("category"), 40, { singleLine: true }) || "เครื่องมือ";
  const statusRaw = String(formData.get("status") ?? "live");
  const status = ["live", "building", "idea"].includes(statusRaw) ? statusRaw : "live";
  const liveUrl = String(formData.get("liveUrl") ?? "").trim();
  const repoUrl = String(formData.get("repoUrl") ?? "").trim();
  const tech = String(formData.get("tech") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 10);
  const gradientRaw = String(formData.get("gradient") ?? "g1");
  const gradient = /^g[1-8]$/.test(gradientRaw) ? gradientRaw : "g1";
  const videoUrl = String(formData.get("videoUrl") ?? "").trim().slice(0, 400);

  const values: ProjectFormValues = {
    title, tagline, description, problem, category, status, gradient,
    liveUrl, repoUrl, videoUrl,
    tech: String(formData.get("tech") ?? ""),
  };
  if (!isValidProjectUrl(liveUrl) || !isValidProjectUrl(repoUrl) || !isValidProjectUrl(videoUrl)) {
    return { error: "url", values };
  }
  if (hasIllegalGuaranteeClaim(title, tagline, description, problem, category)) {
    return { error: "claim", values };
  }
  if (!title || !tagline) return { error: "missing", values };
  // บังคับให้ทุกคนเขียนรายละเอียดโปรเจค (Owner สั่ง)
  if (!description) return { error: "desc", values };

  const coverFile = formData.get("cover");
  const videoFileInput = formData.get("video");

  const coverClaimed = await claimUploaded(formData.get("coverUploaded"), "image", user.id);
  const videoClaimed = await claimUploaded(formData.get("videoUploaded"), "video", user.id);
  const cover = coverClaimed || await saveUpload(coverFile, "image");
  const videoFile = videoClaimed || await saveUpload(videoFileInput, "video");

  const coverRejected =
    coverClaimed === null || (coverFile instanceof File && coverFile.size > 0 && !cover);
  const videoRejected =
    videoClaimed === null || (videoFileInput instanceof File && videoFileInput.size > 0 && !videoFile);

  if (coverRejected) return { error: "cover", values };
  if (videoRejected) return { error: "video", values };

  const video = videoFile || videoUrl;

  let slug = slugify(title);
  let clash = await db.prepare("SELECT 1 AS x FROM projects WHERE slug = ?").get(slug);
  while (clash) {
    slug = `${slugify(title)}-${uid().slice(0, 6)}`;
    clash = await db.prepare("SELECT 1 AS x FROM projects WHERE slug = ?").get(slug);
  }

  const id = uid();
  const ts = now();

  await db.prepare(
    `INSERT INTO projects (id, slug, author_id, title, tagline, description, problem, category,
      status, free, emoji, gradient, published_at, updated_at, pinned, tech, features,
      cover_url, video_url, gallery, moderation_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?, ?, 0, ?, '[]', ?, ?, '[]', 'pending')`,
  ).run(
    id,
    slug,
    user.id,
    title,
    tagline,
    description,
    problem,
    category,
    status,
    gradient,
    ts,
    ts,
    JSON.stringify(tech),
    cover,
    video,
  );

  const linkStmt = await db.prepare(
    "INSERT INTO project_links (project_id, kind, label, href) VALUES (?, ?, ?, ?)",
  );
  if (liveUrl) await linkStmt.run(id, "live", "เปิดเว็บไซต์ ↗", liveUrl);
  if (repoUrl) await linkStmt.run(id, "repo", "ดูโค้ด ↗", repoUrl);

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/u/${user.username}`);
  redirect(`/p/${slug}`);
}

export async function updateProjectAction(
  _prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const user = await getCurrentUser();
  const slug = String(formData.get("slug") ?? "");
  if (!user) redirect(`/login?next=/p/${slug}/edit`);
  if (user.banned) redirect("/login?banned=1");

  const existing = await db
    .prepare(
      `SELECT id, slug, author_id, title, tagline, description, problem, category,
              cover_url, video_url, moderation_status FROM projects WHERE slug = ?`,
    )
    .get<{
      id: string; slug: string; author_id: string; title: string; tagline: string;
      description: string | null; problem: string | null; category: string | null;
      cover_url: string; video_url: string; moderation_status: string | null;
    }>(slug);
  if (!existing || existing.author_id !== user.id) redirect(`/p/${slug}`);

  const title = cleanUgcText(formData.get("title"), 80, { singleLine: true });
  const tagline = cleanUgcText(formData.get("tagline"), 160, { singleLine: true });
  const description = cleanUgcText(formData.get("description"), 2000);
  const problem = cleanUgcText(formData.get("problem"), 400);
  const category =
    cleanUgcText(formData.get("category"), 40, { singleLine: true }) || "เครื่องมือ";
  const statusRaw = String(formData.get("status") ?? "live");
  const status = ["live", "building", "idea"].includes(statusRaw) ? statusRaw : "live";
  const liveUrl = String(formData.get("liveUrl") ?? "").trim();
  const repoUrl = String(formData.get("repoUrl") ?? "").trim();
  const tech = String(formData.get("tech") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 10);
  const gradientRaw = String(formData.get("gradient") ?? "g1");
  const gradient = /^g[1-8]$/.test(gradientRaw) ? gradientRaw : "g1";
  const videoUrl = String(formData.get("videoUrl") ?? "").trim().slice(0, 400);

  const values: ProjectFormValues = {
    title, tagline, description, problem, category, status, gradient,
    liveUrl, repoUrl, videoUrl,
    tech: String(formData.get("tech") ?? ""),
  };
  if (!isValidProjectUrl(liveUrl) || !isValidProjectUrl(repoUrl) || !isValidProjectUrl(videoUrl)) {
    return { error: "url", values };
  }
  if (hasIllegalGuaranteeClaim(title, tagline, description, problem, category)) {
    return { error: "claim", values };
  }
  if (!title || !tagline) return { error: "missing", values };
  // บังคับให้ทุกคนเขียนรายละเอียดโปรเจค (Owner สั่ง)
  if (!description) return { error: "desc", values };

  const coverFile = formData.get("cover");
  const videoFileInput = formData.get("video");
  const coverClaimed = await claimUploaded(formData.get("coverUploaded"), "image", user.id);
  const videoClaimed = await claimUploaded(formData.get("videoUploaded"), "video", user.id);
  if (coverClaimed === null) return { error: "cover", values };
  if (videoClaimed === null) return { error: "video", values };
  const coverUploaded = coverClaimed || await saveUpload(coverFile, "image");
  const videoFile = videoClaimed || await saveUpload(videoFileInput, "video");
  if (coverFile instanceof File && coverFile.size > 0 && !coverUploaded) return { error: "cover", values };
  if (videoFileInput instanceof File && videoFileInput.size > 0 && !videoFile) return { error: "video", values };

  const cover = coverUploaded || existing.cover_url || "";
  const video = videoFile || videoUrl || existing.video_url || "";

  // โปรเจคที่ approved แล้วคง approved ได้ก็ต่อเมื่อแก้แค่ส่วนที่ไม่เสี่ยง (สถานะ/สี/เทคโนโลยี)
  // ถ้าเปลี่ยนเนื้อหาที่ผู้ชมเห็น (ชื่อ คำอธิบาย ลิงก์ รูป วิดีโอ) → กลับเป็น pending ให้ตรวจใหม่
  // กันกรณีส่งโปรเจคดีให้ผ่านก่อน แล้วค่อยเปลี่ยนลิงก์เป็นเว็บหลอกลวง
  const oldLinks = await db
    .prepare("SELECT kind, href FROM project_links WHERE project_id = ? ORDER BY kind")
    .all<{ kind: string; href: string }>(existing.id);
  const linkOf = (kind: string) => oldLinks.find((l) => l.kind === kind)?.href ?? "";
  const contentChanged =
    title !== existing.title ||
    tagline !== existing.tagline ||
    description !== (existing.description ?? "") ||
    problem !== (existing.problem ?? "") ||
    category !== (existing.category ?? "") ||
    liveUrl !== linkOf("live") ||
    repoUrl !== linkOf("repo") ||
    cover !== (existing.cover_url || "") ||
    video !== (existing.video_url || "");
  const wasApproved = (existing.moderation_status ?? "approved") === "approved";
  const moderationStatus = wasApproved && !contentChanged ? "approved" : "pending";
  await transaction(async (tx) => {
  await tx.prepare(
    `UPDATE projects SET title = ?, tagline = ?, description = ?, problem = ?, category = ?,
       status = ?, gradient = ?, tech = ?, cover_url = ?, video_url = ?, updated_at = ?, moderation_status = ?
     WHERE id = ? AND author_id = ?`,
  ).run(
    title, tagline, description, problem, category, status, gradient,
    JSON.stringify(tech), cover, video, now(), moderationStatus, existing.id, user.id,
  );

  await tx.prepare("DELETE FROM project_links WHERE project_id = ?").run(existing.id);
  const linkStmt = tx.prepare(
    "INSERT INTO project_links (project_id, kind, label, href) VALUES (?, ?, ?, ?)",
  );
  if (liveUrl) await linkStmt.run(existing.id, "live", "เปิดเว็บไซต์ ↗", liveUrl);
  if (repoUrl) await linkStmt.run(existing.id, "repo", "ดูโค้ด ↗", repoUrl);
  });

  if (coverUploaded && existing.cover_url && existing.cover_url !== cover) await removeUploadFile(existing.cover_url);
  if ((videoFile || videoUrl) && existing.video_url && existing.video_url !== video) await removeUploadFile(existing.video_url);

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/p/${slug}`);
  revalidatePath(`/u/${user.username}`);
  redirect(`/p/${slug}`);
}

export async function deleteProjectAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");
  const slug = String(formData.get("slug") ?? "");

  let coverUrl = "";
  let videoUrl = "";
  await transaction(async tx => {
    if (!await proveCurrentPassword(tx, user.id, String(formData.get("password") ?? ""))) redirect(`/p/${slug}?error=wrongpass`);
    const proj = await tx
      .prepare("SELECT id, cover_url, video_url FROM projects WHERE slug = ? AND author_id = ?")
      .get<{ id: string; cover_url: string; video_url: string }>(slug, user.id);
    if (!proj) return;
    coverUrl = proj.cover_url || "";
    videoUrl = proj.video_url || "";
    // ลบแถวลูกที่อ้างโปรเจคนี้ก่อน (FK ใน DB จริงเป็น NO ACTION) — เรียงลูกก่อนแม่
    await tx.prepare(
      `DELETE FROM game_votes
       WHERE game_id IN (SELECT id FROM games WHERE project_id = ?)
          OR entry_id IN (SELECT id FROM game_entries WHERE project_id = ?)`,
    ).run(proj.id, proj.id);
    await tx.prepare(
      "DELETE FROM game_plays WHERE game_id IN (SELECT id FROM games WHERE project_id = ?)",
    ).run(proj.id);
    await tx.prepare("DELETE FROM game_entries WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM games WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM comments WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM likes WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM forks WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM project_links WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM reports WHERE target_type = 'project' AND target_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM projects WHERE slug = ? AND author_id = ?").run(slug, user.id);
  });

  await removeUploadFile(coverUrl);
  await removeUploadFile(videoUrl);

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/u/${user.username}`);
  redirect(`/u/${user.username}`);
}

/* ---------------- moderation (แอดมิน) ---------------- */

export async function adminSetModerationAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) redirect("/");
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!projectId || !["approved", "rejected", "flagged"].includes(status)) {
    redirect("/admin/moderation");
  }
  const proj = await db
    .prepare("SELECT slug FROM projects WHERE id = ?")
    .get<{ slug: string }>(projectId);
  if (!proj) redirect("/admin/moderation");
  await db
    .prepare("UPDATE projects SET moderation_status = ? WHERE id = ?")
    .run(status, projectId);
  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/admin/moderation");
  revalidatePath(`/p/${proj.slug}`);
  revalidatePath("/");
  redirect("/admin/moderation");
}

/**
 * แอดมินตัดสินรายงานผู้ใช้:
 * - confirm: หักความประพฤติ 10 คะแนน (ต่ำกว่า 50 = ระงับบัญชี) แล้วปิดรายงานที่ค้างทั้งหมดของคนนั้น
 * - dismiss: ปิดรายงานโดยไม่หักคะแนน
 * - unban: ปลดระงับและคืนคะแนนเป็น 50
 * บัญชีแอดมินถูกระงับผ่านทางนี้ไม่ได้
 */
export async function adminResolveUserReportAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) redirect("/");
  const targetId = String(formData.get("targetId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!targetId || !["confirm", "dismiss", "unban"].includes(decision)) redirect("/admin/moderation");

  const target = await db
    .prepare(
      `SELECT id, username, role,
              coalesce(is_admin, false) AS is_admin,
              email,
              coalesce(email_verified, false) AS email_verified,
              conduct
       FROM users
       WHERE id = ?`,
    )
    .get<{
      id: string;
      username: string;
      role: string | null;
      is_admin: boolean | number | null;
      email: string | null;
      email_verified: boolean | number | null;
      conduct: number | null;
    }>(targetId);
  if (!target) redirect("/admin/moderation");

  await transaction(async (tx) => {
    if (decision === "unban") {
      await tx
        .prepare("UPDATE users SET banned = 0, conduct = GREATEST(coalesce(conduct, 100), 50) WHERE id = ?")
        .run(target.id);
      return;
    }
    if (decision === "confirm" && !isAdminUser(target)) {
      const next = Math.max(0, (target.conduct ?? 100) - 10);
      await tx
        .prepare("UPDATE users SET conduct = ?, banned = CASE WHEN ? < 50 THEN 1 ELSE banned END WHERE id = ?")
        .run(next, next, target.id);
    }
    await tx
      .prepare("UPDATE reports SET status = ? WHERE target_type = 'user' AND target_id = ? AND status = 'open'")
      .run(decision === "confirm" ? "resolved" : "dismissed", target.id);
  });

  revalidatePath("/admin/moderation");
  redirect("/admin/moderation");
}

/* ---------------- chat ---------------- */

export async function sendMessageAction(formData: FormData) {
  // ใช้ session แบบเบา (1 คิวรี) — ไม่ต้องโหลด UserView เต็มตอนส่งข้อความ
  const user = await getCurrentUserLite();
  const to = String(formData.get("to") ?? "");
  const body = cleanUgcText(formData.get("body"), 1000);

  if (!user) redirect(`/login?next=/chat/${to}`);
  if (!body || !to) return;

  const ip = await requestIp();
  if (!(await allowAttempt("message", user.id, ip, MESSAGE_IP))) return;

  // ตรวจเงื่อนไข (มีตัวตน/ไม่ใช่ตัวเอง/ไม่บล็อก/ผู้ส่งติดตามคู่สนทนา) + บันทึก ในคำสั่งเดียว
  // ทักได้ทุกคน แต่ต้องติดตามคู่สนทนาก่อน (บังคับซ้ำฝั่งเซิร์ฟเวอร์ ไม่พึ่ง UI อย่างเดียว)
  const inserted = await db
    .prepare(
      `INSERT INTO messages (id, from_id, to_id, body, created_at)
       SELECT ?, ?, u.id, ?, ?
       FROM users u
       WHERE u.username = ?
         AND u.id <> ?
         AND NOT EXISTS (
           SELECT 1 FROM blocks b
           WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
              OR (b.blocker_id = u.id AND b.blocked_id = ?)
         )
         AND EXISTS (
           SELECT 1 FROM follows f
           WHERE f.follower_id = ? AND f.following_id = u.id
         )
       RETURNING id`,
    )
    .get<{ id: string }>(
      uid(),
      user.id,
      body,
      now(),
      to,
      user.id,
      user.id,
      user.id,
      user.id,
    );
  if (!inserted) return;
}

/* ---------------- settings ---------------- */

import fs from "node:fs";
import path from "node:path";

const AVATAR_PAIRS: Record<string, [string, string]> = {
  blue: ["#4b8ef8", "#0f9d58"],
  teal: ["#12a8a0", "#1a6ef5"],
  green: ["#0f9d58", "#38a3f2"],
  violet: ["#1a6ef5", "#8b5cf6"],
  amber: ["#e0a33a", "#c2410c"],
  slate: ["#64748b", "#1e293b"],
};

export async function updateProfileSettingsAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const name = cleanUgcText(formData.get("name"), 60, { singleLine: true });
  const bio = cleanUgcText(formData.get("bio"), 400);
  const emailRaw = cleanUgcText(formData.get("email"), 120, { singleLine: true });
  const phone = cleanUgcText(formData.get("phone"), 30, { singleLine: true });
  const skills = String(formData.get("skills") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 12);
  const websiteRaw = String(formData.get("website") ?? "").trim().slice(0, 200);
  const website = websiteRaw && isValidProjectUrl(websiteRaw) ? websiteRaw : "";
  const avatarKey = String(formData.get("avatar") ?? "blue");
  const pair = AVATAR_PAIRS[avatarKey] ?? AVATAR_PAIRS.blue;

  const roleRaw = String(formData.get("role") ?? "both");
  const role = ["viewer", "developer", "both"].includes(roleRaw) ? roleRaw : "both";
  const track = cleanUgcText(formData.get("track"), 40, { singleLine: true });
  const ageRaw = Number(formData.get("age") ?? 0);
  const age = Number.isFinite(ageRaw) ? Math.min(100, Math.max(0, Math.round(ageRaw))) : 0;

  // รูปโปรไฟล์: อัปโหลดใหม่ > ลบรูป > คงรูปเดิม
  const avatarFile = formData.get("avatarFile");
  const uploaded = await saveUpload(avatarFile, "image");
  if (avatarFile instanceof File && avatarFile.size > 0 && !uploaded) {
    redirect("/settings?error=avatar#profile");
  }
  const removeAvatar = formData.get("removeAvatar") ? true : false;
  const avatarUrl = uploaded || (removeAvatar ? "" : user.avatarUrl);

  // รูปหน้าปก: อัปโหลดใหม่ > ลบรูป > คงรูปเดิม
  const coverFile = formData.get("coverFile");
  const coverUploaded = await saveUpload(coverFile, "image");
  if (coverFile instanceof File && coverFile.size > 0 && !coverUploaded) {
    redirect("/settings?error=avatar#profile");
  }
  const removeCover = formData.get("removeCover") ? true : false;
  const coverUrl = coverUploaded || (removeCover ? "" : user.coverUrl);

  // ชื่อผู้ใช้: เปลี่ยนได้ 1 ครั้งใน 30 วัน
  const usernameRaw = String(formData.get("username") ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  let username = user.username;
  let usernameChangedAt = user.usernameChangedAt;

  if (usernameRaw && usernameRaw !== user.username) {
    if (!/^[a-z0-9_]{3,24}$/.test(usernameRaw)) {
      redirect("/settings?error=username_format#profile");
    }

    const last = user.usernameChangedAt ? new Date(user.usernameChangedAt).getTime() : 0;
    if (last && Date.now() - last < 30 * 24 * 60 * 60 * 1000) {
      redirect("/settings?error=username_cooldown#profile");
    }

    const clash = await db
      .prepare("SELECT 1 AS x FROM users WHERE lower(username) = lower(?) AND id <> ?")
      .get(usernameRaw, user.id);
    if (clash) redirect("/settings?error=username_taken#profile");

    username = usernameRaw;
    usernameChangedAt = now();
  }

  // การจัดการอีเมล:
  // - บัญชี Google คงอีเมลเดิมเสมอ (OAuth ผูกกับอีเมล Google ที่ยืนยันแล้ว)
  // - หากลบอีเมลออก (ค่าว่าง) → ล้างทั้ง email, pending_email และสถานะยืนยัน
  // - หากกรอกอีเมลใหม่ที่ต่างจากอีเมลหลักปัจจุบัน → ห้ามเขียนทับ users.email ทันที!
  //   เก็บไว้ใน pending_email + สร้างโทเคนยืนยันแบบ SHA-256 (หมดอายุใน 24 ชม., single-use) แล้วส่งลิงก์ไปที่อีเมลใหม่
  const emailInput = emailRaw.trim();
  const currentEmail = (user.email ?? "").trim();
  type EmailActionMode = "unchanged" | "clear" | "pending";
  let emailMode: EmailActionMode = "unchanged";
  let verifyToken: ReturnType<typeof createEmailVerifyToken> | null = null;
  let verifyTargetKey = "";
  let verifyIpKey = "";

  if (!user.socialGoogle) {
    if (emailInput === "") {
      if (currentEmail !== "" || user.pendingEmail !== "") {
        emailMode = "clear";
      }
    } else if (emailInput.toLowerCase() !== currentEmail.toLowerCase()) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput)) {
        redirect("/settings?error=email_format#profile");
      }
      const ip = await requestIp();
      verifyTargetKey = attemptHash("verify-email-target", emailInput, "");
      verifyIpKey = attemptHash("verify-email-ip", "", ip);
      const [targetBlocked, ipBlocked] = await Promise.all([
        isOverLimit(verifyTargetKey, "verify-email-target", VERIFY_EMAIL_TARGET),
        isOverLimit(verifyIpKey, "verify-email-ip", VERIFY_EMAIL_IP),
      ]);
      if (targetBlocked || ipBlocked) {
        redirect("/settings?error=email_slow#profile");
      }
      emailMode = "pending";
      verifyToken = createEmailVerifyToken();
    }
  }

  let txError = "";
  try {
    await transaction(async (tx) => {
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`user:${username}`);
      const userClash = await tx
        .prepare("SELECT 1 AS x FROM users WHERE lower(username) = lower(?) AND id <> ?")
        .get(username, user.id);
      if (userClash) {
        txError = "username_taken";
        return;
      }

      if (emailMode === "pending" && verifyToken) {
        await tx
          .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
          .get(`email:${emailInput.toLowerCase()}`);
        const emailClash = await tx
          .prepare(
            `SELECT 1 AS x
             FROM users
             WHERE email <> ''
               AND coalesce(email_verified, false) = true
               AND lower(email) = lower(?)
               AND id <> ?`,
          )
          .get(emailInput, user.id);
        if (emailClash) {
          txError = "email_taken";
          return;
        }
        // ไม่เขียนทับคอลัมน์ email หลักจนกว่าผู้ใช้จะคลิกลิงก์ยืนยันจากกล่องจดหมายของอีเมลใหม่
        await tx
          .prepare(
            `UPDATE users
             SET name = ?, bio = ?, phone = ?, skills = ?, links = ?,
                 avatar_a = ?, avatar_b = ?, role = ?, track = ?, age = ?, avatar_url = ?, cover_url = ?,
                 username = ?, username_changed_at = ?,
                 pending_email = ?, email_verify_token_hash = ?, email_verify_expires_at = ?
             WHERE id = ?`,
          )
          .run(
            name || user.name,
            bio,
            phone,
            JSON.stringify(skills),
            JSON.stringify(website ? [{ label: website, href: website }] : []),
            pair[0],
            pair[1],
            role,
            track,
            age,
            avatarUrl,
            coverUrl,
            username,
            usernameChangedAt,
            emailInput,
            verifyToken.hash,
            verifyToken.expiresAt,
            user.id,
          );
        return;
      }

      if (emailMode === "clear") {
        await tx
          .prepare(
            `UPDATE users
             SET name = ?, bio = ?, email = '', email_verified = false, email_verified_at = NULL,
                 pending_email = '', email_verify_token_hash = NULL, email_verify_expires_at = NULL,
                 phone = ?, skills = ?, links = ?,
                 avatar_a = ?, avatar_b = ?, role = ?, track = ?, age = ?, avatar_url = ?, cover_url = ?,
                 username = ?, username_changed_at = ?
             WHERE id = ?`,
          )
          .run(
            name || user.name,
            bio,
            phone,
            JSON.stringify(skills),
            JSON.stringify(website ? [{ label: website, href: website }] : []),
            pair[0],
            pair[1],
            role,
            track,
            age,
            avatarUrl,
            coverUrl,
            username,
            usernameChangedAt,
            user.id,
          );
        return;
      }

      await tx
        .prepare(
          `UPDATE users
           SET name = ?, bio = ?, phone = ?, skills = ?, links = ?,
               avatar_a = ?, avatar_b = ?, role = ?, track = ?, age = ?, avatar_url = ?, cover_url = ?,
               username = ?, username_changed_at = ?
           WHERE id = ?`,
        )
        .run(
          name || user.name,
          bio,
          phone,
          JSON.stringify(skills),
          JSON.stringify(website ? [{ label: website, href: website }] : []),
          pair[0],
          pair[1],
          role,
          track,
          age,
          avatarUrl,
          coverUrl,
          username,
          usernameChangedAt,
          user.id,
        );
    });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e?.code === "23505" || /duplicate key|unique/i.test(e?.message ?? "")) {
      redirect("/settings?error=username_taken#profile");
    }
    throw err;
  }

  if (txError) {
    redirect(`/settings?error=${txError}#profile`);
  }

  if (emailMode === "pending" && verifyToken) {
    await Promise.all([
      recordAttempt(verifyTargetKey, "verify-email-target"),
      recordAttempt(verifyIpKey, "verify-email-ip"),
    ]);
    await sweepAttempts();
    await sendVerificationEmail(emailInput, verifyToken.token, "change");
  }

  updateTag("home-feed");
  revalidatePath("/settings");
  revalidatePath(`/u/${username}`);
  redirect(
    emailMode === "pending" ? "/settings?saved=email_pending#profile" : "/settings?saved=profile#profile",
  );
}

/** ส่งลิงก์ยืนยันอีเมลซ้ำ (สำหรับ pending_email ที่รอยืนยัน หรืออีเมลสมัครสมาชิกที่ยังไม่ยืนยัน) */
export async function resendEmailVerificationAction() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");
  if (user.socialGoogle) redirect("/settings#profile");

  const isChange = user.pendingEmail.trim() !== "";
  const targetEmail = (isChange ? user.pendingEmail : !user.emailVerified ? user.email : "").trim();
  if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
    redirect("/settings#profile");
  }

  const ip = await requestIp();
  const targetKey = attemptHash("verify-email-target", targetEmail, "");
  const ipKey = attemptHash("verify-email-ip", "", ip);
  const [targetBlocked, ipBlocked] = await Promise.all([
    isOverLimit(targetKey, "verify-email-target", VERIFY_EMAIL_TARGET),
    isOverLimit(ipKey, "verify-email-ip", VERIFY_EMAIL_IP),
  ]);
  if (targetBlocked || ipBlocked) {
    redirect("/settings?error=email_slow#profile");
  }

  const emailClash = await db
    .prepare(
      `SELECT 1 AS x
       FROM users
       WHERE email <> ''
         AND coalesce(email_verified, false) = true
         AND lower(email) = lower(?)
         AND id <> ?`,
    )
    .get(targetEmail, user.id);
  if (emailClash) {
    redirect("/settings?error=email_taken#profile");
  }

  const verifyToken = createEmailVerifyToken();
  await db
    .prepare(
      "UPDATE users SET email_verify_token_hash = ?, email_verify_expires_at = ? WHERE id = ?",
    )
    .run(verifyToken.hash, verifyToken.expiresAt, user.id);

  await Promise.all([
    recordAttempt(targetKey, "verify-email-target"),
    recordAttempt(ipKey, "verify-email-ip"),
  ]);
  await sweepAttempts();
  await sendVerificationEmail(targetEmail, verifyToken.token, isChange ? "change" : "signup");

  revalidatePath("/settings");
  redirect("/settings?saved=email_resent#profile");
}

/** ยกเลิกคำขอเปลี่ยนอีเมลที่รอยืนยันอยู่ โดยคงอีเมลหลักเดิมไว้ตามปกติ */
export async function cancelPendingEmailAction() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  await db
    .prepare(
      `UPDATE users
       SET pending_email = '',
           email_verify_token_hash = NULL,
           email_verify_expires_at = NULL
       WHERE id = ?`,
    )
    .run(user.id);

  revalidatePath("/settings");
  redirect("/settings?saved=email_cancelled#profile");
}

export async function updatePasswordAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next.length < 8) redirect("/settings?error=short#account");
  if (next !== confirm) redirect("/settings?error=mismatch#account");

  if (Buffer.byteLength(next) > 4096) redirect("/settings?error=long#account");
  await transaction(async tx => {
    if (!await proveCurrentPassword(tx, user.id, current)) redirect("/settings?error=wrongpass#account");
    await tx.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(next), user.id);
    await tx.prepare("DELETE FROM sila_private.sessions WHERE user_id = ?").run(user.id);
  });
  await clearSession();
  redirect("/login?changed=1&next=/settings");
}

export async function updateSecurityAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const google = formData.get("google") ? 1 : 0;

  // LINE / 2FA ถูกเอาออกจากหน้าตั้งค่าแล้ว — อัปเดตเฉพาะ Google
  await db.prepare("UPDATE users SET social_google = ? WHERE id = ?").run(google, user.id);

  revalidatePath("/settings");
  redirect("/settings?saved=security#account");
}

export async function updateNotificationsAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  await db.prepare("UPDATE users SET notify_email = ?, notify_system = ?, notify_app = ? WHERE id = ?").run(
    formData.get("email") ? 1 : 0,
    formData.get("system") ? 1 : 0,
    formData.get("app") ? 1 : 0,
    user.id,
  );

  revalidatePath("/settings");
  redirect("/settings?saved=notifications#notifications");
}

export async function updateAppearanceAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  // ธีมเปลี่ยนจากปุ่มมุมขวาบน (header) เท่านั้น — ฟอร์มนี้ไม่มีช่องธีมแล้ว ถ้าไม่ส่งมาให้คงค่าเดิม
  const themeRaw = formData.get("theme");
  const theme = themeRaw ? String(themeRaw) : user.themePref;
  const lang = String(formData.get("lang") ?? "th");
  let timezone = String(formData.get("timezone") ?? "Asia/Bangkok");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    timezone = "Asia/Bangkok"; // ชื่อ timezone ไม่ถูกต้อง → ค่าเริ่มต้น
  }

  await db.prepare("UPDATE users SET theme = ?, lang = ?, timezone = ? WHERE id = ?").run(
    theme === "dark" || theme === "light" ? theme : "system",
    lang === "en" ? "en" : "th",
    timezone,
    user.id,
  );

  revalidatePath("/settings");
  revalidatePath("/");
  redirect("/settings?saved=appearance#appearance");
}

export async function updatePrivacyAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const visibility = String(formData.get("visibility") ?? "public");
  const cookies = formData.get("cookies") ? 1 : 0;

  await db.prepare("UPDATE users SET visibility = ?, cookies_ok = ? WHERE id = ?").run(
    ["public", "followers", "private"].includes(visibility) ? visibility : "public",
    cookies,
    user.id,
  );

  revalidatePath("/settings");
  revalidatePath(`/u/${user.username}`);
  redirect("/settings?saved=privacy#privacy");
}

export async function deleteAccountAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");

  const confirm = String(formData.get("confirm") ?? "");
  if (confirm !== user.username) redirect("/settings?error=confirm#danger");

  await transaction(async tx => {
    if (!await proveCurrentPassword(tx, user.id, String(formData.get("password") ?? ""))) {
      redirect("/settings?error=wrongpass#danger");
    }
    await deleteAccountData(tx, user.id);
  });
  await clearSession();
  revalidatePath("/");
  redirect("/");
}

async function deleteAccountData(db: typeof import("@/lib/db").db, del: string) {
  const myProjects = "SELECT id FROM projects WHERE author_id = ?";
  const myGames = `SELECT id FROM games WHERE project_id IN (${myProjects})`;
  const myEntries = "SELECT id FROM game_entries WHERE user_id = ?";

  // ลบข้อมูลที่ไม่ใช่ของเราแต่อ้างถึงโปรเจค/เกมของเราก่อน
  await db
    .prepare(
      `DELETE FROM game_votes
       WHERE voter_id = ? OR entry_id IN (${myEntries}) OR game_id IN (${myGames})`,
    )
    .run(del, del, del);
  await db
    .prepare(`DELETE FROM game_plays WHERE user_id = ? OR game_id IN (${myGames})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM game_entries WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db.prepare(`DELETE FROM games WHERE project_id IN (${myProjects})`).run(del);

  await db.prepare("DELETE FROM profile_ratings WHERE rater_id = ? OR target_id = ?").run(del, del);
  // ตารางที่ไม่อยู่ใน schema.sql แต่ FK อ้าง users แบบ NO ACTION ใน DB จริง — ต้องลบเองก่อน users ไม่งั้น DELETE FROM users พัง 500
  await db.prepare("DELETE FROM profile_reviews WHERE author_id = ? OR target_id = ?").run(del, del);
  await db.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(del, del);
  await db.prepare("DELETE FROM onboarding WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM ai_messages WHERE user_id = ?").run(del);
  await db
    .prepare(`DELETE FROM forks WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM comments WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM likes WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM project_links WHERE project_id IN (${myProjects})`)
    .run(del);
  await db.prepare("DELETE FROM follows WHERE follower_id = ? OR following_id = ?").run(del, del);
  await db.prepare("DELETE FROM messages WHERE from_id = ? OR to_id = ?").run(del, del);
  await db.prepare("DELETE FROM reports WHERE reporter_id = ?").run(del);
  // ตารางที่เพิ่มทีหลัง (ไม่มี FK) — เก็บกวาดไม่ให้ข้อมูลค้างแบบกำพร้า
  await db.prepare("DELETE FROM comment_likes WHERE user_id = ?").run(del);
  // ตารางเกม/ชุมชน/ตลาด/ตารางเรียน ที่มี FK อ้าง users (ลบลูกก่อนเสมอ)
  await db
    .prepare(
      `DELETE FROM mb_scores
       WHERE user_id = ? OR room_id IN (SELECT id FROM mb_rooms WHERE host_id = ? OR guest_id = ?)`,
    )
    .run(del, del, del);
  await db.prepare("DELETE FROM mb_rooms WHERE host_id = ? OR guest_id = ?").run(del, del);
  await db
    .prepare(
      `DELETE FROM gc_comments
       WHERE user_id = ? OR post_id IN (SELECT id FROM gc_posts WHERE user_id = ?)`,
    )
    .run(del, del);
  await db
    .prepare(
      `DELETE FROM gc_likes
       WHERE user_id = ? OR post_id IN (SELECT id FROM gc_posts WHERE user_id = ?)`,
    )
    .run(del, del);
  await db.prepare("DELETE FROM gc_posts WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM market_items WHERE seller_id = ? OR buyer_id = ?").run(del, del);
  await db.prepare("DELETE FROM study_tasks WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM period_logs WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM rr_bookings WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM mt_goal WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM mt_tx WHERE user_id = ?").run(del);
  await db
    .prepare(`DELETE FROM project_ping_dedupes WHERE viewer_key = ? OR project_id IN (${myProjects})`)
    .run(`u:${del}`, del);
  await db.prepare("DELETE FROM projects WHERE author_id = ?").run(del);
  await db.prepare("DELETE FROM users WHERE id = ?").run(del);
}

export async function setThemePreferenceAction(theme: string) {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("UPDATE users SET theme = ? WHERE id = ?").run(
    theme === "dark" ? "dark" : "light",
    user.id,
  );
  revalidatePath("/settings");
}

/* ---------------- notifications / views / reports ---------------- */

export async function markNotificationsSeenAction() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("UPDATE users SET notif_seen_at = ? WHERE id = ?").run(new Date().toISOString(), user.id);
  revalidatePath("/notifications");
  revalidatePath("/");
}

/** คีย์ผู้ชมสำหรับกันนับซ้ำ: ผู้ใช้ที่ล็อกอินใช้ id, ผู้เยี่ยมชมใช้คุกกี้ถาวร */
async function viewerKey(): Promise<string> {
  const store = await cookies();
  let vid = store.get("sila_vid")?.value;
  if (!vid || !/^[a-f0-9-]{20,}$/.test(vid)) {
    vid = uid();
    store.set("sila_vid", vid, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return vid;
}

/**
 * นับยอดเข้าชม/เล่น แบบไม่ซ้ำ: 1 ครั้งต่อ (โปรเจค, ผู้ดู, วัน)
 * เจ้าของเปิดดูเองหรือกดรีเฟรชไม่ทำตัวเลขเพิ่ม
 */
async function pingOnce(slug: string, kind: "view" | "play") {
  const proj = await db
    .prepare("SELECT id, author_id FROM projects WHERE slug = ?")
    .get<{ id: string; author_id: string }>(slug);
  if (!proj) return;

  const user = await getCurrentUser();
  if (user && user.id === proj.author_id) return;

  const key = user ? `u:${user.id}` : `a:${await viewerKey()}`;
  const day = new Date().toISOString().slice(0, 10);

  const ins = await db
    .prepare(
      `INSERT INTO project_ping_dedupes (project_id, viewer_key, kind, day)
       VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    )
    .run(proj.id, key, kind, day);
  if (!ins.changes) return; // วันนี้ของคนนี้ นับไปแล้ว

  const col = kind === "view" ? "views" : "plays";
  await db
    .prepare(`UPDATE projects SET ${col} = COALESCE(${col}, 0) + 1 WHERE id = ?`)
    .run(proj.id);
}

export async function pingProjectViewAction(slug: string) {
  await pingOnce(slug, "view");
}

export async function pingProjectPlayAction(slug: string) {
  await pingOnce(slug, "play");
}

export async function createReportAction(formData: FormData) {
  const user = await getCurrentUser();
  const targetType = String(formData.get("targetType") ?? "project");
  const targetId = String(formData.get("targetId") ?? "");
  const reason = cleanUgcText(formData.get("reason"), 80, { singleLine: true });
  const detail = cleanUgcText(formData.get("detail"), 600);
  const slug = String(formData.get("slug") ?? "");

  if (!targetId || !reason) redirect(`/report/${slug}?error=missing`);

  const ip = await requestIp();
  if (!(await allowAttempt("report", "", ip, REPORT_IP))) redirect(`/report/${slug}?error=limit`);

  // targetType/targetId ต้องชี้ของจริง (กันการยิงรายงานขยะใส่ id มั่ว)
  const table = targetType === "user" ? "users" : targetType === "project" ? "projects" : null;
  if (!table) redirect(`/report/${slug}?error=missing`);
  const target = await db.prepare(`SELECT 1 AS x FROM ${table} WHERE id = ?`).get(targetId);
  if (!target) redirect(`/report/${slug}?error=missing`);

  await transaction(async (tx) => {
    if (user?.id) {
      await tx
        .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
        .get(`report:${targetType}:${targetId}:${user.id}`);
      const dupSql =
        targetType === "user"
          ? "SELECT 1 AS x FROM reports WHERE target_type = 'user' AND target_id = ? AND reporter_id = ?"
          : "SELECT 1 AS x FROM reports WHERE target_type = 'project' AND status = 'open' AND target_id = ? AND reporter_id = ?";
      const dup = await tx.prepare(dupSql).get(targetId, user.id);
      if (dup) return;
    }
    await tx
      .prepare(
        "INSERT INTO reports (id, target_type, target_id, reporter_id, reason, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
      )
      .run(uid(), targetType, targetId, user?.id ?? null, reason, detail, now());
  });

  redirect(`/report/${slug}?sent=1`);
}

/* ---------------- รายงาน / บล็อกผู้ใช้ ---------------- */

export async function reportUserAction(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/chat/${username}`);

  const reason = cleanUgcText(formData.get("reason"), 80, { singleLine: true });
  const detail = cleanUgcText(formData.get("detail"), 600);

  const target = await db
    .prepare("SELECT id, conduct FROM users WHERE username = ?")
    .get<{ id: string; conduct: number }>(username);

  if (!target || target.id === me.id || !reason) redirect(`/chat/${username}`);

  // หนึ่งคนรายงานได้ครั้งเดียว (ล็อก atomic ใน transaction กันยิงซ้ำพร้อมกัน)
  await transaction(async (tx) => {
    await tx
      .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
      .get(`report:user:${target.id}:${me.id}`);
    const dup = await tx
      .prepare("SELECT 1 AS x FROM reports WHERE target_type = 'user' AND target_id = ? AND reporter_id = ?")
      .get(target.id, me.id);
    if (!dup) {
      await tx
        .prepare(
          `INSERT INTO reports (id, target_type, target_id, reporter_id, reason, detail, status, created_at)
           VALUES (?, 'user', ?, ?, ?, ?, 'open', ?) ON CONFLICT DO NOTHING`,
        )
        .run(uid(), target.id, me.id, reason, detail, now());
    }
  });

  revalidatePath("/chat");
  redirect(`/chat/${username}?reported=1`);
}

export async function toggleBlockAction(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/chat/${username}`);

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) redirect(`/chat/${username}`);

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?")
      .run(me.id, target.id);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?) ON CONFLICT (blocker_id, blocked_id) DO NOTHING",
        )
        .run(me.id, target.id, now());
    }
  });

  revalidatePath("/chat");
  revalidatePath(`/chat/${username}`);
  redirect(`/chat/${username}`);
}

/* ---------------- เครดิตโปรไฟล์ (โพสต์) ---------------- */

export async function createProfilePostAction(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/u/${username}`);
  if (me.banned) redirect("/login?banned=1");

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) redirect(`/u/${username}`);

  if (!(await allowAttempt("profile-post", me.id, await requestIp(), COMMENT_IP))) {
    redirect(`/u/${username}`);
  }

  const body = cleanUgcText(formData.get("body"), 600);
  const file = formData.get("image");
  const image = await saveUpload(file, "image");

  if (file instanceof File && file.size > 0 && !image) {
    redirect(`/u/${username}?tab=credit&error=image`);
  }
  if (!body && !image) redirect(`/u/${username}?tab=credit&error=empty`);

  await db
    .prepare(
      `INSERT INTO profile_reviews (id, target_id, author_id, stars, body, image_url, created_at)
       VALUES (?, ?, ?, 5, ?, ?, ?)`,
    )
    .run(uid(), target.id, me.id, body, image, now());

  revalidatePath(`/u/${username}`);
  redirect(`/u/${username}?tab=credit`);
}

export async function deleteProfilePostAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const username = String(formData.get("username") ?? "");

  await db.prepare("DELETE FROM profile_reviews WHERE id = ? AND author_id = ?").run(id, me.id);
  revalidatePath(`/u/${username}`);
  redirect(`/u/${username}?tab=credit`);
}
