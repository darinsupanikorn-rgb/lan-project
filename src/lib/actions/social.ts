import "../server-only";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { getProjectById } from "@/lib/queries";
import { COMMENT_IP, LIKE_IP, MESSAGE_IP, PROFILE_RATE_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { cleanUgcText } from "@/lib/sanitize";
import { getCurrentUser, getCurrentUserLite } from "@/lib/session";
import { deleteUploadIfUnreferenced } from "@/lib/upload-refs";
import { saveUpload } from "./uploads";

export async function toggleLikeImpl(projectId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");

  if (!(await allowAttempt("like", user.id, await requestIp(), LIKE_IP))) return;
  if (!(await getProjectById(projectId, user.id))) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM likes WHERE user_id = ? AND project_id = ?")
      .run(user.id, projectId);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO likes (user_id, project_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, project_id) DO NOTHING",
        )
        .run(user.id, projectId, now());
    }
  });

  updateTag("home-feed");
  updateTag("ranks");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/");
  revalidatePath("/saved");
}

export async function toggleForkImpl(projectId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("like", user.id, await requestIp(), LIKE_IP))) return;
  if (!(await getProjectById(projectId, user.id))) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM forks WHERE user_id = ? AND project_id = ?")
      .run(user.id, projectId);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO forks (user_id, project_id, created_at) VALUES (?, ?, ?) ON CONFLICT (user_id, project_id) DO NOTHING",
        )
        .run(user.id, projectId, now());
    }
  });

  updateTag("home-feed");
  updateTag("ranks");
  revalidatePath(`/p/${slug}`);
  revalidatePath(`/u/${user.username}`);
  revalidatePath("/");
}

export async function addCommentImpl(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const body = cleanUgcText(formData.get("body"), 2000);
  const parentId = String(formData.get("parentId") ?? "") || null;

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");
  if (!body || !projectId) return;
  if (!(await getProjectById(projectId, user.id))) return;

  const ip = await requestIp();
  if (!(await allowAttempt("comment", user.id, ip, COMMENT_IP))) return;

  if (parentId) {
    const parent = await db
      .prepare("SELECT 1 AS x FROM comments WHERE id = ? AND project_id = ?")
      .get(parentId, projectId);
    if (!parent) return;
  }

  await db
    .prepare(
      "INSERT INTO comments (id, project_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(uid(), projectId, user.id, parentId, body, now());

  updateTag("home-feed");
  updateTag("ranks");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/notifications");
}

export async function editCommentImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const slug = String(formData.get("slug") ?? "");
  const body = cleanUgcText(formData.get("body"), 2000);
  if (!id || !body) return;

  await db
    .prepare("UPDATE comments SET body = ? WHERE id = ? AND user_id = ?")
    .run(body, id, user.id);

  revalidatePath(`/p/${slug}`);
}

export async function deleteCommentImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const slug = String(formData.get("slug") ?? "");
  if (!id) return;

  await transaction(async (tx) => {
    const row = await tx
      .prepare("SELECT id, user_id FROM comments WHERE id = ?")
      .get<{ id: string; user_id: string }>(id);
    if (!row || row.user_id !== user.id) return;
    const replies = await tx
      .prepare("SELECT COUNT(*) AS n FROM comments WHERE parent_id = ?")
      .get<{ n: number }>(id);
    if ((replies?.n ?? 0) > 0) {
      await tx.prepare("UPDATE comments SET body = ? WHERE id = ?").run("(ความคิดเห็นถูกลบ)", id);
    } else {
      await tx.prepare("DELETE FROM comments WHERE id = ?").run(id);
    }
  });

  revalidatePath(`/p/${slug}`);
}

export async function toggleCommentLikeImpl(commentId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");

  const comment = await db
    .prepare(
      "SELECT c.id FROM comments c JOIN projects p ON p.id = c.project_id WHERE c.id = ? AND p.slug = ?",
    )
    .get(commentId, slug);
  if (!comment) return;

  const ip = await requestIp();
  if (!(await allowAttempt("like", user.id, ip, LIKE_IP))) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?")
      .run(commentId, user.id);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO comment_likes (comment_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
        )
        .run(commentId, user.id);
    }
  });

  revalidatePath(`/p/${slug}`);
}

export async function toggleFollowImpl(username: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${username}`);
  if (user.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("like", user.id, await requestIp(), LIKE_IP))) return;

  const target = (await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(username)) as { id: string } | undefined;
  if (!target || target.id === user.id) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM follows WHERE follower_id = ? AND following_id = ?")
      .run(user.id, target.id);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?) ON CONFLICT (follower_id, following_id) DO NOTHING",
        )
        .run(user.id, target.id, now());
    }
  });

  revalidatePath(`/u/${username}`);
  revalidatePath("/notifications");
}

export async function rateProfileImpl(targetUsername: string, stars: number) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${targetUsername}`);
  if (user.banned) redirect("/login?banned=1");
  if (user.username === targetUsername) return;

  const ip = await requestIp();
  if (!(await allowAttempt("profile-rate", user.id, ip, PROFILE_RATE_IP))) return;

  const target = (await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(targetUsername)) as { id: string } | undefined;
  if (!target) return;

  const s = Math.min(5, Math.max(1, Math.round(stars)));

  await db
    .prepare(
      `INSERT INTO profile_ratings (rater_id, target_id, stars, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(rater_id, target_id)
       DO UPDATE SET stars = excluded.stars, created_at = excluded.created_at`,
    )
    .run(user.id, target.id, s, now());

  revalidatePath(`/u/${targetUsername}`);
}

export async function sendMessageImpl(formData: FormData) {
  const user = await getCurrentUserLite();
  const to = String(formData.get("to") ?? "");
  const body = cleanUgcText(formData.get("body"), 1000);

  if (!user) redirect(`/login?next=/chat/${to}`);
  if (!body || !to) return;

  const ip = await requestIp();
  if (!(await allowAttempt("message", user.id, ip, MESSAGE_IP))) return;

  await db
    .prepare(
      `INSERT INTO messages (id, from_id, to_id, body, created_at)
       SELECT ?, ?, u.id, ?, ?
       FROM users u
       WHERE u.username = ?
         AND u.id <> ?
         AND NOT EXISTS (
           SELECT 1 FROM blocks b
           WHERE (b.blocker_id = ? AND b.blocked_id = u.id)
              OR (b.blocker_id = u.id AND b.blocked_id = ?)
         )
         AND EXISTS (
           SELECT 1 FROM follows f
           WHERE f.follower_id = ? AND f.following_id = u.id
         )
       RETURNING id`,
    )
    .get<{ id: string }>(uid(), user.id, body, now(), to, user.id, user.id, user.id, user.id);
}

export async function markNotificationsSeenImpl() {
  const user = await getCurrentUser();
  if (!user) return;
  await db
    .prepare("UPDATE users SET notif_seen_at = ? WHERE id = ?")
    .run(new Date().toISOString(), user.id);
  revalidatePath("/notifications");
  revalidatePath("/");
}

export async function createProfilePostImpl(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/u/${username}`);
  if (me.banned) redirect("/login?banned=1");

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) redirect(`/u/${username}`);

  if (!(await allowAttempt("profile-post", me.id, await requestIp(), COMMENT_IP))) {
    redirect(`/u/${username}`);
  }

  const body = cleanUgcText(formData.get("body"), 600);
  const file = formData.get("image");
  const image = await saveUpload(file, "image");

  if (file instanceof File && file.size > 0 && !image) {
    redirect(`/u/${username}?tab=credit&error=image`);
  }
  if (!body && !image) redirect(`/u/${username}?tab=credit&error=empty`);

  try {
    await db
      .prepare(
        `INSERT INTO profile_reviews (id, target_id, author_id, stars, body, image_url, created_at)
         VALUES (?, ?, ?, 5, ?, ?, ?)`,
      )
      .run(uid(), target.id, me.id, body, image, now());
  } catch (err) {
    await deleteUploadIfUnreferenced(image);
    throw err;
  }

  revalidatePath(`/u/${username}`);
  redirect(`/u/${username}?tab=credit`);
}

export async function deleteProfilePostImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const username = String(formData.get("username") ?? "");

  const post = await db
    .prepare("SELECT image_url FROM profile_reviews WHERE id = ? AND author_id = ?")
    .get<{ image_url: string | null }>(id, me.id);
  await db.prepare("DELETE FROM profile_reviews WHERE id = ? AND author_id = ?").run(id, me.id);
  if (post?.image_url) await deleteUploadIfUnreferenced(post.image_url);
  revalidatePath(`/u/${username}`);
  redirect(`/u/${username}?tab=credit`);
}
