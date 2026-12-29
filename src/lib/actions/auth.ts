/* ------------------------------------------------------------
   Auth (login / register / onboarding / reset / logout)
   (แยกจาก src/app/actions.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { isReservedEmail, isReservedUsername, PROVEN } from "@/lib/identity";
import { AUDIENCES, INTERESTS, STUDY_LEVELS, WORK_STYLES } from "@/lib/interests";
import { safeLocalPath } from "@/lib/safe-path";
import { resendConfigured, sendEmail } from "@/lib/email";
import { clearSession, getCurrentUser, hashPassword, login } from "@/lib/session";
import { FORGOT_EMAIL, FORGOT_IP, REGISTER_IDENTITY, REGISTER_IP, RESET_IP, attemptHash } from "@/lib/rate-limit";
import { releaseLogin, reserveLogin, reserveWindowAttempts, sweepAttempts, type WindowCheck } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { SITE_URL } from "@/lib/site";

/* ---------------- auth ---------------- */

export async function loginActionImpl(formData: FormData) {
  const target = String(formData.get("next") ?? "");
  const next = safeLocalPath(target);
  const username = String(formData.get("username") ?? "").trim().toLowerCase();

  // กันเดารหัสผ่าน 3 ชั้น:
  //  1) ต่อคู่ (IP + ชื่อผู้ใช้): 5 ครั้งแรกผ่านได้ หลังจากนั้นมี cooldown แบบ exponential (60s → … → 15 นาที)
  //  2) ต่อ IP: 20 ครั้ง/นาที (กัน password spraying ข้ามชื่อผู้ใช้)
  //  3) ต่อชื่อผู้ใช้แบบไม่ผูก IP: 25 ครั้งที่ล้มเหลว/15 นาที (กันบอตสลับหลาย IP หรือกรณี proxy ส่ง IP ไม่ตรง)
  // การจองสิทธิ์เป็น atomic (advisory lock + insert ใน transaction) → request พร้อมกันก็ไม่เกินเพดาน
  // ข้อความ error เป็นแบบรวม ไม่บอกว่าชื่อผู้ใช้มีจริงหรือไม่
  const ip = await requestIp();
  const key = attemptHash("login", username, ip);
  const ipKey = attemptHash("login-ip", "", ip);
  const userKey = username ? attemptHash("login-user", username, "") : undefined;
  const reserved = await reserveLogin(key, ipKey, userKey);
  if (reserved.wait > 0) {
    redirect(`/login?error=locked&wait=${reserved.wait}&next=${encodeURIComponent(next)}`);
  }

  const userId = await login(username, String(formData.get("password") ?? ""));
  if (!userId) {
    await sweepAttempts();
    redirect(`/login?error=credentials&next=${encodeURIComponent(next)}`);
  }
  await releaseLogin(key, reserved.accountRowId, reserved.ipRowId, reserved.userRowId, userKey);
  // session เปลี่ยนแล้ว → invalidate layout ให้ทุกแท็บเห็นสถานะล่าสุด (Next 16 revalidate เฉพาะแท็บที่เรียก action)
  revalidatePath("/", "layout");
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

export async function registerActionImpl(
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
  // อีเมลไม่บังคับ — ถ้ากรอกมาต้องถูกรูปแบบ และต้องไม่ซ้ำกับบัญชีอื่น
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "email", values };
  if (isReservedUsername(username)) return { error: "taken", values };
  if (isReservedEmail(email)) return { error: "emailTaken", values };

  // กันสแปมสมัครแบบ atomic: 5 ครั้ง/ชั่วโมง ต่อ IP + 5 ครั้ง/ชั่วโมง ต่อ username + ต่อ email
  // ใช้ advisory lock ใน transaction เดียวกัน กันการยิงคำขอสมัครพร้อมกันหลายครั้งทะลุเพดาน
  const ip = await requestIp();
  const ipKey = attemptHash("register", "any", ip);
  const userKey = attemptHash("register-user", username, "");
  const registerChecks: WindowCheck[] = [
    { keyHash: ipKey, kind: "register", policy: REGISTER_IP },
    { keyHash: userKey, kind: "register-user", policy: REGISTER_IDENTITY },
  ];
  if (email) {
    registerChecks.push({
      keyHash: attemptHash("register-email", email, ""),
      kind: "register-email",
      policy: REGISTER_IDENTITY,
    });
  }
  if (!(await reserveWindowAttempts(registerChecks))) return { error: "slow", values };

  // ตรวจชื่อ/อีเมลซ้ำก่อนคำนวณ scrypt (1 request = 1 scrypt แพง) แล้วยังเช็คซ้ำใน transaction กัน race
  const clash = await db
    .prepare("SELECT id FROM users WHERE lower(username) = lower(?)")
    .get(username);
  if (clash) return { error: "taken", values };
  if (email) {
    const emailClash = await db
      .prepare("SELECT id FROM users WHERE email <> '' AND lower(email) = lower(?)")
      .get(email);
    if (emailClash) return { error: "emailTaken", values };
  }

  const passwordHash = await hashPassword(password);

  let taken = "";
  try {
    await transaction(async tx => {
      // ล็อกระดับ transaction ต่อชื่อผู้ใช้และอีเมล กัน race condition แม้ยังไม่ได้รัน SQL Unique Index
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`user:${username}`);
      if (email) await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`email:${email.toLowerCase()}`);
      const clash = await tx
        .prepare("SELECT id FROM users WHERE lower(username) = lower(?)")
        .get(username);
      if (clash) {
        taken = "taken";
        return;
      }
      // อีเมลคือกุญแจของ forgot/reset และ Google Sign-In → ต้องไม่ซ้ำ (กันเดาบัญชีผิด)
      if (email) {
        const emailClash = await tx
          .prepare("SELECT id FROM users WHERE email <> '' AND lower(email) = lower(?)")
          .get(email);
        if (emailClash) {
          taken = "emailTaken";
          return;
        }
      }
      // คอลัมน์ NOT NULL ที่ไม่มี default: name / initial / created_at (ตรวจจาก schema จริง)
      await tx.prepare(
        `INSERT INTO users (id, username, name, initial, password_hash, email, banned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
      ).run(uid(), username, username, username.charAt(0).toUpperCase(), passwordHash, email, now());
    });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e?.code === "23505" || /duplicate key|unique/i.test(e?.message ?? "")) {
      return { error: "taken", values };
    }
    throw err;
  }
  if (taken) return { error: taken, values };

  const userId = await login(username, password);
  if (userId) revalidatePath("/", "layout");
  // สมัครระหว่างทำอะไรค้างอยู่ (เช่น กรอกโปรเจค) → พากลับไปทำต่อ ไม่บังคับตอบแบบสอบถามก่อน
  redirect(userId ? safeLocalPath(String(formData.get("next") ?? "")) || "/welcome" : "/login");
}

/* ---------------- แบบสอบถามตอนเข้าแอป ---------------- */

export async function saveOnboardingActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/welcome");
  if (me.banned) redirect("/login?banned=1");

  const ageRaw = Number(formData.get("age") ?? 0);
  const age = Number.isFinite(ageRaw) ? Math.min(120, Math.max(0, Math.round(ageRaw))) : 0;

  const audienceRaw = String(formData.get("audience") ?? "other");
  const audience = AUDIENCES.some((a) => a.key === audienceRaw)
    ? audienceRaw
    : "other";

  const pick = (field: string, allowed: string[]) =>
    [...new Set(formData.getAll(field).map(String))].filter((v) => allowed.includes(v));
  const studyLevel = pick("studyLevel", STUDY_LEVELS.map((s) => s.key))[0] ?? "";
  const interests = pick("interests", INTERESTS.map((i) => i.key));
  const workStyle = pick("style", WORK_STYLES);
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

export async function forgotPasswordActionImpl(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (email) {
    // กัน email bomb + ค่าใช้จ่าย Resend แบบ atomic: 1 คำขอ/อีเมล/15 นาที และ 5 คำขอ/IP/ชั่วโมง
    // ล็อก advisory lock ทั้งคีย์อีเมลและ IP ใน transaction เดียวกัน กันการยิงถล่มพร้อมกันหลายคำขอทะลุเพดาน
    const ipKey = attemptHash("forgot-ip", "", await requestIp());
    const emailKey = attemptHash("forgot-email", email, "");
    const allowed = await reserveWindowAttempts([
      { keyHash: emailKey, kind: "forgot-email", policy: FORGOT_EMAIL },
      { keyHash: ipKey, kind: "forgot-ip", policy: FORGOT_IP },
    ]);
    if (allowed) {
      await sweepAttempts();

      const token = randomBytes(32).toString("hex");
      const hash = createHash("sha256").update(token).digest("hex");
      const expires = new Date(Date.now() + 30 * 60_000).toISOString();

      // จองสิทธิ์ออกลิงก์รีเซ็ตระดับแถวแบบ atomic: อัปเดตเฉพาะเมื่อไม่มีลิงก์เดิมที่ยังไม่หมดอายุค้างอยู่
      // เพื่อไม่ invalidate ลิงก์เดิมของผู้ใช้ และรับประกันว่าคำขอขนานจะส่งอีเมลซ้ำไม่ได้เด็ดขาด
      const claimed = await db
        .prepare(
          `UPDATE users
              SET reset_token_hash = ?, reset_expires_at = ?
            WHERE id = (
              SELECT u.id FROM users u
              WHERE u.email <> '' AND lower(u.email) = lower(?)
              ORDER BY u.created_at ASC
              LIMIT 1
            )
              AND (reset_expires_at IS NULL OR reset_expires_at <= now())
            RETURNING id, username, email`,
        )
        .get<{ id: string; username: string; email: string }>(hash, expires, email);

      if (claimed) {
        if (resendConfigured()) {
          // ใช้ origin คงที่ (SITE_URL) — ห้ามสร้างลิงก์จาก Host / X-Forwarded-Host เด็ดขาด
          // เพราะ token 256-bit จะถูกส่งไปใน URL ที่ชี้ไปโดเมนที่ผู้เรียกปลอมได้
          const link = `${SITE_URL}/reset?token=${token}`;
          const sent = await sendEmail({
            to: claimed.email, // ส่งไปที่อีเมลในบัญชีเท่านั้น ไม่ใช่ข้อความที่ผู้ขอพิมพ์มา
            subject: "รีเซ็ตรหัสผ่าน Lan Project",
            text: `สวัสดีครับ\n\nได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี Lan Project ของคุณ\nเปิดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่ (หมดอายุใน 30 นาที):\n${link}\n\nหากคุณไม่ได้ร้องขอ โปรดละเว้นอีเมลนี้ได้เลย รหัสผ่านของคุณจะไม่ถูกเปลี่ยน\n\n— Lan Project`,
          });
          // ส่งไม่สำเร็จ → ล้างเฉพาะ token ของรอบนี้เพื่อให้ขอลิงก์ใหม่ได้หลังพ้น cooldown
          if (!sent) {
            await db
              .prepare(
                "UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ? AND reset_token_hash = ?",
              )
              .run(claimed.id, hash);
          }
        } else {
          // ยังไม่มีผู้ให้บริการอีเมล: บันทึกฝั่งเซิร์ฟเวอร์เท่านั้น (ไม่บันทึก token เด็ดขาด)
          console.warn(`password reset requested: user=${claimed.username}`);
        }
      }
    }
  }
  // ตอบแบบเดียวกันเสมอ ไม่เปิดเผยว่าอีเมลมีบัญชีอยู่หรือไม่
  redirect("/forgot?sent=1");
}

export async function resetPasswordActionImpl(formData: FormData) {
  const token = String(formData.get("token") ?? "").trim();
  // จำกัดต่อ IP แบบ atomic (RL-04): 10 ความพยายาม/15 นาที กันการยิงขนานทะลุเพดาน
  // แนบ token เดิมกลับไปด้วยเมื่อติด limit เพื่อให้ฟอร์มยังแสดงและกรอกต่อได้ (ไม่ขึ้นว่าลิงก์ผิดปนกัน)
  const ipKey = attemptHash("reset", "", await requestIp());
  if (!(await reserveWindowAttempts([{ keyHash: ipKey, kind: "reset", policy: RESET_IP }]))) {
    redirect(token ? `/reset?token=${encodeURIComponent(token)}&error=slow` : "/reset?error=slow");
  }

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
      .prepare("UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, social_line = ? WHERE id = ?")
      .run(await hashPassword(password), PROVEN, user.id); // เปิดลิงก์จากอีเมลได้ = พิสูจน์อีเมลแล้ว (ดู claimByProvenEmail)
    await tx.prepare("DELETE FROM sila_private.sessions WHERE user_id = ?").run(user.id);
    done = true;
  });
  if (!done) redirect("/reset?error=invalid");
  await clearSession();
  revalidatePath("/", "layout");
  redirect("/login?changed=1");
}

export async function logoutActionImpl() {
  await clearSession();
  revalidatePath("/", "layout");
  redirect("/");
}
