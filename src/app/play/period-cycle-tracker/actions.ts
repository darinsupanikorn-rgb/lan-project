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

const PATH = "/play/period-cycle-tracker";

export async function addPeriodAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const start = String(formData.get("start") ?? "").trim().slice(0, 10);
  if (!isRealDay(start)) return;

  const note = cleanUgcText(formData.get("note"), 80, { singleLine: true });

  await db
    .prepare(
      "INSERT INTO period_logs (id, user_id, start_date, note, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(uid(), me.id, start, note, now());

  revalidatePath(PATH);
}

export async function deletePeriodAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await db.prepare("DELETE FROM period_logs WHERE id = ? AND user_id = ?").run(id, me.id);
  revalidatePath(PATH);
}
