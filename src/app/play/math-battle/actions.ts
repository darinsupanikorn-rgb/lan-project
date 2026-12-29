"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createRoom,
  joinRoom,
  startRoom,
  submitRoomScore,
  type Difficulty,
} from "@/lib/mathBattle";
import { getCurrentUser } from "@/lib/session";
import { clientIp } from "@/lib/request-ip";
import { PLAY_WRITE_IP, ROOM_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";

export async function createRoomAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/play/math-battle");
  if (me.banned) redirect("/login?banned=1");

  if (!(await allowAttempt("mb-room", me.id, await clientIp(), ROOM_IP))) redirect("/play/math-battle?error=slow");

  const raw = String(formData.get("difficulty") ?? "medium");
  const difficulty: Difficulty = ["easy", "medium", "hard"].includes(raw)
    ? (raw as Difficulty)
    : "medium";

  const code = await createRoom(me.id, difficulty);
  redirect(`/play/math-battle?room=${code}`);
}

export async function joinRoomAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/play/math-battle");
  if (me.banned) redirect("/login?banned=1");

  const code = String(formData.get("code") ?? "").trim();
  if (!code) redirect("/play/math-battle");
  if (!(await allowAttempt("mb-room", me.id, await clientIp(), ROOM_IP))) redirect("/play/math-battle?error=slow");

  const joined = await joinRoom(code, me.id);
  redirect(joined ? `/play/math-battle?room=${joined}` : "/play/math-battle?error=room");
}

export async function startRoomAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) return;
  const code = String(formData.get("code") ?? "");
  await startRoom(code, me.id);
  revalidatePath("/play/math-battle");
}

export async function submitRoomScoreAction(roomId: string, score: number, correct: number) {
  const me = await getCurrentUser();
  if (!me) return;
  if (me.banned) return;
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;
  await submitRoomScore(
    roomId,
    me.id,
    Math.min(100_000, Math.max(0, Math.round(Number(score) || 0))),
    Math.min(1_000, Math.max(0, Math.round(Number(correct) || 0))),
  );
  revalidatePath("/play/math-battle");
}
