import "../server-only";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { resendConfigured, sendEmail } from "@/lib/email";
import {
  FORGOT_EMAIL,
  FORGOT_IP,
  REGISTER_IDENTITY,
  REGISTER_IP,
  RESET_IP,
  attemptHash,
} from "@/lib/rate-limit";
import {
  countAttempts,
  isOverLimit,
  recordAttempt,
  releaseLogin,
  reserveLogin,
  sweepAttempts,
} from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { safeLocalPath } from "@/lib/safe-path";
import { clearSession, getCurrentUser, hashPassword, login } from "@/lib/session";
import { SITE_URL } from "@/lib/site";

export type RegisterFormState = {
  error?: string;
  values?: { username: string; email: string };
} | null;

export async function loginImpl(formData: FormData) {
  const target = String(formData.get("next") ?? "");
  const next = safeLocalPath(target);
  const username = String(formData.get("username") ?? "").trim().toLowerCase();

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
  revalidatePath("/", "layout");
  if (next) redirect(next);

  const ob = await db
    .prepare("SELECT done FROM onboarding WHERE user_id = ?")
    .get<{ done: number }>(userId);
  redirect(ob?.done === 1 ? "/" : "/welcome");
}

export async function registerImpl(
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
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "email", values };

  // กันสแปมสมัคร: 5 ครั้ง/ชั่วโมง ต่อ IP + 5 ครั้ง/ชั่วโมง ต่อ username + ต่อ email
  const ip = await requestIp();
  const ipKey = attemptHash("register", "any", ip);
  const userKey = attemptHash("register-user", username, "");
  const emailKey = email ? attemptHash("register-email", email, "") : "";
  const [ipBlocked, userBlocked, emailBlocked] = await Promise.all([
    isOverLimit(ipKey, "register", REGISTER_IP),
    isOverLimit(userKey, "register-user", REGISTER_IDENTITY),
    emailKey ? isOverLimit(emailKey, "register-email", REGISTER_IDENTITY) : Promise.resolve(false),
  ]);
  if (ipBlocked || userBlocked || emailBlocked) return { error: "slow", values };
  await Promise.all([
    recordAttempt(ipKey, "register"),
    recordAttempt(userKey, "register-user"),
    ...(emailKey ? [recordAttempt(emailKey, "register-email")] : []),
  ]);

  // คำนวณ scrypt ก่อนเช็คซ้ำ และรวมรหัสข้อผิดพลาดเป็น "taken" เดียวกันทั้งชื่อผู้ใช้และอีเมล
  // เพื่อป้องกัน Account / Email Enumeration ทั้งจากข้อความตอบกลับและเวลาในการประมวลผล
  const passwordHash = await hashPassword(password);

  let conflict = false;
  try {
    await transaction(async (tx) => {
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`user:${username}`);
      if (email) {
        await tx
          .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
          .get(`email:${email.toLowerCase()}`);
      }
      const clash = await tx
        .prepare("SELECT id FROM users WHERE lower(username) = lower(?)")
        .get(username);
      if (clash) {
        conflict = true;
        return;
      }
      if (email) {
        const emailClash = await tx
          .prepare("SELECT id FROM users WHERE email <> '' AND lower(email) = lower(?)")
          .get(email);
        if (emailClash) {
          conflict = true;
          return;
        }
      }
      await tx
        .prepare(
          `INSERT INTO users (id, username, name, initial, password_hash, email, banned, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
        )
        .run(
          uid(),
          username,
          username,
          username.charAt(0).toUpperCase(),
          passwordHash,
          email,
          now(),
        );
    });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e?.code === "23505" || /duplicate key|unique/i.test(e?.message ?? "")) {
      return { error: "taken", values };
    }
    throw err;
  }
  if (conflict) return { error: "taken", values };

  const userId = await login(username, password);
  if (userId) revalidatePath("/", "layout");
  redirect(userId ? "/welcome" : "/login");
}

export async function saveOnboardingImpl(formData: FormData) {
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

  if (age > 0) {
    await db.prepare("UPDATE users SET age = ? WHERE id = ?").run(age, me.id);
  }

  revalidatePath("/");
  redirect("/");
}

export async function forgotPasswordImpl(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (email) {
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

      const user = await db
        .prepare(
          "SELECT id, username, (reset_expires_at > now()) AS still_valid FROM users WHERE email <> '' AND lower(email) = lower(?)",
        )
        .get<{ id: string; username: string; still_valid: boolean }>(email);
      if (user && !user.still_valid) {
        const token = randomBytes(32).toString("hex");
        const hash = createHash("sha256").update(token).digest("hex");
        const expires = new Date(Date.now() + 30 * 60_000).toISOString();
        await db
          .prepare("UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?")
          .run(hash, expires, user.id);

        if (resendConfigured()) {
          const link = `${SITE_URL}/reset?token=${token}`;
          const sent = await sendEmail({
            to: email,
            subject: "รีเซ็ตรหัสผ่าน Lan Project",
            text: `สวัสดีครับ\n\nได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี Lan Project ของคุณ\nเปิดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่ (หมดอายุใน 30 นาที):\n${link}\n\nหากคุณไม่ได้ร้องขอ โปรดละเว้นอีเมลนี้ได้เลย รหัสผ่านของคุณจะไม่ถูกเปลี่ยน\n\n— Lan Project`,
          });
          if (!sent) {
            await db
              .prepare("UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?")
              .run(user.id);
          }
        } else {
          console.warn(`password reset requested: user=${user.username}`);
        }
      }
    }
  }
  redirect("/forgot?sent=1");
}

export async function resetPasswordImpl(formData: FormData) {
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
      .prepare(
        "UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?",
      )
      .run(await hashPassword(password), user.id);
    await tx.prepare("DELETE FROM sila_private.sessions WHERE user_id = ?").run(user.id);
    done = true;
  });
  if (!done) redirect("/reset?error=invalid");
  await clearSession();
  revalidatePath("/", "layout");
  redirect("/login?changed=1");
}

export async function logoutImpl() {
  await clearSession();
  revalidatePath("/", "layout");
  redirect("/");
}
