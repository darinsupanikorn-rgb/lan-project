import "./server-only";
import { db } from "./db";

export type CleanupSummary = {
  sessions: number;
  loginAttempts: number;
  gameSessions: number;
  pingDedupes: number;
};

/**
 * เก็บกวาดข้อมูลชั่วคราวที่หมดอายุออกจากฐานข้อมูลอัตโนมัติ:
 * - sila_private.sessions ที่หมดอายุแล้ว (expires_at <= now())
 * - login_attempts ที่เก่ากว่า 2 วัน (พ้นทุกหน้าต่าง rate-limit และโควต้ารายวัน 24 ชม.)
 * - game_sessions ที่หมดอายุเกิน 1 วัน
 * - project_ping_dedupes ที่เก่ากว่า 7 วัน
 */
export async function cleanupExpiredRecords(): Promise<CleanupSummary> {
  const summary: CleanupSummary = {
    sessions: 0,
    loginAttempts: 0,
    gameSessions: 0,
    pingDedupes: 0,
  };

  try {
    const r = await db
      .prepare("DELETE FROM sila_private.sessions WHERE expires_at <= now()")
      .run();
    summary.sessions = r.changes;
  } catch (err) {
    console.warn("cleanup sila_private.sessions skipped:", (err as Error)?.message ?? err);
  }

  try {
    const r = await db
      .prepare("DELETE FROM login_attempts WHERE ts < now() - interval '2 days'")
      .run();
    summary.loginAttempts = r.changes;
  } catch (err) {
    console.warn("cleanup login_attempts skipped:", (err as Error)?.message ?? err);
  }

  try {
    const r = await db
      .prepare("DELETE FROM game_sessions WHERE expires_at < now() - interval '1 day'")
      .run();
    summary.gameSessions = r.changes;
  } catch (err) {
    console.warn("cleanup game_sessions skipped:", (err as Error)?.message ?? err);
  }

  try {
    const r = await db
      .prepare("DELETE FROM project_ping_dedupes WHERE day < current_date - 7")
      .run();
    summary.pingDedupes = r.changes;
  } catch (err) {
    console.warn("cleanup project_ping_dedupes skipped:", (err as Error)?.message ?? err);
  }

  return summary;
}
