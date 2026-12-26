import { db } from "./db";
import { defaultFromEmail, resendConfigured, sendEmail } from "./email";
import {
  runDigest,
  type DigestDeps,
  type DigestEvent,
  type DigestResult,
  type DigestUser,
} from "./digest";
import { SITE_URL } from "./site";

const DAY_MS = 24 * 60 * 60 * 1000;
/** ถ้ายังไม่เคยส่ง/ส่งไปนานมาก ให้ย้อนดูอย่างมาก 7 วัน กันอีเมลยาวเป็นหางว่าว */
const MAX_CATCHUP_DAYS = 7;

export type DigestRunResult = DigestResult | { skipped: string };

function digestFromEmail(): string {
  return (process.env.DIGEST_FROM_EMAIL ?? "").trim() || defaultFromEmail();
}

/**
 * สรุปการแจ้งเตือนรายวันจาก likes/comments/follows
 * - ผู้ใช้ที่ไม่มีอีเมลหรือปิดรับอีเมลถูกกรองออกตั้งแต่ query
 * - ส่งแล้วบันทึก digest_sent_at = เวลาเริ่มรอบ runAt (cursor กันส่งซ้ำ/กันอีเวนต์ชน ms หลุด)
 * - ทุกครั้งที่สแกนผู้ใช้ บันทึก digest_checked_at = runAt เพื่อหมุนเวียนคิวไม่ให้คนไม่มีอีเวนต์แย่งคิว
 * - dry=true (สำหรับทดสอบผ่าน cron ที่มี secret): ไม่ส่งจริงและไม่เขียน DB
 */
export async function runNotificationDigest(opts: { dry?: boolean } = {}): Promise<DigestRunResult> {
  const dry = opts.dry ?? false;

  if (!dry && !resendConfigured()) {
    console.warn("notify-digest skipped: RESEND_API_KEY is not configured");
    return { skipped: "RESEND_API_KEY is not configured" };
  }

  const runAt = new Date().toISOString();
  const floor = new Date(Date.now() - MAX_CATCHUP_DAYS * DAY_MS).toISOString();

  const deps: DigestDeps = {
    baseUrl: SITE_URL,
    limit: 200,
    cursorAt: runAt,

    listUsers: () =>
      db
        .prepare(
          `SELECT id, username, email, digest_sent_at AS cursor,
                  digest_checked_at AS "checkedAt"
           FROM users
           WHERE email <> ''
             AND coalesce(notify_email, 1) = 1
             AND coalesce(banned, 0) = 0`,
        )
        .all<DigestUser>(),

    listEvents: async (user) => {
      const since = user.cursor && user.cursor > floor ? user.cursor : floor;

      const [likes, comments, follows] = await Promise.all([
        db
          .prepare(
            `SELECT l.created_at AS at, u.name AS actor_name, p.id AS project_id,
                    p.title, p.slug, l.user_id AS actor_id
             FROM likes l
             JOIN users u ON u.id = l.user_id
             JOIN projects p ON p.id = l.project_id
             WHERE p.author_id = ? AND l.user_id <> ?
               AND l.created_at > ? AND l.created_at <= ?
             ORDER BY l.created_at DESC LIMIT 50`,
          )
          .all<{ at: string; actor_name: string; project_id: string; title: string; slug: string; actor_id: string }>(
            user.id, user.id, since, runAt,
          ),
        db
          .prepare(
            `SELECT c.id, c.created_at AS at, u.name AS actor_name, p.title, p.slug, c.body
             FROM comments c
             JOIN users u ON u.id = c.user_id
             JOIN projects p ON p.id = c.project_id
             WHERE p.author_id = ? AND c.user_id <> ?
               AND c.created_at > ? AND c.created_at <= ?
             ORDER BY c.created_at DESC LIMIT 50`,
          )
          .all<{ id: string; at: string; actor_name: string; title: string; slug: string; body: string }>(
            user.id, user.id, since, runAt,
          ),
        db
          .prepare(
            `SELECT f.created_at AS at, u.name AS actor_name, f.follower_id AS actor_id
             FROM follows f
             JOIN users u ON u.id = f.follower_id
             WHERE f.following_id = ?
               AND f.created_at > ? AND f.created_at <= ?
             ORDER BY f.created_at DESC LIMIT 50`,
          )
          .all<{ at: string; actor_name: string; actor_id: string }>(user.id, since, runAt),
      ]);

      const out: DigestEvent[] = [];
      for (const r of likes) {
        out.push({
          key: `like:${r.project_id}:${r.actor_id}:${r.at}`,
          type: "like",
          actorName: r.actor_name,
          projectTitle: r.title,
          projectSlug: r.slug,
          at: r.at,
        });
      }
      for (const r of comments) {
        out.push({
          key: `comment:${r.id}`,
          type: "comment",
          actorName: r.actor_name,
          projectTitle: r.title,
          projectSlug: r.slug,
          body: r.body,
          at: r.at,
        });
      }
      for (const r of follows) {
        out.push({
          key: `follow:${r.actor_id}:${r.at}`,
          type: "follow",
          actorName: r.actor_name,
          at: r.at,
        });
      }
      return out;
    },

    markSent: async (userId, at) => {
      if (dry) return;
      await db
        .prepare(
          `UPDATE users SET digest_sent_at = ?
           WHERE id = ? AND (digest_sent_at IS NULL OR digest_sent_at < ?)`,
        )
        .run(at, userId, at);
    },

    markChecked: async (userId, at) => {
      if (dry) return;
      await db.prepare(`UPDATE users SET digest_checked_at = ? WHERE id = ?`).run(at, userId);
    },

    send: async (message) => {
      if (dry) {
        console.log(`[notify-digest dry] would send to ${message.to}: ${message.subject}`);
        return true;
      }
      return sendEmail({ ...message, from: digestFromEmail() });
    },

    log: (message) => console.warn(message),
  };

  return runDigest(deps);
}
