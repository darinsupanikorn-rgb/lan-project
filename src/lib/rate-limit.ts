import { createHash } from "node:crypto";

/*
 * นโยบาย rate limit ของ auth flows (RL-01..RL-04)
 *
 * ตัวนับเก็บในตาราง login_attempts ที่มีอยู่แล้ว (key_hash, kind, ts) ผ่าน rate-limit-store.ts
 * ไฟล์นี้เก็บเฉพาะนโยบาย + สูตรคำนวณ (pure) เพื่อให้ทดสอบได้โดยไม่ต้องมีฐานข้อมูล
 *
 * หลักการ:
 * - login: 5 ครั้งแรกผ่านได้ ครั้งที่ล้มเหลวถัดไปมี cooldown แบบ exponential (60s → 120s → … → 15 นาที)
 *   คีย์ = sha256("ip|username") จึงแยกต่อคู่ IP+ชื่อผู้ใช้
 * - register / forgot / reset: sliding window ตามจำนวนครั้งในหน้าต่างเวลา
 */

export type BackoffPolicy = { threshold: number; baseSec: number; capSec: number };
export type WindowPolicy = { max: number; windowSec: number };

/** login ต่อ (IP + username): ล้มเหลวครบ 5 ครั้ง → 60s แล้วทวีคูณจนถึงเพดาน 15 นาที */
export const LOGIN_POLICY: BackoffPolicy = { threshold: 5, baseSec: 60, capSec: 15 * 60 };
/** นับเฉพาะความล้มเหลวที่ต่อเนื่อง (แถวถูกลบเมื่อล็อกอินสำเร็จ + sweep ทิ้งเมื่อเกิน 1 วัน) */
export const LOGIN_COUNT_WINDOW_SEC = 24 * 60 * 60;
/** login ต่อ IP: 20 ครั้ง/นาที กัน password spraying ข้ามชื่อผู้ใช้ + กัน scrypt เป็นภาระ CPU */
export const LOGIN_IP: WindowPolicy = { max: 20, windowSec: 60 };
/** login ต่อชื่อผู้ใช้ (ไม่ผูก IP): 25 ครั้งที่ล้มเหลว/15 นาที กันบอตสลับ IP หรือกรณี proxy ส่ง IP ไม่ตรง */
export const LOGIN_USER: WindowPolicy = { max: 25, windowSec: 15 * 60 };

/** register: 5 บัญชี/ชั่วโมง ต่อ IP */
export const REGISTER_IP: WindowPolicy = { max: 5, windowSec: 60 * 60 };
/** register: 5 ครั้ง/ชั่วโมง ต่อ username และต่อ email */
export const REGISTER_IDENTITY: WindowPolicy = { max: 5, windowSec: 60 * 60 };

/** forgot-password: 1 คำขอ/อีเมล/15 นาที */
export const FORGOT_EMAIL: WindowPolicy = { max: 1, windowSec: 15 * 60 };
/** forgot-password: 5 คำขอ/IP/ชั่วโมง */
export const FORGOT_IP: WindowPolicy = { max: 5, windowSec: 60 * 60 };

/** reset-password: 10 ความพยายาม/IP/15 นาที (token เป็น 256-bit อยู่แล้ว — กันเพิ่มอีกชั้น) */
export const RESET_IP: WindowPolicy = { max: 10, windowSec: 15 * 60 };

/** ยืนยันรหัสผ่านปัจจุบัน (เปลี่ยนรหัส/ลบโปรเจค/ลบบัญชี): 10 ครั้ง/15 นาที ต่อบัญชี กันเดารหัสจาก session ที่หลุด */
export const PROVE_PASSWORD: WindowPolicy = { max: 10, windowSec: 15 * 60 };

/* ── นโยบายของ action ที่เขียนข้อมูล (ไม่ใช่ auth) ───────────────── */

/** AI ask: 30 ครั้ง/ชั่วโมง ต่อ IP (ทั้งสมาชิกและผู้เยี่ยมชม) */
export const AI_ASK_IP: WindowPolicy = { max: 30, windowSec: 60 * 60 };
/** คอมเมนต์: 20 ครั้ง/ชั่วโมง ต่อ IP */
export const COMMENT_IP: WindowPolicy = { max: 20, windowSec: 60 * 60 };
/** แชท: 60 ข้อความ/ชั่วโมง ต่อ IP */
export const MESSAGE_IP: WindowPolicy = { max: 60, windowSec: 60 * 60 };
/** ให้ดาวโปรไฟล์: 30 ครั้ง/ชั่วโมง ต่อ IP */
export const PROFILE_RATE_IP: WindowPolicy = { max: 30, windowSec: 60 * 60 };
/** รายงานเนื้อหา/ผู้ใช้: 5 ครั้ง/ชั่วโมง ต่อ IP */
export const REPORT_IP: WindowPolicy = { max: 5, windowSec: 60 * 60 };
/** ความคิดเห็น (feedback): 10 ครั้ง/ชั่วโมง ต่อ IP */
export const FEEDBACK_IP: WindowPolicy = { max: 10, windowSec: 60 * 60 };
/** ถูกใจ (โปรเจค/คอมเมนต์): 120 ครั้ง/ชั่วโมง ต่อ IP */
export const LIKE_IP: WindowPolicy = { max: 120, windowSec: 60 * 60 };
/** นับยอดเข้าชม/เข้าเล่นโปรเจค: 300 ครั้ง/ชั่วโมง ต่อ IP ต่อประเภทสำหรับผู้ชมใหม่ (refresh ซ้ำไม่หัก เพื่อรับเครือข่ายโรงเรียน/CGNAT) */
export const PING_IP: WindowPolicy = { max: 300, windowSec: 60 * 60 };
/** เขียนข้อมูลในมินิเกม (โพสต์/ตลาด/ตารางเรียน/จองห้อง): 120 ครั้ง/ชั่วโมง ต่อ IP */
export const PLAY_WRITE_IP: WindowPolicy = { max: 120, windowSec: 60 * 60 };
/** สร้าง/เข้าห้อง Math Battle: 40 ครั้ง/ชั่วโมง ต่อผู้ใช้+IP */
export const ROOM_IP: WindowPolicy = { max: 40, windowSec: 60 * 60 };
/** เปิดเกมประจำสัปดาห์: เก็บหลักฐานพอใช้ ไม่ให้ยิงซ้ำถมตาราง */
export const GAME_OPEN: WindowPolicy = { max: 20, windowSec: 60 * 60 };
/** บันทึกผลมินิเกมประจำสัปดาห์: 6 ความพยายาม/ชั่วโมง ต่อผู้ใช้+IP และจำกัดบันทึกสำเร็จ 3 ครั้ง/วัน */
export const GAME_SUBMIT_IP: WindowPolicy = { max: 6, windowSec: 60 * 60 };
export const GAME_DAILY_SAVE_MAX = 3;
/** อัปโหลดรูป/วิดีโอ (รวมทั้งตั๋ว signed URL และไฟล์แนบตรงในโปรไฟล์/โปรเจค): 20 ไฟล์/ชั่วโมง และ 60 ไฟล์/วัน ต่อผู้ใช้, 120 ไฟล์/ชั่วโมง ต่อ IP (รองรับผู้ใช้หลายคนใน Wi-Fi โรงเรียนเดียวกัน) */
export const UPLOAD_USER: WindowPolicy = { max: 20, windowSec: 60 * 60 };
export const UPLOAD_USER_DAILY: WindowPolicy = { max: 60, windowSec: 24 * 60 * 60 };
export const UPLOAD_IP: WindowPolicy = { max: 120, windowSec: 60 * 60 };
/** สร้างโปรเจคใหม่: 10 โปรเจค/ชั่วโมง ต่อผู้ใช้ และเพดานสะสมไม่เกิน 50 โปรเจคต่อบัญชี */
export const PROJECT_CREATE_USER: WindowPolicy = { max: 10, windowSec: 60 * 60 };
export const MAX_PROJECTS_PER_USER = 50;

/** คีย์ของตัวนับ: sha256(kind|id|ip) แบบ normalize ชื่อผู้ใช้/อีเมลเป็นตัวพิมพ์เล็ก */
export function attemptHash(kind: string, id: string, ip: string): string {
  return createHash("sha256").update(`${kind}|${id.toLowerCase()}|${ip}`).digest("hex");
}

/**
 * วินาทีที่ยังต้องรอ (0 = ไปต่อได้)
 * @param failures จำนวนครั้งที่ล้มเหลวต่อเนื่อง
 * @param ageSec   อายุของครั้งล่าสุดเป็นวินาที (คำนวณจากนาฬิกา DB)
 */
export function cooldownRemaining(
  failures: number,
  ageSec: number | null,
  policy: BackoffPolicy,
): number {
  if (ageSec === null || failures < policy.threshold) return 0;
  const lockSec = Math.min(policy.capSec, policy.baseSec * 2 ** (failures - policy.threshold));
  return Math.max(0, lockSec - Math.max(0, Math.floor(ageSec)));
}

/** ข้อความ cooldown สั้น ๆ ให้ผู้ใช้เห็น (ภาษาไทย) */
export function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  if (s < 60) return `${s} วินาที`;
  if (s < 3600) return `${Math.ceil(s / 60)} นาที`;
  return `${Math.ceil(s / 3600)} ชั่วโมง`;
}

/**
 * วินาทีที่ต้องรอจนหน้าต่างเลื่อนพ้นแถวที่เก่าที่สุด (0 = ยังไม่เกิน)
 * @param n            จำนวนครั้งในหน้าต่าง
 * @param oldestAgeSec อายุของครั้งที่เก่าที่สุด (วินาที ตามนาฬิกา DB)
 */
export function windowRemaining(
  n: number,
  oldestAgeSec: number | null,
  policy: WindowPolicy,
): number {
  if (oldestAgeSec === null || n < policy.max) return 0;
  return Math.max(1, Math.ceil(policy.windowSec - Math.max(0, oldestAgeSec)));
}
