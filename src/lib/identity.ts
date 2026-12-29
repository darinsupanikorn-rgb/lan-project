import { randomBytes } from "node:crypto";
import { adminEmails, adminUsernames } from "./admin";
import type { db } from "./db";
import { hashPassword } from "./session";

/*
 * กันการสวมรอยผ่านชื่อผู้ใช้/อีเมลที่ยังไม่ได้พิสูจน์ความเป็นเจ้าของ
 *
 * สิทธิ์แอดมินตัดสินจาก ADMIN_USERNAMES / ADMIN_EMAILS และปุ่มติดต่อแอดมินหาบัญชีจาก CONTACT_ADMIN_EMAIL
 * แต่การสมัครด้วยรหัสผ่านและหน้าตั้งค่ารับอีเมลที่พิมพ์เองโดยไม่ยืนยัน → ใครพิมพ์ค่าเหล่านี้ก่อนก็ได้สิทธิ์ไป
 * จึงห้ามตั้งเอง (อีเมลเหล่านี้ใช้ผ่าน Google/GitHub ที่ยืนยันอีเมลแล้วได้)
 */

export function isReservedUsername(username: string): boolean {
  return adminUsernames().includes(username.trim().toLowerCase());
}

export function isReservedEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  if (!e) return false;
  const contact = (process.env.CONTACT_ADMIN_EMAIL ?? "").trim().toLowerCase();
  return e === contact || adminEmails().includes(e);
}

/** ใช้ 2 ไม่ใช่ 1 เพราะ 1 คือค่าที่ผู้ใช้เคยกดเปิดเองสมัยมีปุ่ม LINE */
export const PROVEN = 2;

/**
 * เจ้าของอีเมลตัวจริง (ผู้ให้บริการยืนยันแล้ว) เข้าบัญชีที่มีอีเมลนี้เป็นครั้งแรก:
 * บัญชีอาจถูกคนอื่นสมัครดักไว้ จึงล้างรหัสผ่าน ลิงก์รีเซ็ต และ session เดิมทั้งหมด (ตั้งรหัสใหม่ได้ที่ "ลืมรหัสผ่าน")
 *
 * ใช้คอลัมน์ social_line (เลิกใช้กับ LINE แล้ว) เป็นเครื่องหมาย "พิสูจน์อีเมลแล้ว" เพื่อไม่ต้องแก้สคีมา
 * ต้องล้างเป็น 0 ทุกครั้งที่เจ้าของบัญชีเปลี่ยนอีเมลเอง
 */
export async function claimByProvenEmail(tx: typeof db, userId: string): Promise<void> {
  const row = await tx
    .prepare("SELECT coalesce(social_line, 0) AS proven FROM users WHERE id = ? FOR UPDATE")
    .get<{ proven: number }>(userId);
  if (!row || row.proven === PROVEN) return;
  // ไม่ยกเว้นบัญชีที่ social_google = 1 เพราะเดิมผู้ใช้กดเปิดเองได้ จึงใช้เป็นหลักฐานไม่ได้
  await tx
    .prepare(
      "UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, social_line = ? WHERE id = ?",
    )
    .run(await hashPassword(randomBytes(32).toString("hex")), PROVEN, userId);
  await tx.prepare("DELETE FROM sila_private.sessions WHERE user_id = ?").run(userId);
}
