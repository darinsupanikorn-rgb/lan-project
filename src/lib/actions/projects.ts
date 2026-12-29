/* ------------------------------------------------------------
   Projects (create / update / delete / view-play ping)
   (แยกจาก src/app/actions.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { hasIllegalGuaranteeClaim, isUploadFilePath, isValidProjectUrl } from "@/lib/links";
import { cleanUgcText } from "@/lib/sanitize";
import { deleteUploadsIfUnreferenced, galleryUrls } from "@/lib/upload-refs";
import { getCurrentUser, proveCurrentPassword } from "@/lib/session";
import { MAX_PROJECTS_PER_USER, PING_IP, PROJECT_CREATE_USER, PROVE_PASSWORD } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import { VISITOR_COOKIE, verifySignedVisitorId } from "@/lib/visitor-id";
import { bangkokDayKey } from "./games-ai";
import { isValidUploadCandidate, reserveUploadQuota, saveUpload, claimUploaded } from "./uploads";

/* ---------------- projects ---------------- */

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `project-${Date.now().toString(36)}`;
}

export type ProjectFormValues = {
  title: string;
  tagline: string;
  description: string;
  problem: string;
  category: string;
  status: string;
  gradient: string;
  liveUrl: string;
  repoUrl: string;
  videoUrl: string;
  tech: string;
};

export type ProjectFormState = { error?: string; values?: ProjectFormValues } | null;

export async function createProjectActionImpl(
  _prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/new");
  if (user.banned) redirect("/login?banned=1");

  const title = cleanUgcText(formData.get("title"), 80, { singleLine: true });
  const tagline = cleanUgcText(formData.get("tagline"), 160, { singleLine: true });
  const description = cleanUgcText(formData.get("description"), 2000);
  const problem = cleanUgcText(formData.get("problem"), 400);
  const category =
    cleanUgcText(formData.get("category"), 40, { singleLine: true }) || "เครื่องมือ";
  const statusRaw = String(formData.get("status") ?? "live");
  const status = ["live", "building", "idea"].includes(statusRaw) ? statusRaw : "live";
  const liveUrl = String(formData.get("liveUrl") ?? "").trim();
  const repoUrl = String(formData.get("repoUrl") ?? "").trim();
  const tech = String(formData.get("tech") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 10);
  const gradientRaw = String(formData.get("gradient") ?? "g1");
  const gradient = /^g[1-8]$/.test(gradientRaw) ? gradientRaw : "g1";
  const videoUrl = String(formData.get("videoUrl") ?? "").trim().slice(0, 400);

  const values: ProjectFormValues = {
    title, tagline, description, problem, category, status, gradient,
    liveUrl, repoUrl, videoUrl,
    tech: String(formData.get("tech") ?? ""),
  };
  if (!isValidProjectUrl(liveUrl) || !isValidProjectUrl(repoUrl) || !isValidProjectUrl(videoUrl)) {
    return { error: "url", values };
  }
  // ช่อง videoUrl รับได้เฉพาะลิงก์ภายนอก — ห้าม /uploads/... (ไฟล์อัปโหลดต้องผ่านช่องอัปโหลดเท่านั้น)
  if (isUploadFilePath(videoUrl)) {
    return { error: "videourl", values };
  }
  if (hasIllegalGuaranteeClaim(title, tagline, description, problem, category)) {
    return { error: "claim", values };
  }
  if (!title || !tagline) return { error: "missing", values };
  // บังคับให้ทุกคนเขียนรายละเอียดโปรเจค (Owner สั่ง)
  if (!description) return { error: "desc", values };

  const coverFile = formData.get("cover");
  const videoFileInput = formData.get("video");

  // claim ไฟล์ที่อัปขึ้น Storage ไว้แล้วก่อนเช็ก limit สร้างโปรเจค: ไฟล์ signed-upload ที่ client อัปไปแล้ว
  // ต้องอยู่ใน newUploads เพื่อลบคืนเมื่อโดน cap/slow — ไม่อย่างนั้นไฟล์จะค้างเป็นกำพร้าใน bucket
  const newUploads: string[] = [];
  const coverClaimed = await claimUploaded(formData.get("coverUploaded"), "image", user.id);
  if (coverClaimed) newUploads.push(coverClaimed);
  if (coverClaimed === null) return { error: "cover", values };

  const videoClaimed = await claimUploaded(formData.get("videoUploaded"), "video", user.id);
  if (videoClaimed) newUploads.push(videoClaimed);
  if (videoClaimed === null) {
    await deleteUploadsIfUnreferenced(newUploads);
    return { error: "video", values };
  }

  // จำกัดจำนวนโปรเจคสะสมต่อบัญชีและอัตราการสร้างโปรเจคใหม่ กันสแปมสร้างโปรเจคพร้อมไฟล์ใหญ่ถมพื้นที่เก็บไฟล์
  const existingCount = await db
    .prepare("SELECT COUNT(*) AS n FROM projects WHERE author_id = ?")
    .get<{ n: number }>(user.id);
  if ((existingCount?.n ?? 0) >= MAX_PROJECTS_PER_USER) {
    await deleteUploadsIfUnreferenced(newUploads);
    return { error: "cap", values };
  }
  // คีย์ต่อผู้ใช้ล้วน ("-" แทน IP) ตามเจตนาโควต้าต่อบัญชี กันสลับเครือข่ายหลบเพดาน
  if (!(await allowAttempt("project-create", user.id, "-", PROJECT_CREATE_USER))) {
    await deleteUploadsIfUnreferenced(newUploads);
    return { error: "project_slow", values };
  }
  const ip = await requestIp();

  let cover = coverClaimed;
  if (!cover && coverFile instanceof File && coverFile.size > 0) {
    if (!isValidUploadCandidate(coverFile, "image")) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "cover", values };
    }
    if (!(await reserveUploadQuota(user.id, ip))) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "slow", values };
    }
    cover = await saveUpload(coverFile, "image", user.id);
    if (cover) newUploads.push(cover);
    else {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "cover", values };
    }
  }

  let videoFile = videoClaimed;
  if (!videoFile && videoFileInput instanceof File && videoFileInput.size > 0) {
    if (!isValidUploadCandidate(videoFileInput, "video")) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "video", values };
    }
    if (!(await reserveUploadQuota(user.id, ip))) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "slow", values };
    }
    videoFile = await saveUpload(videoFileInput, "video", user.id);
    if (videoFile) newUploads.push(videoFile);
    else {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "video", values };
    }
  }

  const video = videoFile || videoUrl;

  let slug = "";
  try {
    // บันทึกโปรเจคและลิงก์ (live / repo) ใน transaction เดียวกันทั้งหมด
    // หากขั้นตอนใดล้มเหลวกลางทางจะ ROLLBACK ทั้งก้อน ไม่เกิดโปรเจคที่ลิงก์หายค้างในฐานข้อมูล
    await transaction(async (tx) => {
      const baseSlug = slugify(title);
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`project-slug:${baseSlug}`);
      slug = baseSlug;
      let clash = await tx.prepare("SELECT 1 AS x FROM projects WHERE slug = ?").get(slug);
      while (clash) {
        slug = `${baseSlug}-${uid().slice(0, 6)}`;
        clash = await tx.prepare("SELECT 1 AS x FROM projects WHERE slug = ?").get(slug);
      }

      const id = uid();
      const ts = now();

      await tx.prepare(
        `INSERT INTO projects (id, slug, author_id, title, tagline, description, problem, category,
          status, free, emoji, gradient, published_at, updated_at, pinned, tech, features,
          cover_url, video_url, gallery, moderation_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?, ?, 0, ?, '[]', ?, ?, '[]', 'pending')`,
      ).run(
        id,
        slug,
        user.id,
        title,
        tagline,
        description,
        problem,
        category,
        status,
        gradient,
        ts,
        ts,
        JSON.stringify(tech),
        cover,
        video,
      );

      const linkStmt = tx.prepare(
        "INSERT INTO project_links (project_id, kind, label, href) VALUES (?, ?, ?, ?)",
      );
      if (liveUrl) await linkStmt.run(id, "live", "เปิดเว็บไซต์ ↗", liveUrl);
      if (repoUrl) await linkStmt.run(id, "repo", "ดูโค้ด ↗", repoUrl);
    });
  } catch (err) {
    // บันทึกไม่สำเร็จ (transaction ถูก rollback แล้ว) — ลบไฟล์ใหม่ที่เพิ่งรับเข้า
    await deleteUploadsIfUnreferenced(newUploads);
    throw err;
  }

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath("/apps");
  revalidatePath(`/u/${user.username}`);
  redirect(`/p/${slug}`);
}

export async function updateProjectActionImpl(
  _prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  const user = await getCurrentUser();
  const slug = String(formData.get("slug") ?? "");
  if (!user) redirect(`/login?next=/p/${slug}/edit`);
  if (user.banned) redirect("/login?banned=1");

  const existing = await db
    .prepare(
      `SELECT id, slug, author_id, title, tagline, description, problem, category,
              cover_url, video_url, moderation_status FROM projects WHERE slug = ?`,
    )
    .get<{
      id: string; slug: string; author_id: string; title: string; tagline: string;
      description: string | null; problem: string | null; category: string | null;
      cover_url: string; video_url: string; moderation_status: string | null;
    }>(slug);
  if (!existing || existing.author_id !== user.id) redirect(`/p/${slug}`);

  const title = cleanUgcText(formData.get("title"), 80, { singleLine: true });
  const tagline = cleanUgcText(formData.get("tagline"), 160, { singleLine: true });
  const description = cleanUgcText(formData.get("description"), 2000);
  const problem = cleanUgcText(formData.get("problem"), 400);
  const category =
    cleanUgcText(formData.get("category"), 40, { singleLine: true }) || "เครื่องมือ";
  const statusRaw = String(formData.get("status") ?? "live");
  const status = ["live", "building", "idea"].includes(statusRaw) ? statusRaw : "live";
  const liveUrl = String(formData.get("liveUrl") ?? "").trim();
  const repoUrl = String(formData.get("repoUrl") ?? "").trim();
  const tech = String(formData.get("tech") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 10);
  const gradientRaw = String(formData.get("gradient") ?? "g1");
  const gradient = /^g[1-8]$/.test(gradientRaw) ? gradientRaw : "g1";
  const videoUrl = String(formData.get("videoUrl") ?? "").trim().slice(0, 400);

  const values: ProjectFormValues = {
    title, tagline, description, problem, category, status, gradient,
    liveUrl, repoUrl, videoUrl,
    tech: String(formData.get("tech") ?? ""),
  };
  if (!isValidProjectUrl(liveUrl) || !isValidProjectUrl(repoUrl) || !isValidProjectUrl(videoUrl)) {
    return { error: "url", values };
  }
  // ช่อง videoUrl รับได้เฉพาะลิงก์ภายนอก — ห้าม /uploads/... (ไฟล์อัปโหลดต้องผ่านช่องอัปโหลดเท่านั้น)
  if (isUploadFilePath(videoUrl)) {
    return { error: "videourl", values };
  }
  if (hasIllegalGuaranteeClaim(title, tagline, description, problem, category)) {
    return { error: "claim", values };
  }
  if (!title || !tagline) return { error: "missing", values };
  // บังคับให้ทุกคนเขียนรายละเอียดโปรเจค (Owner สั่ง)
  if (!description) return { error: "desc", values };

  const coverFile = formData.get("cover");
  const videoFileInput = formData.get("video");
  // ไฟล์ใหม่ที่รับเข้าในคำขอนี้ — ถ้าบันทึกไม่สำเร็จต้องลบออก ไม่ให้ค้างใน Storage
  const newUploads: string[] = [];
  const coverClaimed = await claimUploaded(formData.get("coverUploaded"), "image", user.id);
  if (coverClaimed) newUploads.push(coverClaimed);
  if (coverClaimed === null) return { error: "cover", values };

  const videoClaimed = await claimUploaded(formData.get("videoUploaded"), "video", user.id);
  if (videoClaimed) newUploads.push(videoClaimed);
  if (videoClaimed === null) {
    await deleteUploadsIfUnreferenced(newUploads);
    return { error: "video", values };
  }

  const ip = await requestIp();
  let coverUploaded = coverClaimed;
  if (!coverUploaded && coverFile instanceof File && coverFile.size > 0) {
    if (!isValidUploadCandidate(coverFile, "image")) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "cover", values };
    }
    if (!(await reserveUploadQuota(user.id, ip))) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "slow", values };
    }
    coverUploaded = await saveUpload(coverFile, "image", user.id);
    if (coverUploaded) newUploads.push(coverUploaded);
    else {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "cover", values };
    }
  }
  let videoFile = videoClaimed;
  if (!videoFile && videoFileInput instanceof File && videoFileInput.size > 0) {
    if (!isValidUploadCandidate(videoFileInput, "video")) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "video", values };
    }
    if (!(await reserveUploadQuota(user.id, ip))) {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "slow", values };
    }
    videoFile = await saveUpload(videoFileInput, "video", user.id);
    if (videoFile) newUploads.push(videoFile);
    else {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "video", values };
    }
  }

  const cover = coverUploaded || existing.cover_url || "";
  // ลิงก์วิดีโอภายนอกแสดงอยู่ในช่องกรอก → ลบข้อความในช่อง = เอาออก · ไฟล์ที่อัปโหลดไว้ไม่แสดงในช่อง จึงเก็บต่อ
  const keptVideo = isUploadFilePath(existing.video_url ?? "") ? existing.video_url : "";
  const video = videoFile || videoUrl || keptVideo;

  // โปรเจคที่ approved แล้วคง approved ได้ก็ต่อเมื่อแก้แค่ส่วนที่ไม่เสี่ยง (สถานะ/สี/เทคโนโลยี)
  // ถ้าเปลี่ยนเนื้อหาที่ผู้ชมเห็น (ชื่อ คำอธิบาย ลิงก์ รูป วิดีโอ) → กลับเป็น pending ให้ตรวจใหม่
  // กันกรณีส่งโปรเจคดีให้ผ่านก่อน แล้วค่อยเปลี่ยนลิงก์เป็นเว็บหลอกลวง
  const oldLinks = await db
    .prepare("SELECT kind, href FROM project_links WHERE project_id = ? ORDER BY kind")
    .all<{ kind: string; href: string }>(existing.id);
  const linkOf = (kind: string) => oldLinks.find((l) => l.kind === kind)?.href ?? "";
  const contentChanged =
    title !== existing.title ||
    tagline !== existing.tagline ||
    description !== (existing.description ?? "") ||
    problem !== (existing.problem ?? "") ||
    category !== (existing.category ?? "") ||
    liveUrl !== linkOf("live") ||
    repoUrl !== linkOf("repo") ||
    cover !== (existing.cover_url || "") ||
    video !== (existing.video_url || "");
  const wasApproved = (existing.moderation_status ?? "approved") === "approved";
  const moderationStatus = wasApproved && !contentChanged ? "approved" : "pending";
  try {
    await transaction(async (tx) => {
      await tx.prepare(
        `UPDATE projects SET title = ?, tagline = ?, description = ?, problem = ?, category = ?,
           status = ?, gradient = ?, tech = ?, cover_url = ?, video_url = ?, updated_at = ?,
           moderation_status = CASE WHEN ? = 'approved' THEN moderation_status ELSE 'pending' END
         WHERE id = ? AND author_id = ?`,
      ).run(
        title, tagline, description, problem, category, status, gradient,
        JSON.stringify(tech), cover, video, now(), moderationStatus, existing.id, user.id,
      );

      await tx.prepare("DELETE FROM project_links WHERE project_id = ?").run(existing.id);
      const linkStmt = tx.prepare(
        "INSERT INTO project_links (project_id, kind, label, href) VALUES (?, ?, ?, ?)",
      );
      if (liveUrl) await linkStmt.run(existing.id, "live", "เปิดเว็บไซต์ ↗", liveUrl);
      if (repoUrl) await linkStmt.run(existing.id, "repo", "ดูโค้ด ↗", repoUrl);
    });
  } catch (err) {
    // บันทึกไม่สำเร็จ — ลบไฟล์ใหม่ที่เพิ่งรับเข้า (ถ้ายังไม่มีแถวอ้างถึง)
    await deleteUploadsIfUnreferenced(newUploads);
    throw err;
  }

  // ลบไฟล์เก่าหลัง commit เท่านั้น — เช็ก ref ทั้ง 6 คอลัมน์ก่อนลบ (ไฟล์ที่ยังถูกอ้างถึงจะไม่ถูกลบ)
  const oldUploads: string[] = [];
  if (coverUploaded && existing.cover_url && existing.cover_url !== cover) oldUploads.push(existing.cover_url);
  if ((videoFile || videoUrl) && existing.video_url && existing.video_url !== video) oldUploads.push(existing.video_url);
  await deleteUploadsIfUnreferenced(oldUploads);

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/p/${slug}`);
  revalidatePath(`/u/${user.username}`);
  redirect(`/p/${slug}`);
}

export async function deleteProjectActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");
  const slug = String(formData.get("slug") ?? "");

  if (!(await allowAttempt("prove-password", user.id, "-", PROVE_PASSWORD))) redirect(`/p/${slug}?error=slowpass`);
  let uploadUrls: string[] = [];
  await transaction(async tx => {
    if (!await proveCurrentPassword(tx, user.id, String(formData.get("password") ?? ""))) redirect(`/p/${slug}?error=wrongpass`);
    const proj = await tx
      .prepare("SELECT id, cover_url, video_url, gallery FROM projects WHERE slug = ? AND author_id = ?")
      .get<{ id: string; cover_url: string; video_url: string; gallery: string | null }>(slug, user.id);
    if (!proj) return;
    uploadUrls = [proj.cover_url || "", proj.video_url || "", ...galleryUrls(proj.gallery)];
    // ลบแถวลูกที่อ้างโปรเจคนี้ก่อน (FK ใน DB จริงเป็น NO ACTION) — เรียงลูกก่อนแม่
    await tx.prepare(
      `DELETE FROM game_votes
       WHERE game_id IN (SELECT id FROM games WHERE project_id = ?)
          OR entry_id IN (SELECT id FROM game_entries WHERE project_id = ?)`,
    ).run(proj.id, proj.id);
    await tx.prepare(
      "DELETE FROM game_plays WHERE game_id IN (SELECT id FROM games WHERE project_id = ?)",
    ).run(proj.id);
    await tx.prepare("DELETE FROM game_entries WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM games WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM comments WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM likes WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM forks WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM project_links WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM reports WHERE target_type = 'project' AND target_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM projects WHERE slug = ? AND author_id = ?").run(slug, user.id);
  });

  // ลบไฟล์หลัง commit เท่านั้น — ผ่าน ref check 6 คอลัมน์ (ไฟล์ที่ถูกแถวอื่นอ้างถึงจะไม่ถูกลบ)
  await deleteUploadsIfUnreferenced(uploadUrls);

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/u/${user.username}`);
  redirect(`/u/${user.username}`);
}

/**
 * นับยอดเข้าชม/เล่น แบบกันปั๊ม (1 ครั้งต่อโปรเจค ต่อผู้ชม ต่อวันตามเวลาไทย):
 * - เจ้าของโปรเจคและบัญชีที่ถูกระงับไม่ถูกนับ
 * - โปรเจคต้องได้รับการอนุมัติแล้วและผู้ชมต้องมีสิทธิ์มองเห็นจริง (กันยิงสุ่ม slug โปรเจคส่วนตัว/รอตรวจ)
 * - ผู้เยี่ยมชมที่ไม่ได้ล็อกอิน: ต้องมีคุกกี้ sila_vid ที่เซ็น HMAC จากตอนเปิดหน้า GET ก่อนเท่านั้น
 *   (ไม่สร้างคุกกี้ใหม่ใน POST เพื่อสกัดสคริปต์/curl ที่ไม่ถือคุกกี้หรือปลอมคุกกี้)
 * - กันนับซ้ำด้วย PK (project_id, viewer_key, kind, day) + INSERT ... ON CONFLICT DO NOTHING:
 *   ใช้จำนวนแถวที่ insert ได้จริง (`changes`) ตัดสินใน transaction เดียวกับ UPDATE ยอด → atomic กัน race ขนาน
 * - ไม่ผูก IP เข้า dedupe รายคน เพื่อไม่ให้ผู้ใช้หลายคนใน Wi-Fi/CGNAT เดียวกันบล็อกกันเอง
 * - PING_IP ใช้เป็นเพดานกันกวาดสูง (300/ชม./IP) และเรียกเฉพาะเมื่อยังไม่เคยนับวันนี้ (refresh ซ้ำไม่เผาโควตา)
 */

async function pingOnce(slug: string, kind: "view" | "play") {
  const cleanSlug = String(slug ?? "").trim();
  if (!cleanSlug || cleanSlug.length > 100) return;

  const user = await getCurrentUser();
  if (user?.banned) return;

  let viewerKey = "";
  if (user) {
    viewerKey = `u:${user.id}`;
  } else {
    const store = await cookies();
    const verified = verifySignedVisitorId(store.get(VISITOR_COOKIE)?.value);
    if (!verified) return;
    viewerKey = `c:${verified.id}`;
  }

  const proj = await db
    .prepare(
      `SELECT p.id, p.author_id
       FROM projects p
       JOIN users u ON u.id = p.author_id
       WHERE p.slug = ?
         AND coalesce(p.moderation_status, 'approved') = 'approved'
         AND coalesce(u.banned, 0) = 0
         AND (
           u.visibility = 'public'
           OR (?::text IS NOT NULL AND u.visibility = 'followers' AND EXISTS (
             SELECT 1 FROM follows f WHERE f.following_id = u.id AND f.follower_id = ?::text
           ))
         )`,
    )
    .get<{ id: string; author_id: string }>(cleanSlug, user?.id ?? null, user?.id ?? null);
  if (!proj) return;
  if (user && user.id === proj.author_id) return;

  const day = bangkokDayKey();
  const col = kind === "view" ? "views" : "plays";

  // Pre-check อ่าน PK แบบ read-only: คนกด refresh ซ้ำจะไม่เสียโควตา PING_IP
  // (ตัวกันซ้ำที่แท้จริงและ atomic อยู่ที่ INSERT ... ON CONFLICT DO NOTHING ด้านล่าง)
  const already = await db
    .prepare(
      `SELECT 1 AS x FROM project_ping_dedupes
       WHERE project_id = ? AND viewer_key = ? AND kind = ? AND day = ? LIMIT 1`,
    )
    .get(proj.id, viewerKey, kind, day);
  if (already) return;

  // หมายเหตุ: เรียก allowAttempt นอก transaction เพราะข้างในเปิด transaction ของตัวเอง (กัน nested pool connection)
  const ip = await requestIp();
  if (!(await allowAttempt("project-ping", kind, ip, PING_IP))) return;

  await transaction(async (tx) => {
    const ins = await tx
      .prepare(
        `INSERT INTO project_ping_dedupes (project_id, viewer_key, kind, day)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      )
      .run(proj.id, viewerKey, kind, day);
    // ถ้าอีก request พร้อมกันชิง insert สำเร็จก่อน changes จะเป็น 0 → ไม่เพิ่มยอดซ้ำเด็ดขาด
    if (!ins.changes) return;
    await tx
      .prepare(`UPDATE projects SET ${col} = COALESCE(${col}, 0) + 1 WHERE id = ?`)
      .run(proj.id);
  });
}

export async function pingProjectViewActionImpl(slug: string) {
  await pingOnce(slug, "view");
}

export async function pingProjectPlayActionImpl(slug: string) {
  await pingOnce(slug, "play");
}
