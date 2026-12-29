"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, uid } from "@/lib/db";
import { cleanUgcText } from "@/lib/sanitize";
import { isRealDay } from "@/lib/day";
import { getCurrentUser } from "@/lib/session";
import { clientIp } from "@/lib/request-ip";
import { PLAY_WRITE_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";

const PATH = "/play/study-planner";

export async function addStudyTaskAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const title = cleanUgcText(formData.get("title"), 120, { singleLine: true });
  if (!title) return;

  const subject = cleanUgcText(formData.get("subject"), 40, { singleLine: true });
  const dueRaw = String(formData.get("due") ?? "").trim();
  const due = isRealDay(dueRaw) ? dueRaw : "";
  const minsRaw = Number(formData.get("minutes") ?? 30);
  const minutes = Number.isFinite(minsRaw) ? Math.min(600, Math.max(5, Math.round(minsRaw))) : 30;

  await db
    .prepare(
      "INSERT INTO study_tasks (id, user_id, title, subject, due, minutes, done, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)",
    )
    .run(uid(), me.id, title, subject, due, minutes, now());

  revalidatePath(PATH);
}

export async function toggleStudyTaskAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await db
    .prepare("UPDATE study_tasks SET done = 1 - done WHERE id = ? AND user_id = ?")
    .run(id, me.id);

  revalidatePath(PATH);
}

export async function deleteStudyTaskAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await db.prepare("DELETE FROM study_tasks WHERE id = ? AND user_id = ?").run(id, me.id);

  revalidatePath(PATH);
}
