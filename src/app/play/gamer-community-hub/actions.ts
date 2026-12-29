"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { cleanUgcText } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/session";
import { clientIp } from "@/lib/request-ip";
import { PLAY_WRITE_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";

const PATH = "/play/gamer-community-hub";

export async function createPostAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const body = cleanUgcText(formData.get("body"), 500);
  if (!body) return;
  const game = cleanUgcText(formData.get("game"), 40, { singleLine: true });

  await db
    .prepare("INSERT INTO gc_posts (id, user_id, body, game, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(uid(), me.id, body, game, now());

  revalidatePath(PATH);
}

export async function togglePostLikeAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const postId = String(formData.get("id") ?? "");
  if (!postId) return;

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM gc_likes WHERE post_id = ? AND user_id = ?")
      .run(postId, me.id);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO gc_likes (post_id, user_id, created_at) SELECT id, ?, ? FROM gc_posts WHERE id = ? ON CONFLICT (post_id, user_id) DO NOTHING",
        )
        .run(me.id, now(), postId);
    }
  });

  revalidatePath(PATH);
}

export async function addPostCommentAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const postId = String(formData.get("postId") ?? "");
  const body = cleanUgcText(formData.get("body"), 300);
  if (!postId || !body) return;

  await db
    .prepare(
      "INSERT INTO gc_comments (id, post_id, user_id, body, created_at) SELECT ?, id, ?, ?, ? FROM gc_posts WHERE id = ?",
    )
    .run(uid(), me.id, body, now(), postId);

  revalidatePath(PATH);
}

export async function deletePostAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const postId = String(formData.get("id") ?? "");
  if (!postId) return;

  const own = await db
    .prepare("SELECT 1 AS x FROM gc_posts WHERE id = ? AND user_id = ?")
    .get(postId, me.id);
  if (!own) return;

  await db.prepare("DELETE FROM gc_comments WHERE post_id = ?").run(postId);
  await db.prepare("DELETE FROM gc_likes WHERE post_id = ?").run(postId);
  await db.prepare("DELETE FROM gc_posts WHERE id = ?").run(postId);

  revalidatePath(PATH);
}
