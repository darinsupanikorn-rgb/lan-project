"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, uid } from "@/lib/db";
import { cleanUgcText } from "@/lib/sanitize";
import { bangkokToday, isRealDay } from "@/lib/day";
import { getCurrentUser } from "@/lib/session";
import { clientIp } from "@/lib/request-ip";
import { PLAY_WRITE_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";

const PATH = "/play/rehearsal-room-booking";

export async function bookRoomAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const roomId = String(formData.get("roomId") ?? "");
  const date = String(formData.get("date") ?? "").slice(0, 10);
  const hour = Number(formData.get("hour") ?? -1);
  const band = cleanUgcText(formData.get("band"), 40, { singleLine: true }) || me.name;

  // จองได้เฉพาะช่องที่หน้าเว็บเปิดให้ (10:00–21:00) และไม่ย้อนหลัง
  if (!roomId || !isRealDay(date) || date < bangkokToday() || !Number.isInteger(hour) || hour < 10 || hour > 21) return;

  const room = await db
    .prepare("SELECT price FROM rr_rooms WHERE id = ?")
    .get<{ price: number }>(roomId);
  if (!room) return;

  await db
    .prepare(
      `INSERT INTO rr_bookings (id, room_id, user_id, band, date, hour, price, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (room_id, date, hour) DO NOTHING`,
    )
    .run(uid(), roomId, me.id, band, date, hour, room.price, now());

  revalidatePath(PATH);
}

export async function cancelBookingAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await db.prepare("DELETE FROM rr_bookings WHERE id = ? AND user_id = ?").run(id, me.id);
  revalidatePath(PATH);
}

export async function payBookingAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await db.prepare("UPDATE rr_bookings SET paid = 1 WHERE id = ? AND user_id = ?").run(id, me.id);
  revalidatePath(PATH);
}

/** เพิ่ม/แก้ไข/ลบห้องซ้อมและราคา (ผู้ใช้ตั้งเองได้) */
export async function saveRoomAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const intent = String(formData.get("intent") ?? "save");
  const id = String(formData.get("id") ?? "");

  if (intent === "delete" && id) {
    const own = await db
      .prepare("SELECT 1 AS x FROM rr_rooms WHERE id = ? AND created_by = ?")
      .get(id, me.id);
    if (!own) return; // ลบได้เฉพาะห้องที่ตัวเองสร้าง
    await db.prepare("DELETE FROM rr_bookings WHERE room_id = ?").run(id);
    await db.prepare("DELETE FROM rr_rooms WHERE id = ? AND created_by = ?").run(id, me.id);
    revalidatePath(PATH);
    return;
  }

  const name = cleanUgcText(formData.get("name"), 40, { singleLine: true });
  if (!name) return;

  const capRaw = Number(formData.get("capacity") ?? 4);
  const capacity = Number.isFinite(capRaw) ? Math.min(100, Math.max(1, Math.round(capRaw))) : 4;
  const priceRaw = Number(formData.get("price") ?? 0);
  const price = Number.isFinite(priceRaw) ? Math.min(99999, Math.max(0, Math.round(priceRaw))) : 0;
  const note = cleanUgcText(formData.get("note"), 120, { singleLine: true });

  if (id) {
    await db
      .prepare(
        "UPDATE rr_rooms SET name = ?, capacity = ?, price = ?, note = ? WHERE id = ? AND created_by = ?",
      )
      .run(name, capacity, price, note, id, me.id);
  } else {
    await db
      .prepare(
        "INSERT INTO rr_rooms (id, name, capacity, price, note, created_by) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(uid(), name, capacity, price, note, me.id);
  }

  revalidatePath(PATH);
}
