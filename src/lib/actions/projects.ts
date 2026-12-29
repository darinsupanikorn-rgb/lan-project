import "../server-only";
import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, now, transaction, uid } from "@/lib/db";
import { hasIllegalGuaranteeClaim, isUploadFilePath, isValidProjectUrl } from "@/lib/links";
import { cleanUgcText } from "@/lib/sanitize";
import { getCurrentUser, proveCurrentPassword } from "@/lib/session";
import { deleteUploadsIfUnreferenced, galleryUrls } from "@/lib/upload-refs";
import { claimUploaded, saveUpload } from "./uploads";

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

export async function createProjectImpl(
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
    title,
    tagline,
    description,
    problem,
    category,
    status,
    gradient,
    liveUrl,
    repoUrl,
    videoUrl,
    tech: String(formData.get("tech") ?? ""),
  };
  if (!isValidProjectUrl(liveUrl) || !isValidProjectUrl(repoUrl) || !isValidProjectUrl(videoUrl)) {
    return { error: "url", values };
  }
  if (isUploadFilePath(videoUrl)) {
    return { error: "videourl", values };
  }
  if (hasIllegalGuaranteeClaim(title, tagline, description, problem, category)) {
    return { error: "claim", values };
  }
  if (!title || !tagline) return { error: "missing", values };
  if (!description) return { error: "desc", values };

  const coverFile = formData.get("cover");
  const videoFileInput = formData.get("video");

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

  let cover = coverClaimed;
  if (!cover) {
    cover = await saveUpload(coverFile, "image");
    if (cover) newUploads.push(cover);
  }
  if (coverFile instanceof File && coverFile.size > 0 && !cover) {
    await deleteUploadsIfUnreferenced(newUploads);
    return { error: "cover", values };
  }

  let videoFile = videoClaimed;
  if (!videoFile) {
    videoFile = await saveUpload(videoFileInput, "video");
    if (videoFile) newUploads.push(videoFile);
  }
  if (videoFileInput instanceof File && videoFileInput.size > 0 && !videoFile) {
    await deleteUploadsIfUnreferenced(newUploads);
    return { error: "video", values };
  }

  const video = videoFile || videoUrl;

  let slug = "";
  try {
    await transaction(async (tx) => {
      slug = slugify(title);
      let clash = await tx.prepare("SELECT 1 AS x FROM projects WHERE slug = ?").get(slug);
      while (clash) {
        slug = `${slugify(title)}-${uid().slice(0, 6)}`;
        clash = await tx.prepare("SELECT 1 AS x FROM projects WHERE slug = ?").get(slug);
      }

      const id = uid();
      const ts = now();

      await tx
        .prepare(
          `INSERT INTO projects (id, slug, author_id, title, tagline, description, problem, category,
            status, free, emoji, gradient, published_at, updated_at, pinned, tech, features,
            cover_url, video_url, gallery, moderation_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?, ?, 0, ?, '[]', ?, ?, '[]', 'pending')`,
        )
        .run(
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
    await deleteUploadsIfUnreferenced(newUploads);
    throw err;
  }

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/u/${user.username}`);
  redirect(`/p/${slug}`);
}

export async function updateProjectImpl(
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
      id: string;
      slug: string;
      author_id: string;
      title: string;
      tagline: string;
      description: string | null;
      problem: string | null;
      category: string | null;
      cover_url: string;
      video_url: string;
      moderation_status: string | null;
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
    title,
    tagline,
    description,
    problem,
    category,
    status,
    gradient,
    liveUrl,
    repoUrl,
    videoUrl,
    tech: String(formData.get("tech") ?? ""),
  };
  if (!isValidProjectUrl(liveUrl) || !isValidProjectUrl(repoUrl) || !isValidProjectUrl(videoUrl)) {
    return { error: "url", values };
  }
  if (isUploadFilePath(videoUrl)) {
    return { error: "videourl", values };
  }
  if (hasIllegalGuaranteeClaim(title, tagline, description, problem, category)) {
    return { error: "claim", values };
  }
  if (!title || !tagline) return { error: "missing", values };
  if (!description) return { error: "desc", values };

  const coverFile = formData.get("cover");
  const videoFileInput = formData.get("video");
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

  let coverUploaded = coverClaimed;
  if (!coverUploaded && coverFile instanceof File && coverFile.size > 0) {
    coverUploaded = await saveUpload(coverFile, "image");
    if (coverUploaded) newUploads.push(coverUploaded);
    else {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "cover", values };
    }
  }
  let videoFile = videoClaimed;
  if (!videoFile && videoFileInput instanceof File && videoFileInput.size > 0) {
    videoFile = await saveUpload(videoFileInput, "video");
    if (videoFile) newUploads.push(videoFile);
    else {
      await deleteUploadsIfUnreferenced(newUploads);
      return { error: "video", values };
    }
  }

  const cover = coverUploaded || existing.cover_url || "";
  const video = videoFile || videoUrl || existing.video_url || "";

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
      await tx
        .prepare(
          `UPDATE projects SET title = ?, tagline = ?, description = ?, problem = ?, category = ?,
             status = ?, gradient = ?, tech = ?, cover_url = ?, video_url = ?, updated_at = ?, moderation_status = ?
           WHERE id = ? AND author_id = ?`,
        )
        .run(
          title,
          tagline,
          description,
          problem,
          category,
          status,
          gradient,
          JSON.stringify(tech),
          cover,
          video,
          now(),
          moderationStatus,
          existing.id,
          user.id,
        );

      await tx.prepare("DELETE FROM project_links WHERE project_id = ?").run(existing.id);
      const linkStmt = tx.prepare(
        "INSERT INTO project_links (project_id, kind, label, href) VALUES (?, ?, ?, ?)",
      );
      if (liveUrl) await linkStmt.run(existing.id, "live", "เปิดเว็บไซต์ ↗", liveUrl);
      if (repoUrl) await linkStmt.run(existing.id, "repo", "ดูโค้ด ↗", repoUrl);
    });
  } catch (err) {
    await deleteUploadsIfUnreferenced(newUploads);
    throw err;
  }

  const oldUploads: string[] = [];
  if (coverUploaded && existing.cover_url && existing.cover_url !== cover) {
    oldUploads.push(existing.cover_url);
  }
  if ((videoFile || videoUrl) && existing.video_url && existing.video_url !== video) {
    oldUploads.push(existing.video_url);
  }
  await deleteUploadsIfUnreferenced(oldUploads);

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/p/${slug}`);
  revalidatePath(`/u/${user.username}`);
  redirect(`/p/${slug}`);
}

export async function deleteProjectImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");
  const slug = String(formData.get("slug") ?? "");

  let uploadUrls: string[] = [];
  await transaction(async (tx) => {
    if (!(await proveCurrentPassword(tx, user.id, String(formData.get("password") ?? "")))) {
      redirect(`/p/${slug}?error=wrongpass`);
    }
    const proj = await tx
      .prepare("SELECT id, cover_url, video_url, gallery FROM projects WHERE slug = ? AND author_id = ?")
      .get<{ id: string; cover_url: string; video_url: string; gallery: string | null }>(
        slug,
        user.id,
      );
    if (!proj) return;
    uploadUrls = [proj.cover_url || "", proj.video_url || "", ...galleryUrls(proj.gallery)];
    await tx
      .prepare(
        `DELETE FROM game_votes
         WHERE game_id IN (SELECT id FROM games WHERE project_id = ?)
            OR entry_id IN (SELECT id FROM game_entries WHERE project_id = ?)`,
      )
      .run(proj.id, proj.id);
    await tx
      .prepare("DELETE FROM game_plays WHERE game_id IN (SELECT id FROM games WHERE project_id = ?)")
      .run(proj.id);
    await tx.prepare("DELETE FROM game_entries WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM games WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM comments WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM likes WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM forks WHERE project_id = ?").run(proj.id);
    await tx.prepare("DELETE FROM project_links WHERE project_id = ?").run(proj.id);
    await tx
      .prepare("DELETE FROM reports WHERE target_type = 'project' AND target_id = ?")
      .run(proj.id);
    await tx.prepare("DELETE FROM projects WHERE slug = ? AND author_id = ?").run(slug, user.id);
  });

  await deleteUploadsIfUnreferenced(uploadUrls);

  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  revalidatePath(`/u/${user.username}`);
  redirect(`/u/${user.username}`);
}

async function viewerKey(): Promise<string> {
  const store = await cookies();
  let vid = store.get("sila_vid")?.value;
  if (!vid || !/^[a-f0-9-]{20,}$/.test(vid)) {
    vid = uid();
    store.set("sila_vid", vid, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return vid;
}

async function pingOnce(slug: string, kind: "view" | "play") {
  const proj = await db
    .prepare("SELECT id, author_id FROM projects WHERE slug = ?")
    .get<{ id: string; author_id: string }>(slug);
  if (!proj) return;

  const user = await getCurrentUser();
  if (user && user.id === proj.author_id) return;

  const key = user ? `u:${user.id}` : `a:${await viewerKey()}`;
  const day = new Date().toISOString().slice(0, 10);

  const ins = await db
    .prepare(
      `INSERT INTO project_ping_dedupes (project_id, viewer_key, kind, day)
       VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    )
    .run(proj.id, key, kind, day);
  if (!ins.changes) return;

  const col = kind === "view" ? "views" : "plays";
  await db
    .prepare(`UPDATE projects SET ${col} = COALESCE(${col}, 0) + 1 WHERE id = ?`)
    .run(proj.id);
}

export async function pingProjectViewImpl(slug: string) {
  await pingOnce(slug, "view");
}

export async function pingProjectPlayImpl(slug: string) {
  await pingOnce(slug, "play");
}
