import { db, transaction } from "./db";
import {
  LOGIN_COUNT_WINDOW_SEC,
  LOGIN_IP,
  LOGIN_POLICY,
  LOGIN_USER,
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
 * - dedupe คีย์ซ้ำในชุดเดียว แล้วล็อก pg_advisory_xact_lock ทุกคีย์ตามลำดับคงที่ (กัน deadlock)
 * - lock_timeout = 750ms: ถ้าคิวล็อกยาว/เกิด lock contention ให้คืน false (ระบบตอบ slow) แทนที่จะถือ
 *   pool connection (pool max = 5) ค้างรอล็อกจนผู้ใช้ปกติเจอ 500 ทั้ง instance
 * - รวม lock / count / insert เป็นคำสั่งละครั้งเดียว (ลด round-trip ขณะยึดล็อกจาก ~11 เหลือ ~5)
 * - คืน true = ทุกคีย์ยังไม่เต็มและบันทึกครบ · false = คีย์ใดเต็มหรือติดล็อกช้า (ไม่บันทึกแถวเพิ่มแบบ all-or-nothing)
 */
export async function reserveWindowAttempts(checks: WindowCheck[]): Promise<boolean> {
  const unique = new Map<string, WindowCheck>();
  for (const c of checks) {
    const k = `${c.kind}\u0000${c.keyHash}`;
    if (!unique.has(k)) unique.set(k, c);
  }
  const list = [...unique.values()];
  if (list.length === 0) return true;

  const lockKeys = Array.from(new Set(list.map((c) => c.keyHash))).sort();
  const khArr = list.map((c) => c.keyHash);
  const kindArr = list.map((c) => c.kind);
  const winArr = list.map((c) => c.policy.windowSec);

  try {
    return await transaction(async (tx) => {
      await tx.exec("SET LOCAL lock_timeout = '750ms'");
      // ล็อกทุกคีย์ในคำสั่งเดียวตามลำดับ WITH ORDINALITY (เรียง lockKeys มาแล้ว)
      await tx
        .prepare(
          "SELECT pg_advisory_xact_lock(hashtextextended(u.k, 0)) FROM unnest(?::text[]) WITH ORDINALITY AS u(k, ord) ORDER BY u.ord",
        )
        .all(lockKeys);

      // นับทุกคีย์พร้อม windowSec เฉพาะของแต่ละคีย์ในคำสั่งเดียว
      const rows = await tx
        .prepare(
          `SELECT v.key_hash, v.kind, COUNT(l.id)::int AS n
             FROM unnest(?::text[], ?::text[], ?::float8[]) AS v(key_hash, kind, window_sec)
             LEFT JOIN login_attempts l
               ON l.key_hash = v.key_hash AND l.kind = v.kind
              AND l.ts > now() - make_interval(secs => v.window_sec)
            GROUP BY v.key_hash, v.kind`,
        )
        .all<{ key_hash: string; kind: string; n: number }>(khArr, kindArr, winArr);
      const counts = new Map(rows.map((r) => [`${r.kind}\u0000${r.key_hash}`, Number(r.n)]));
      for (const c of list) {
        if ((counts.get(`${c.kind}\u0000${c.keyHash}`) ?? 0) >= c.policy.max) return false;
      }

      // บันทึกทุกคีย์ในคำสั่งเดียว
      await tx
        .prepare("INSERT INTO login_attempts (key_hash, kind) SELECT u.k, u.kd FROM unnest(?::text[], ?::text[]) AS u(k, kd)")
        .run(khArr, kindArr);
      return true;
    });
  } catch (e) {
    const code = (e as { code?: string } | null)?.code ?? "";
    const msg = (e as Error | null)?.message ?? "";
    // lock_timeout (55P03), statement_timeout (57014) หรือ pool connect timeout → ปฏิเสธแบบ rate limit แทน 500
    if (code === "55P03" || code === "57014" || /timeout exceeded when trying to connect/i.test(msg)) {
      console.warn("reserveWindowAttempts: lock/pool contention — refusing attempt without queueing (slow)");
      return false;
    }
    throw e;
  }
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

export type LoginReservation = {
  wait: number;
  accountRowId: number | null;
  ipRowId: number | null;
  userRowId: number | null;
};

/**
 * จองสิทธิ์ลองล็อกอินแบบ atomic: check + insert ใน transaction เดียวโดยถือ advisory lock
 * ต่อทั้ง IP และชื่อผู้ใช้ (เรียงลำดับคีย์คงที่เพื่อป้องกัน deadlock 100%)
 * → request พร้อมกันทั้งจาก IP เดียวกันและจากหลาย IP ที่ยิงใส่บัญชีเดียวกันถูก serialize
 *
 * แถวที่จองจะถูกนับเป็น "ความล้มเหลว" จนกว่าจะปลดด้วย releaseLogin() เมื่อล็อกอินสำเร็จ
 * ถ้า process ตายกลางทางแถวจะค้างอยู่ = fail closed (ล็อกเพิ่ม ไม่ใช่ปลดล็อก)
 */
export async function reserveLogin(
  accountKey: string,
  ipKey: string,
  userKey?: string,
): Promise<LoginReservation> {
  return transaction(async tx => {
    const lockKeys = userKey && userKey !== ipKey ? [ipKey, userKey].sort() : [ipKey];
    for (const lockKey of lockKeys) {
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))").get(lockKey);
    }

    const account = await countOn(tx, accountKey, "login", LOGIN_COUNT_WINDOW_SEC);
    const accountWait = cooldownRemaining(account.n, account.ageSec, LOGIN_POLICY);
    if (accountWait > 0) {
      return { wait: accountWait, accountRowId: null, ipRowId: null, userRowId: null };
    }

    const ip = await countOn(tx, ipKey, "login-ip", LOGIN_IP.windowSec);
    const ipWait = windowRemaining(ip.n, ip.oldestAgeSec, LOGIN_IP);
    if (ipWait > 0) {
      return { wait: ipWait, accountRowId: null, ipRowId: null, userRowId: null };
    }

    if (userKey) {
      const user = await countOn(tx, userKey, "login-user", LOGIN_USER.windowSec);
      const userWait = windowRemaining(user.n, user.oldestAgeSec, LOGIN_USER);
      if (userWait > 0) {
        return { wait: userWait, accountRowId: null, ipRowId: null, userRowId: null };
      }
    }

    const accountRow = await tx
      .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'login') RETURNING id")
      .get<{ id: number }>(accountKey);
    const ipRow = await tx
      .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'login-ip') RETURNING id")
      .get<{ id: number }>(ipKey);
    const userRow = userKey
      ? await tx
          .prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'login-user') RETURNING id")
          .get<{ id: number }>(userKey)
      : null;
    return {
      wait: 0,
      accountRowId: accountRow?.id ?? null,
      ipRowId: ipRow?.id ?? null,
      userRowId: userRow?.id ?? null,
    };
  });
}

/** ปลดการจองเมื่อล็อกอินสำเร็จ: ล้างความล้มเหลวเดิมของคู่ (IP+username) และคืนสิทธิ์ของครั้งนี้ */
export async function releaseLogin(
  accountKey: string,
  accountRowId: number | null,
  ipRowId: number | null,
  userRowId: number | null = null,
  userKey?: string,
): Promise<void> {
  if (accountRowId !== null) {
    await db
      .prepare("DELETE FROM login_attempts WHERE kind = 'login' AND key_hash = ? AND id <= ?")
      .run(accountKey, accountRowId);
  }
  if (ipRowId !== null) {
    await db.prepare("DELETE FROM login_attempts WHERE id = ?").run(ipRowId);
  }
  if (userRowId !== null) {
    // ล็อกอินสำเร็จ → ล้างความล้มเหลว login-user เก่าก่อนหน้า (id <= userRowId) ไม่ลบ reservation ของ concurrent request ที่มาทีหลัง
    if (userKey) {
      await db
        .prepare("DELETE FROM login_attempts WHERE kind = 'login-user' AND key_hash = ? AND id <= ?")
        .run(userKey, userRowId);
    } else {
      await db.prepare("DELETE FROM login_attempts WHERE id = ?").run(userRowId);
    }
  }
}
