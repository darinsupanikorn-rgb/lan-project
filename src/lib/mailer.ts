import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { SITE_URL } from "./site";

/** โทเคนยืนยันอีเมลมีอายุ 24 ชั่วโมง และใช้ได้ครั้งเดียว (เก็บเฉพาะ SHA-256 hash ใน DB) */
export const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60_000;

export function createEmailVerifyToken(): {
  token: string;
  hash: string;
  expiresAt: string;
} {
  const token = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString();
  return { token, hash, expiresAt };
}

/**
 * คำนวณ origin สำหรับสร้างลิงก์ในอีเมลอย่างปลอดภัย:
 * - รองรับ localhost / 127.0.0.1 ตอนพัฒนาและทดสอบ QA
 * - ใน production ใช้ NEXT_PUBLIC_SITE_URL เป็นหลัก หรือ host ที่ผ่านการตรวจรูปแบบเท่านั้น (กัน Host Header Injection)
 */
export async function getRequestOrigin(): Promise<string> {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(configured)) {
    return configured;
  }
  try {
    const h = await headers();
    const rawHost = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost)) {
      return `http://${rawHost}`;
    }
    if (/^[a-z0-9.-]+(?::\d+)?$/i.test(rawHost)) {
      const rawProto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
      const proto = rawProto === "http" ? "http" : "https";
      return `${proto}://${rawHost}`;
    }
  } catch {
    // fallback เป็น SITE_URL ด้านล่าง
  }
  return SITE_URL;
}

/**
 * ส่งอีเมลผ่าน Resend API เดิมของโปรเจค (ไม่เพิ่ม dependency ใหม่ และไม่บันทึก token ลง log เด็ดขาด)
 */
export async function sendAppEmail(opts: {
  to: string;
  subject: string;
  text: string;
  tag?: string;
}): Promise<boolean> {
  const resendKey = (process.env.RESEND_API_KEY ?? "").trim();
  const label = opts.tag ?? "app";
  if (!resendKey) {
    console.warn(`${label} email skipped: RESEND_API_KEY is not configured`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.RESET_FROM_EMAIL ?? "onboarding@resend.dev",
        to: [opts.to],
        subject: opts.subject,
        text: opts.text,
      }),
    });
    if (!res.ok) {
      console.warn(`${label} email failed: status ${res.status}`);
      return false;
    }
    return true;
  } catch {
    console.warn(`${label} email failed: network error`);
    return false;
  }
}

/** ส่งลิงก์ยืนยันอีเมล (สำหรับสมัครสมาชิกใหม่ หรือยืนยันการเปลี่ยนอีเมลในหน้าตั้งค่า) */
export async function sendVerificationEmail(
  to: string,
  token: string,
  kind: "signup" | "change" = "signup",
): Promise<boolean> {
  const origin = await getRequestOrigin();
  const link = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
  const actionLine =
    kind === "change"
      ? "ได้รับคำขอเปลี่ยนอีเมลสำหรับบัญชี Lan Project ของคุณ"
      : "ขอบคุณที่สมัครใช้งาน Lan Project";

  return sendAppEmail({
    to,
    tag: "email-verification",
    subject: "ยืนยันอีเมลของคุณ — Lan Project",
    text: `สวัสดีครับ\n\n${actionLine}\nกรุณาคลิกลิงก์นี้เพื่อยืนยันอีเมลของคุณ (หมดอายุใน 24 ชั่วโมง และใช้ได้ครั้งเดียว):\n${link}\n\nหากคุณไม่ได้เป็นผู้ดำเนินการ โปรดละเว้นอีเมลฉบับนี้ได้เลย ระบบจะไม่เปลี่ยนแปลงข้อมูลบัญชีของคุณ\n\n— Lan Project`,
  });
}
