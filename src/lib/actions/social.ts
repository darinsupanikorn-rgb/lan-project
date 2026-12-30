/* ------------------------------------------------------------
   Social (likes / forks / comments / follow / messages / reports / profile posts)
   (แยกจาก src/app/actions.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { getProjectById, isBlocked } from "@/lib/queries";
import { adminChatAllowed, getContactAdmin } from "@/lib/admin";
import { isValidProjectUrl } from "@/lib/links";
import { cleanUgcText } from "@/lib/sanitize";
import { safeLocalPath } from "@/lib/safe-path";
import { deleteUploadIfUnreferenced } from "@/lib/upload-refs";
import { getCurrentUser, getCurrentUserLite } from "@/lib/session";
import { COMMENT_IP, FEEDBACK_IP, LIKE_IP, MESSAGE_IP, PROFILE_RATE_IP, REPORT_IP } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { isValidUploadCandidate, reserveUploadQuota, saveUpload } from "./uploads";

/* ---------------- likes ---------------- */

export async function toggleLikeActionImpl(projectId: string, slug: string) {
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
  updateTag("projects");
  updateTag("ranks");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/apps");
  revalidatePath("/");
  revalidatePath("/saved");
}

/* ---------------- forks ---------------- */

export async function toggleForkActionImpl(projectId: string, slug: string) {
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
  updateTag("projects");
  updateTag("ranks");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/apps");
  revalidatePath(`/u/${user.username}`);
  revalidatePath("/");
}

/* ---------------- comments ---------------- */

/** คืนข้อความ error ถ้าไม่ได้บันทึก (ฟอร์มจะเก็บข้อความที่พิมพ์ไว้ให้) */

export async function addCommentActionImpl(formData: FormData): Promise<string | null> {
  const slug = String(formData.get("slug") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const body = cleanUgcText(formData.get("body"), 2000);
  const parentId = String(formData.get("parentId") ?? "") || null;

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");
  if (!body || !projectId) return "พิมพ์ข้อความก่อนส่งนะ";
  if (!await getProjectById(projectId,user.id)) return "โปรเจคนี้ถูกลบหรือถูกซ่อนไปแล้ว";

  const ip = await requestIp();
  if (!(await allowAttempt("comment", user.id, ip, COMMENT_IP))) return "คอมเมนต์ถี่เกินไป รอสักครู่แล้วลองใหม่";

  // ตอบกลับได้เฉพาะคอมเมนต์ที่อยู่ในโปรเจคเดียวกัน
  if (parentId) {
    const parent = await db
      .prepare("SELECT 1 AS x FROM comments WHERE id = ? AND project_id = ?")
      .get(parentId, projectId);
    if (!parent) return "ความคิดเห็นที่จะตอบถูกลบไปแล้ว";
  }

  await db.prepare(
    "INSERT INTO comments (id, project_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(uid(), projectId, user.id, parentId, body, now());

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/apps");
  revalidatePath("/");
  revalidatePath("/notifications");
  return null;
}

/** แก้ความคิดเห็นของตัวเอง */

export async function editCommentActionImpl(formData: FormData) {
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

/** ลบความคิดเห็นของตัวเอง — ถ้ามีการตอบกลับอยู่ให้เหลือข้อความแทน (ไม่ให้ลูกกำพร้า) */

export async function deleteCommentActionImpl(formData: FormData) {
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

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath(`/p/${slug}`);
  revalidatePath("/apps");
  revalidatePath("/");
}

/** กดหัวใจให้ความคิดเห็น (ต้องล็อกอิน) */

export async function toggleCommentLikeActionImpl(commentId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");

  // คอมเมนต์ต้องมีจริงและอยู่ในโปรเจคของ slug นี้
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

/* ---------------- follows ---------------- */

export async function toggleFollowActionImpl(username: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${username}`);
  if (user.banned) redirect("/login?banned=1");
  if (!(await allowAttempt("like", user.id, await requestIp(), LIKE_IP))) return;

  // ใช้ id เป็นหลัก เพื่อให้เปลี่ยนชื่อผู้ใช้ได้โดยไม่พัง
  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(username) as { id: string } | undefined;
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

/* ---------------- profile ---------------- */

export async function updateProfileActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const name = cleanUgcText(formData.get("name"), 60, { singleLine: true });
  const bio = cleanUgcText(formData.get("bio"), 400);
  const skills = String(formData.get("skills") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 12);
  const websiteRaw = String(formData.get("website") ?? "").trim().slice(0, 200);
  if (websiteRaw && !isValidProjectUrl(websiteRaw)) {
    redirect("/settings?s=profile&error=website");
  }
  const website = websiteRaw;

  const links = website ? [{ label: website, href: website }] : [];

  await db.prepare(
    "UPDATE users SET name = ?, bio = ?, skills = ?, links = ? WHERE id = ?",
  ).run(name || user.name, bio, JSON.stringify(skills), JSON.stringify(links), user.id);

  updateTag("home-feed");
  updateTag("projects");
  revalidatePath(`/u/${user.username}`);
  revalidatePath("/settings");
  redirect(`/u/${user.username}`);
}

/* ---------------- ให้ดาวโปรไฟล์ ---------------- */

export async function rateProfileActionImpl(targetUsername: string, stars: number) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${targetUsername}`);
  if (user.banned) redirect("/login?banned=1");
  if (user.username === targetUsername || !Number.isFinite(stars)) return;

  const ip = await requestIp();
  if (!(await allowAttempt("profile-rate", user.id, ip, PROFILE_RATE_IP))) return;

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(targetUsername) as { id: string } | undefined;
  if (!target) return;

  const s = Math.min(5, Math.max(1, Math.round(stars)));

  await db.prepare(
    `INSERT INTO profile_ratings (rater_id, target_id, stars, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(rater_id, target_id)
     DO UPDATE SET stars = excluded.stars, created_at = excluded.created_at`,
  ).run(user.id, target.id, s, now());

  revalidatePath(`/u/${targetUsername}`);
}

/* ---------------- chat ---------------- */

/** คืน false = ไม่ได้ส่ง (ส่งถี่ไป / ถูกบล็อก / ยังไม่ได้ติดตาม) ให้หน้าแชทคืนข้อความให้ผู้ใช้ ไม่หายเงียบ */

export async function sendMessageActionImpl(formData: FormData): Promise<{ ok: boolean; slow?: boolean }> {
  // ใช้ session แบบเบา (1 คิวรี) — ไม่ต้องโหลด UserView เต็มตอนส่งข้อความ
  const user = await getCurrentUserLite();
  const to = String(formData.get("to") ?? "");
  const body = cleanUgcText(formData.get("body"), 1000);

  if (!user) redirect(`/login?next=/chat/${to}`);
  if (!body || !to) return { ok: false };

  const ip = await requestIp();
  if (!(await allowAttempt("message", user.id, ip, MESSAGE_IP))) return { ok: false, slow: true };

  // ตรวจเงื่อนไข (มีตัวตน/ไม่ใช่ตัวเอง/ไม่บล็อก/ผู้ส่งติดตามคู่สนทนา) + บันทึก ในคำสั่งเดียว
  // ทักได้ทุกคน แต่ต้องติดตามคู่สนทนาก่อน (บังคับซ้ำฝั่งเซิร์ฟเวอร์ ไม่พึ่ง UI อย่างเดียว)
  // ยกเว้น: ทักแอดมินผู้รับเรื่อง · แอดมินทักใครก็ได้ · ผู้ใช้ตอบแอดมินที่ทักมาก่อน (adminChatAllowed)
  const target = await db.prepare("SELECT id FROM users WHERE username = ?").get<{ id: string }>(to);
  if (!target) return { ok: false };
  const withAdmin =
    (await getContactAdmin())?.id === target.id || (await adminChatAllowed(user.id, target.id));
  const inserted = await db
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
         AND (
           ?::boolean
           OR EXISTS (
             SELECT 1 FROM follows f
             WHERE f.follower_id = ? AND f.following_id = u.id
           )
         )
       RETURNING id`,
    )
    .get<{ id: string }>(
      uid(),
      user.id,
      body,
      now(),
      to,
      user.id,
      user.id,
      user.id,
      withAdmin,
      user.id,
    );
  return { ok: Boolean(inserted) };
}

/* ---------------- notifications / views / reports ---------------- */

export async function markNotificationsSeenActionImpl() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("UPDATE users SET notif_seen_at = ? WHERE id = ?").run(new Date().toISOString(), user.id);
  revalidatePath("/notifications");
  revalidatePath("/");
}

export async function createReportActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  const targetType = String(formData.get("targetType") ?? "project");
  const targetId = String(formData.get("targetId") ?? "");
  const reason = cleanUgcText(formData.get("reason"), 80, { singleLine: true });
  const detail = cleanUgcText(formData.get("detail"), 600);
  const slug = String(formData.get("slug") ?? "");

  if (!targetId || !reason) redirect(`/report/${slug}?error=missing`);

  const ip = await requestIp();
  if (!(await allowAttempt("report", "", ip, REPORT_IP))) redirect(`/report/${slug}?error=limit`);

  // targetType/targetId ต้องชี้ของจริง (กันการยิงรายงานขยะใส่ id มั่ว)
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

export async function createFeedbackActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  const rawKind = String(formData.get("kind") ?? "other");
  const kind = ["bug", "idea", "other"].includes(rawKind) ? rawKind : "other";
  const body = cleanUgcText(formData.get("body"), 1000);
  const contact = cleanUgcText(formData.get("contact"), 120, { singleLine: true });
  // เก็บหน้าเว็บที่ผู้ใช้ส่งมาจากได้เฉพาะ path ภายในเว็บ (กัน open redirect / ลิงก์ภายนอก)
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

/* ---------------- รายงาน / บล็อกผู้ใช้ ---------------- */

export async function reportUserActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/chat/${username}`);

  const reason = cleanUgcText(formData.get("reason"), 80, { singleLine: true });
  const detail = cleanUgcText(formData.get("detail"), 600);

  const target = await db
    .prepare("SELECT id, conduct FROM users WHERE username = ?")
    .get<{ id: string; conduct: number }>(username);

  if (!target || target.id === me.id || !reason) redirect(`/chat/${username}`);

  if (!(await allowAttempt("report", me.id, await requestIp(), REPORT_IP))) redirect(`/chat/${username}?reported=slow`);

  // หนึ่งคนรายงานได้ครั้งเดียว (ล็อก atomic ใน transaction กันยิงซ้ำพร้อมกัน)
  await transaction(async (tx) => {
    await tx
      .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
      .get(`report:user:${target.id}:${me.id}`);
    const dup = await tx
      .prepare("SELECT 1 AS x FROM reports WHERE target_type = 'user' AND target_id = ? AND reporter_id = ?")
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

export async function toggleBlockActionImpl(formData: FormData) {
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

/* ---------------- เครดิตโปรไฟล์ (โพสต์) ---------------- */

export async function createProfilePostActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/u/${username}`);
  if (me.banned) redirect("/login?banned=1");

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) redirect(`/u/${username}`);

  if (await isBlocked(me.id, target.id)) redirect(`/u/${username}?tab=credit&error=blocked`);

  const ip = await requestIp();
  if (!(await allowAttempt("profile-post", me.id, ip, COMMENT_IP))) {
    redirect(`/u/${username}?tab=credit&error=slow`);
  }

  const body = cleanUgcText(formData.get("body"), 600);
  const file = formData.get("image");
  let image = "";
  if (file instanceof File && file.size > 0) {
    if (!isValidUploadCandidate(file, "image")) {
      redirect(`/u/${username}?tab=credit&error=image`);
    }
    if (!(await reserveUploadQuota(me.id, ip))) {
      redirect(`/u/${username}?tab=credit&error=slow`);
    }
    image = await saveUpload(file, "image", me.id);
    if (!image) {
      redirect(`/u/${username}?tab=credit&error=image`);
    }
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
    // บันทึกไม่สำเร็จ — ลบรูปที่เพิ่งอัป (ถ้ายังไม่มีแถวอ้างถึง)
    await deleteUploadIfUnreferenced(image);
    throw err;
  }

  revalidatePath(`/u/${username}`);
  redirect(`/u/${username}?tab=credit`);
}

export async function deleteProfilePostActionImpl(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const username = String(formData.get("username") ?? "");

  const post = await db
    .prepare("SELECT image_url FROM profile_reviews WHERE id = ? AND author_id = ?")
    .get<{ image_url: string | null }>(id, me.id);
  await db.prepare("DELETE FROM profile_reviews WHERE id = ? AND author_id = ?").run(id, me.id);
  // ลบไฟล์หลังลบแถวสำเร็จ — ผ่าน ref check (ไฟล์ที่แถวอื่นยังใช้ร่วมอยู่ต้องไม่ลบ)
  if (post?.image_url) await deleteUploadIfUnreferenced(post.image_url);
  revalidatePath(`/u/${username}`);
  redirect(`/u/${username}?tab=credit`);
}
