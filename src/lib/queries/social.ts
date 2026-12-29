/* ------------------------------------------------------------
   Social (profile posts, ratings, follows, comments, notifications)
   (แยกจาก src/lib/queries.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { db } from "../db";
import { UserView, CommentView } from "./shared";
import { getUsersByIds } from "./users";

/* ------------------------------------------------------------
   Social & รีวิวโปรไฟล์
   ------------------------------------------------------------ */

export type ProfilePost = {
  id: string;
  body: string;
  imageUrl: string;
  createdAt: string;
  author: UserView;
};

export async function listProfilePosts(targetId: string): Promise<ProfilePost[]> {
  const rows = await db
    .prepare("SELECT * FROM profile_reviews WHERE target_id = ? ORDER BY created_at DESC LIMIT 60")
    .all<{
      id: string;
      body: string | null;
      image_url: string | null;
      created_at: string;
      author_id: string;
    }>(targetId);

  if (!rows.length) return [];
  const authors = await getUsersByIds(rows.map((r) => r.author_id));

  return rows
    .map((r) => {
      const author = authors.get(r.author_id);
      if (!author) return null;
      return {
        id: r.id,
        body: r.body ?? "",
        imageUrl: r.image_url ?? "",
        createdAt: r.created_at,
        author,
      };
    })
    .filter((p): p is ProfilePost => p !== null);
}

export async function profilePostCount(targetId: string): Promise<number> {
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM profile_reviews WHERE target_id = ?")
    .get<{ n: number }>(targetId);
  return r?.n ?? 0;
}

export async function myRatingFor(raterId: string, targetId: string): Promise<number> {
  const r = await db
    .prepare("SELECT stars FROM profile_ratings WHERE rater_id = ? AND target_id = ?")
    .get<{ stars: number }>(raterId, targetId);
  return r?.stars ?? 0;
}

export async function isBlocked(a: string, b: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare(
        `SELECT 1 AS x FROM blocks
         WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`,
      )
      .get(a, b, b, a),
  );
}

export async function didIBlock(me: string, other: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare("SELECT 1 AS x FROM blocks WHERE blocker_id = ? AND blocked_id = ?")
      .get(me, other),
  );
}

/** ติดตามกันทั้งสองฝ่ายหรือไม่ (ใช้กั้นแชทส่วนตัว) */

export async function isMutualFollow(a: string, b: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare(
        `SELECT 1 AS x FROM follows f1
         WHERE f1.follower_id = ? AND f1.following_id = ?
           AND EXISTS (SELECT 1 FROM follows f2
                       WHERE f2.follower_id = ? AND f2.following_id = ?)`,
      )
      .get(a, b, b, a),
  );
}

/** id ของคนที่ติดตามกันทั้งสองฝ่ายกับ userId */

export async function mutualFollowIds(userId: string): Promise<Set<string>> {
  const rows = await db
    .prepare(
      `SELECT f1.following_id AS id FROM follows f1
       WHERE f1.follower_id = ?
         AND EXISTS (SELECT 1 FROM follows f2
                     WHERE f2.follower_id = f1.following_id AND f2.following_id = f1.follower_id)`,
    )
    .all<{ id: string }>(userId);
  return new Set(rows.map((r) => r.id));
}

export type CommentRow = {
  id: string;
  project_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
};

export async function listComments(
  projectId: string,
  viewerId?: string | null,
): Promise<CommentView[]> {
  const rows = await db
    .prepare(
      `SELECT c.*,
         (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes,
         EXISTS (SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked_by_me
       FROM comments c WHERE c.project_id = ? ORDER BY c.created_at ASC`,
    )
    .all<CommentRow & { likes: number; liked_by_me: boolean }>(viewerId ?? null, projectId);

  if (!rows.length) return [];
  const authors = await getUsersByIds(rows.map((r) => r.user_id));

  const byId = new Map<string, CommentView>();
  const ordered: { row: (typeof rows)[number]; node: CommentView }[] = [];

  for (const r of rows) {
    const author = authors.get(r.user_id);
    if (!author) continue;
    const node: CommentView = {
      id: r.id,
      body: r.body,
      createdAt: r.created_at,
      author,
      likes: r.likes,
      likedByMe: r.liked_by_me,
      replies: [],
    };
    byId.set(node.id, node);
    ordered.push({ row: r, node });
  }

  const roots: CommentView[] = [];
  for (const { row, node } of ordered) {
    if (row.parent_id && byId.has(row.parent_id)) byId.get(row.parent_id)!.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

/* ------------------------------------------------------------
   Notifications (Batch Hydrate + Fast Unread Count)
   ------------------------------------------------------------ */

export type Notif = {
  id: string;
  type: "like" | "comment" | "follow";
  actor: UserView;
  projectTitle?: string;
  projectSlug?: string;
  body?: string;
  at: string;
};

export async function notificationsFor(userId: string): Promise<Notif[]> {
  const [likes, cmts, fols] = await Promise.all([
    db
      .prepare(
        `SELECT l.created_at AS at, p.title, p.slug, l.user_id
         FROM likes l JOIN projects p ON p.id = l.project_id
         WHERE p.author_id = ? AND l.user_id <> ?
         ORDER BY l.created_at DESC LIMIT 30`,
      )
      .all<{ at: string; title: string; slug: string; user_id: string }>(userId, userId),
    db
      .prepare(
        `SELECT c.created_at AS at, c.body, c.user_id, p.title, p.slug
         FROM comments c JOIN projects p ON p.id = c.project_id
         WHERE p.author_id = ? AND c.user_id <> ?
         ORDER BY c.created_at DESC LIMIT 30`,
      )
      .all<{ at: string; body: string; user_id: string; title: string; slug: string }>(
        userId,
        userId,
      ),
    db
      .prepare(
        `SELECT created_at AS at, follower_id FROM follows
         WHERE following_id = ? ORDER BY created_at DESC LIMIT 30`,
      )
      .all<{ at: string; follower_id: string }>(userId),
  ]);

  const actorIds = [
    ...likes.map((r) => r.user_id),
    ...cmts.map((r) => r.user_id),
    ...fols.map((r) => r.follower_id),
  ];
  const actors = await getUsersByIds(actorIds);

  const out: Notif[] = [];
  for (const r of likes) {
    const actor = actors.get(r.user_id);
    if (!actor) continue;
    out.push({
      id: `like-${r.slug}-${r.user_id}-${r.at}`,
      type: "like",
      actor,
      projectTitle: r.title,
      projectSlug: r.slug,
      at: r.at,
    });
  }
  for (const r of cmts) {
    const actor = actors.get(r.user_id);
    if (!actor) continue;
    out.push({
      id: `cmt-${r.slug}-${r.user_id}-${r.at}`,
      type: "comment",
      actor,
      projectTitle: r.title,
      projectSlug: r.slug,
      body: r.body,
      at: r.at,
    });
  }
  for (const r of fols) {
    const actor = actors.get(r.follower_id);
    if (!actor) continue;
    out.push({
      id: `fol-${r.follower_id}`,
      type: "follow",
      actor,
      at: r.at,
    });
  }

  return out.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 40);
}

/** นับจำนวนแจ้งเตือนที่ยังไม่ได้อ่านด้วย 1 SQL Query เบา ๆ (แทนการดึง 90 แถว + Hydrate ผู้ใช้ทุกหน้า) */

export async function unreadNotifications(userId: string): Promise<number> {
  const row = await db
    .prepare(
      `WITH me AS (
         SELECT COALESCE(notif_seen_at, '') AS seen FROM users WHERE id = ?
       )
       SELECT LEAST(
         40,
         (SELECT COUNT(*) FROM likes l JOIN projects p ON p.id = l.project_id, me
          WHERE p.author_id = ? AND l.user_id <> ? AND (me.seen = '' OR l.created_at > me.seen))
         +
         (SELECT COUNT(*) FROM comments c JOIN projects p ON p.id = c.project_id, me
          WHERE p.author_id = ? AND c.user_id <> ? AND (me.seen = '' OR c.created_at > me.seen))
         +
         (SELECT COUNT(*) FROM follows f, me
          WHERE f.following_id = ? AND f.follower_id <> ? AND (me.seen = '' OR f.created_at > me.seen))
       )::int AS n`,
    )
    .get<{ n: number }>(userId, userId, userId, userId, userId, userId, userId);
  return row?.n ?? 0;
}
