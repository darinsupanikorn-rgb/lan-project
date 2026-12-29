/* ------------------------------------------------------------
   Moderation (แอดมิน)
   (แยกจาก src/app/actions.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, transaction } from "@/lib/db";
import { isAdminUser } from "@/lib/admin";
import { getCurrentUser } from "@/lib/session";

/* ---------------- moderation (แอดมิน) ---------------- */

export async function adminSetModerationActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me || !isAdminUser(me)) redirect("/");
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!projectId || !["approved", "rejected", "flagged"].includes(status)) {
    redirect("/admin/moderation");
  }
  const proj = await db
    .prepare("SELECT slug FROM projects WHERE id = ?")
    .get<{ slug: string }>(projectId);
  if (!proj) redirect("/admin/moderation");
  await db
    .prepare("UPDATE projects SET moderation_status = ? WHERE id = ?")
    .run(status, projectId);
  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/admin/moderation");
  revalidatePath(`/p/${proj.slug}`);
  revalidatePath("/");
  redirect("/admin/moderation");
}

/**
 * แอดมินตัดสินรายงานผู้ใช้:
 * - confirm: หักความประพฤติ 10 คะแนน (ต่ำกว่า 50 = ระงับบัญชี) แล้วปิดรายงานที่ค้างทั้งหมดของคนนั้น
 * - dismiss: ปิดรายงานโดยไม่หักคะแนน
 * - unban: ปลดระงับและคืนคะแนนเป็น 50
 * บัญชีแอดมินถูกระงับผ่านทางนี้ไม่ได้
 */

export async function adminResolveUserReportActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me || !isAdminUser(me)) redirect("/");
  const targetId = String(formData.get("targetId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!targetId || !["confirm", "dismiss", "unban"].includes(decision)) redirect("/admin/moderation");

  const target = await db
    .prepare("SELECT id, username, role, email FROM users WHERE id = ?")
    .get<{ id: string; username: string; role: string | null; email: string | null }>(targetId);
  if (!target) redirect("/admin/moderation");

  await transaction(async (tx) => {
    if (decision === "unban") {
      await tx
        .prepare("UPDATE users SET banned = 0, conduct = GREATEST(coalesce(conduct, 100), 50) WHERE id = ?")
        .run(target.id);
      return;
    }
    const closed = await tx
      .prepare("UPDATE reports SET status = ? WHERE target_type = 'user' AND target_id = ? AND status = 'open'")
      .run(decision === "confirm" ? "resolved" : "dismissed", target.id);
    // หักคะแนนเฉพาะครั้งที่ปิดรายงานได้จริง — กดซ้ำ/แอดมินสองคนกดพร้อมกันไม่หักซ้ำ
    if (decision === "confirm" && closed.changes && !isAdminUser(target)) {
      await tx
        .prepare(
          `UPDATE users SET conduct = GREATEST(0, coalesce(conduct, 100) - 10),
             banned = CASE WHEN coalesce(conduct, 100) - 10 < 50 THEN 1 ELSE banned END WHERE id = ?`,
        )
        .run(target.id);
    }
  });

  updateTag("home-feed");
  updateTag("projects");
  revalidatePath("/admin/moderation");
  redirect("/admin/moderation");
}

/**
 * แอดมินตัดสินรายงานโปรเจค:
 * - flag: ซ่อนโปรเจคและส่งกลับให้เจ้าของแก้ แล้วปิดรายงานที่ค้างทั้งหมดของโปรเจคนั้น
 * - dismiss: ปิดรายงานโดยไม่แตะโปรเจค
 */

export async function adminResolveProjectReportActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me || !isAdminUser(me)) redirect("/");
  const projectId = String(formData.get("projectId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!projectId || !["flag", "dismiss"].includes(decision)) redirect("/admin/moderation");

  const proj = await db.prepare("SELECT slug FROM projects WHERE id = ?").get<{ slug: string }>(projectId);
  if (!proj) redirect("/admin/moderation");

  await transaction(async (tx) => {
    if (decision === "flag") {
      await tx.prepare("UPDATE projects SET moderation_status = 'flagged' WHERE id = ?").run(projectId);
    }
    await tx
      .prepare("UPDATE reports SET status = ? WHERE target_type = 'project' AND target_id = ? AND status = 'open'")
      .run(decision === "flag" ? "resolved" : "dismissed", projectId);
  });

  if (decision === "flag") {
    updateTag("home-feed");
    updateTag("projects");
    updateTag("ranks");
    revalidatePath("/");
    revalidatePath(`/p/${proj.slug}`);
  }
  revalidatePath("/admin/moderation");
  redirect("/admin/moderation");
}

/** ความคิดเห็นจากผู้ใช้: ทำเครื่องหมายว่าอ่านแล้ว (done) หรือเปิดกลับ (open) */
export async function adminSetFeedbackActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me || !isAdminUser(me)) redirect("/");
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "open" ? "open" : "done";
  if (id) await db.prepare("UPDATE feedback SET status = ? WHERE id = ?").run(status, id);
  revalidatePath("/admin");
  redirect("/admin?s=feedback");
}
