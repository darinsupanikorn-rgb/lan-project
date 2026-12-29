"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, uid } from "@/lib/db";
import { cleanUgcText } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/session";
import { clientIp } from "@/lib/request-ip";
import { PLAY_WRITE_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";

const PATH = "/play/collectible-trade-market";

export async function createMarketItemAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const title = cleanUgcText(formData.get("title"), 80, { singleLine: true });
  if (!title) return;

  const category = cleanUgcText(formData.get("category"), 30, { singleLine: true });
  const condition = cleanUgcText(formData.get("condition"), 20, { singleLine: true });
  const description = cleanUgcText(formData.get("description"), 300);
  const priceRaw = Number(formData.get("price") ?? 0);
  const price = Number.isFinite(priceRaw) ? Math.min(9_999_999, Math.max(0, Math.round(priceRaw))) : 0;

  await db
    .prepare(
      `INSERT INTO market_items (id, seller_id, title, category, price, item_condition, description, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'available', ?)`,
    )
    .run(uid(), me.id, title, category, price, condition, description, now());

  revalidatePath(PATH);
}

export async function buyMarketItemAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await db
    .prepare(
      "UPDATE market_items SET status = 'sold', buyer_id = ? WHERE id = ? AND status = 'available' AND seller_id <> ?",
    )
    .run(me.id, id, me.id);

  revalidatePath(PATH);
}

export async function deleteMarketItemAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${PATH}`);
  if (me.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("play-write", me.id, await clientIp(), PLAY_WRITE_IP))) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await db.prepare("DELETE FROM market_items WHERE id = ? AND seller_id = ?").run(id, me.id);
  revalidatePath(PATH);
}
