import { db, transaction } from "./db";
import {
  LOGIN_COUNT_WINDOW_SEC,
  LOGIN_IP,
  LOGIN_POLICY,
  attemptHash,
  cooldownRemaining,
  windowRemaining,
} from "./rate-limit";
import type { WindowPolicy } from "./rate-limit";

/*
 * ตัวนับ rate limit บนตาราง login_attempts ที่มีอยู่แล้วใน schema.sql:
 *   login_attempts(id bigserial, key_hash text, kind text, ts timestamptz)
 *   index (key_hash, kind, ts)
 * ไม่เพิ่ม infra ใหม่และไม่ต้องมี migration
 */

export type AttemptCount = { n: number; ageSec: number | null; oldestAgeSec: number | null };

const COUNT_SQL = `SELECT COUNT(*) AS n,
  COALESCE(EXTRACT(EPOCH FROM (now() - MAX(ts)))::float8, 0) AS age,
  COALESCE(EXTRACT(EPOCH FROM (now() - MIN(ts)))::float8, 0) AS oldest
  FROM login_attempts
 WHERE key_hash = ? AND kind = ? AND ts > now() - make_interval(secs => ?)`;

type Sql = typeof db;

async function countOn(sql: Sql, keyHash: string, kind: string, windowSec: number): Promise<AttemptCount> {
  const row = await sql
    .prepare(COUNT_SQL)
    .get<{ n: number; age: number; oldest: number }>(keyHash, kind, windowSec);
  return { n: row?.n ?? 0, ageSec: row ? row.age : null, oldestAgeSec: row ? row.oldest : null };
}

/** นับแถวในหน้าต่างเวลาที่ผ่านมา + อายุของแถวล่าสุด/เก่าสุด (วินาที ตามนาฬิกา DB) */
export function countAttempts(keyHash: string, kind: string, windowSec: number): Promise<AttemptCount> {
  return countOn(db, keyHash, kind, windowSec);
}

export async function isOverLimit(
  keyHash: string,
  kind: string,
  policy: WindowPolicy,
): Promise<boolean> {
  const { n } = await countAttempts(keyHash, kind, policy.windowSec);
  return n >= policy.max;
}

export async function recordAttempt(keyHash: string, kind: string): Promise<void> {
  await db.prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, ?)").run(keyHash, kind);
}

export type WindowCheck = {
  keyHash: string;
  kind: string;
  policy: WindowPolicy;
};

/**
 * จองโควต้าแบบ atomic สำหรับ rate limit แบบหน้าต่างเวลา (รองรับหลายคีย์พร้อมกัน เช่น IP + username + email):
 * - ล็อก pg_advisory_xact_lock ทุกคีย์ตามลำดับตัวอักษร (กัน deadlock 100%)
 * - ตรวจทุกคีย์ใน transaction เดียวกัน หากคีย์ใดเต็มแล้วจะคืน false ทันทีโดยไม่บันทึกแถวเพิ่ม
 * - หากผ่านทุกคีย์จึง INSERT บันทึกทุกคีย์พร้อมกัน ป้องกันการยิงคำขอพร้อมกันหลายครั้ง (concurrent burst) ทะลุเพดาน
 */
export async function reserveWindowAttempts(checks: WindowCheck[]): Promise<boolean> {
  if (checks.length === 0) return true;
  const lockKeys = Array.from(new Set(checks.map((c) => c.keyHash))).sort();
  return transaction(async (tx) => {
    for (const lockKey of lockKeys) {
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))").get(lockKey);
    }
    for (const { keyHash, kind, policy } of checks) {
      const { n } = await countOn(tx, keyHash, kind, policy.windowSec);
      if (n >= policy.max) return false;
    }
    for (const { keyHash, kind } of checks) {
      await tx
        .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, ?)")
        .run(keyHash, kind);
    }
    return true;
  });
}

/**
 * ตัวกันสแปมแบบ atomic ต่อ 1 คีย์:
 * คืน true = ผ่านและบันทึกครั้งนี้แล้ว, false = เกินเพดานในหน้าต่างเวลา
 */
export async function allowAttempt(
  kind: string,
  id: string,
  ip: string,
  policy: WindowPolicy,
): Promise<boolean> {
  const key = attemptHash(kind, id, ip);
  return reserveWindowAttempts([{ keyHash: key, kind, policy }]);
}

export async function clearAttempts(keyHash: string, kind: string): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE key_hash = ? AND kind = ?").run(keyHash, kind);
}

/** ลบแถวที่เก่ากว่า 1 วัน กันตารางโตไม่มีที่สิ้นสุด (ทำเป็นครั้งคราวตอนบันทึกความล้มเหลว) */
export async function sweepAttempts(): Promise<void> {
  await db.prepare("DELETE FROM login_attempts WHERE ts < now() - interval '1 day'").run();
}

export type LoginReservation = { wait: number; accountRowId: number | null; ipRowId: number | null };

/**
 * จองสิทธิ์ลองล็อกอินแบบ atomic: check + insert ใน transaction เดียวโดยถือ advisory lock ต่อ IP
 * → request พร้อมกันจาก IP เดียวกันถูก serialize ทำให้จำนวนครั้งที่ได้ลองจริงไม่เกินเพดาน
 * (advisory lock เป็นของ Postgres อยู่แล้ว ใช้กับ connection pool/pooler ได้ ไม่เพิ่ม dependency)
 *
 * แถวที่จองจะถูกนับเป็น "ความล้มเหลว" จนกว่าจะปลดด้วย releaseLogin() เมื่อล็อกอินสำเร็จ
 * ถ้า process ตายกลางทางแถวจะค้างอยู่ = fail closed (ล็อกเพิ่ม ไม่ใช่ปลดล็อก)
 */
export async function reserveLogin(accountKey: string, ipKey: string): Promise<LoginReservation> {
  return transaction(async tx => {
    await tx.prepare("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))").get(ipKey);

    const account = await countOn(tx, accountKey, "login", LOGIN_COUNT_WINDOW_SEC);
    const accountWait = cooldownRemaining(account.n, account.ageSec, LOGIN_POLICY);
    if (accountWait > 0) return { wait: accountWait, accountRowId: null, ipRowId: null };

    const ip = await countOn(tx, ipKey, "login-ip", LOGIN_IP.windowSec);
    const ipWait = windowRemaining(ip.n, ip.oldestAgeSec, LOGIN_IP);
    if (ipWait > 0) return { wait: ipWait, accountRowId: null, ipRowId: null };

    const accountRow = await tx
      .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'login') RETURNING id")
      .get<{ id: number }>(accountKey);
    const ipRow = await tx
      .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'login-ip') RETURNING id")
      .get<{ id: number }>(ipKey);
    return { wait: 0, accountRowId: accountRow?.id ?? null, ipRowId: ipRow?.id ?? null };
  });
}

/** ปลดการจองเมื่อล็อกอินสำเร็จ: ล้างความล้มเหลวเดิมของคู่ (IP+username) และคืนสิทธิ์ IP ของครั้งนี้ */
export async function releaseLogin(
  accountKey: string,
  accountRowId: number | null,
  ipRowId: number | null,
): Promise<void> {
  if (accountRowId !== null) {
    await db
      .prepare("DELETE FROM login_attempts WHERE kind = 'login' AND key_hash = ? AND id <= ?")
      .run(accountKey, accountRowId);
  }
  if (ipRowId !== null) {
    await db.prepare("DELETE FROM login_attempts WHERE id = ?").run(ipRowId);
  }
}
