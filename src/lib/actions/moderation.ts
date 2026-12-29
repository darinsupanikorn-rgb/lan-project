import "../server-only";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { isAdminUser } from "@/lib/admin";
import { db, now, transaction, uid } from "@/lib/db";
import { FEEDBACK_IP, REPORT_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { safeLocalPath } from "@/lib/safe-path";
import { cleanUgcText } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/session";

export async function adminSetModerationImpl(formData: FormData) {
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

export async function adminResolveUserReportImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me || !isAdminUser(me)) redirect("/");
  const targetId = String(formData.get("targetId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!targetId || !["confirm", "dismiss", "unban"].includes(decision)) {
    redirect("/admin/moderation");
  }

  const target = await db
    .prepare("SELECT id, username, role, conduct FROM users WHERE id = ?")
    .get<{ id: string; username: string; role: string | null; conduct: number | null }>(targetId);
  if (!target) redirect("/admin/moderation");

  await transaction(async (tx) => {
    if (decision === "unban") {
      await tx
        .prepare("UPDATE users SET banned = 0, conduct = GREATEST(coalesce(conduct, 100), 50) WHERE id = ?")
        .run(target.id);
      return;
    }
    if (decision === "confirm" && !isAdminUser(target)) {
      const next = Math.max(0, (target.conduct ?? 100) - 10);
      await tx
        .prepare(
          "UPDATE users SET conduct = ?, banned = CASE WHEN ? < 50 THEN 1 ELSE banned END WHERE id = ?",
        )
        .run(next, next, target.id);
    }
    await tx
      .prepare(
        "UPDATE reports SET status = ? WHERE target_type = 'user' AND target_id = ? AND status = 'open'",
      )
      .run(decision === "confirm" ? "resolved" : "dismissed", target.id);
  });

  revalidatePath("/admin/moderation");
  redirect("/admin/moderation");
}

export async function createReportImpl(formData: FormData) {
  const user = await getCurrentUser();
  const targetType = String(formData.get("targetType") ?? "project");
  const targetId = String(formData.get("targetId") ?? "");
  const reason = cleanUgcText(formData.get("reason"), 80, { singleLine: true });
  const detail = cleanUgcText(formData.get("detail"), 600);
  const slug = String(formData.get("slug") ?? "");

  if (!targetId || !reason) redirect(`/report/${slug}?error=missing`);

  const ip = await requestIp();
  if (!(await allowAttempt("report", "", ip, REPORT_IP))) redirect(`/report/${slug}?error=limit`);

  const table = targetType === "user" ? "users" : targetType === "project" ? "projects" : null;
  if (!table) redirect(`/report/${slug}?error=missing`);
  const target = await db.prepare(`SELECT 1 AS x FROM ${table} WHERE id = ?`).get(targetId);
  if (!target) redirect(`/report/${slug}?error=missing`);

  await transaction(async (tx) => {
    if (user?.id) {
      await tx
        .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
        .get(`report:${targetType}:${targetId}:${user.id}`);
      const dupSql =
        targetType === "user"
          ? "SELECT 1 AS x FROM reports WHERE target_type = 'user' AND target_id = ? AND reporter_id = ?"
          : "SELECT 1 AS x FROM reports WHERE target_type = 'project' AND status = 'open' AND target_id = ? AND reporter_id = ?";
      const dup = await tx.prepare(dupSql).get(targetId, user.id);
      if (dup) return;
    }
    await tx
      .prepare(
        "INSERT INTO reports (id, target_type, target_id, reporter_id, reason, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
      )
      .run(uid(), targetType, targetId, user?.id ?? null, reason, detail, now());
  });

  redirect(`/report/${slug}?sent=1`);
}

export async function createFeedbackImpl(formData: FormData) {
  const user = await getCurrentUser();
  const rawKind = String(formData.get("kind") ?? "other");
  const kind = ["bug", "idea", "other"].includes(rawKind) ? rawKind : "other";
  const body = cleanUgcText(formData.get("body"), 1000);
  const contact = cleanUgcText(formData.get("contact"), 120, { singleLine: true });
  const rawPage = cleanUgcText(formData.get("pagePath"), 200, { singleLine: true });
  const pagePath = safeLocalPath(rawPage);

  if (body.length < 2) redirect("/feedback?error=missing");

  const ip = await requestIp();
  if (!(await allowAttempt("feedback", "", ip, FEEDBACK_IP))) redirect("/feedback?error=limit");

  await db
    .prepare(
      `INSERT INTO feedback (id, user_id, kind, body, contact, page_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(uid(), user?.id ?? null, kind, body, contact, pagePath, now());

  redirect("/feedback?sent=1");
}

export async function reportUserImpl(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/chat/${username}`);

  const reason = cleanUgcText(formData.get("reason"), 80, { singleLine: true });
  const detail = cleanUgcText(formData.get("detail"), 600);

  const target = await db
    .prepare("SELECT id, conduct FROM users WHERE username = ?")
    .get<{ id: string; conduct: number }>(username);

  if (!target || target.id === me.id || !reason) redirect(`/chat/${username}`);

  await transaction(async (tx) => {
    await tx
      .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
      .get(`report:user:${target.id}:${me.id}`);
    const dup = await tx
      .prepare(
        "SELECT 1 AS x FROM reports WHERE target_type = 'user' AND target_id = ? AND reporter_id = ?",
      )
      .get(target.id, me.id);
    if (!dup) {
      await tx
        .prepare(
          `INSERT INTO reports (id, target_type, target_id, reporter_id, reason, detail, status, created_at)
           VALUES (?, 'user', ?, ?, ?, ?, 'open', ?) ON CONFLICT DO NOTHING`,
        )
        .run(uid(), target.id, me.id, reason, detail, now());
    }
  });

  revalidatePath("/chat");
  redirect(`/chat/${username}?reported=1`);
}

export async function toggleBlockImpl(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/chat/${username}`);

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) redirect(`/chat/${username}`);

  await transaction(async (tx) => {
    const del = await tx
      .prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?")
      .run(me.id, target.id);
    if (!del.changes) {
      await tx
        .prepare(
          "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?) ON CONFLICT (blocker_id, blocked_id) DO NOTHING",
        )
        .run(me.id, target.id, now());
    }
  });

  revalidatePath("/chat");
  revalidatePath(`/chat/${username}`);
  redirect(`/chat/${username}`);
}
