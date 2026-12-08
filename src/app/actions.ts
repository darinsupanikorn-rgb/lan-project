"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, uid } from "@/lib/db";
import { ensureCurrentGame, isBlocked } from "@/lib/queries";
import { clearSession, getCurrentUser, setSession } from "@/lib/session";

/* ---------------- auth ---------------- */

export async function loginAction(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  const next = String(formData.get("next") ?? "");
  if (!userId) return;

  const account = await db
    .prepare("SELECT banned FROM users WHERE id = ?")
    .get<{ banned: number }>(userId);
  if (account?.banned === 1) redirect("/login?banned=1");

  await setSession(userId);

  if (next && next.startsWith("/")) redirect(next);

  // ผู้ใช้ใหม่ → ถามข้อมูลสั้น ๆ ก่อน
  const ob = await db
    .prepare("SELECT done FROM onboarding WHERE user_id = ?")
    .get<{ done: number }>(userId);
  redirect(ob?.done === 1 ? "/" : "/welcome");
}

/* ---------------- แบบสอบถามตอนเข้าแอป ---------------- */

export async function saveOnboardingAction(formData: FormData) {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/welcome");
  if (me.banned) redirect("/login?banned=1");

  const ageRaw = Number(formData.get("age") ?? 0);
  const age = Number.isFinite(ageRaw) ? Math.min(120, Math.max(0, Math.round(ageRaw))) : 0;

  const audienceRaw = String(formData.get("audience") ?? "other");
  const audience = ["student", "working", "freelance", "other"].includes(audienceRaw)
    ? audienceRaw
    : "other";

  const studyLevel = String(formData.get("studyLevel") ?? "").slice(0, 20);
  const interests = formData.getAll("interests").map(String).filter(Boolean).slice(0, 9);
  const workStyle = formData.getAll("style").map(String).filter(Boolean).slice(0, 6);
  const ts = now();

  await db
    .prepare(
      `INSERT INTO onboarding (user_id, age, audience, study_level, interests, work_style, done, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         age = excluded.age,
         audience = excluded.audience,
         study_level = excluded.study_level,
         interests = excluded.interests,
         work_style = excluded.work_style,
         done = 1,
         updated_at = excluded.updated_at`,
    )
    .run(
      me.id,
      age,
      audience,
      studyLevel,
      JSON.stringify(interests),
      JSON.stringify(workStyle),
      ts,
      ts,
    );

  revalidatePath("/");
  redirect("/");
}

export async function logoutAction() {
  await clearSession();
  redirect("/");
}

/* ---------------- likes ---------------- */

export async function toggleLikeAction(projectId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");

  const existing = await db
    .prepare("SELECT 1 AS x FROM likes WHERE user_id = ? AND project_id = ?")
    .get(user.id, projectId);

  if (existing) {
    await db.prepare("DELETE FROM likes WHERE user_id = ? AND project_id = ?").run(user.id, projectId);
  } else {
    await db.prepare("INSERT INTO likes (user_id, project_id, created_at) VALUES (?, ?, ?)").run(
      user.id,
      projectId,
      now(),
    );
  }

  revalidatePath(`/p/${slug}`);
  revalidatePath("/");
  revalidatePath("/saved");
}

/* ---------------- forks ---------------- */

export async function toggleForkAction(projectId: string, slug: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");

  const existing = await db
    .prepare("SELECT 1 AS x FROM forks WHERE user_id = ? AND project_id = ?")
    .get(user.id, projectId);

  if (existing) {
    await db.prepare("DELETE FROM forks WHERE user_id = ? AND project_id = ?").run(user.id, projectId);
  } else {
    await db.prepare("INSERT INTO forks (user_id, project_id, created_at) VALUES (?, ?, ?)").run(
      user.id,
      projectId,
      now(),
    );
  }

  revalidatePath(`/p/${slug}`);
  revalidatePath(`/u/${user.username}`);
  revalidatePath("/");
}

/* ---------------- ผู้ช่วย AI (แชทเก็บประวัติ) ---------------- */

export async function askAiAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/ai");
  if (user.banned) redirect("/login?banned=1");

  const q = String(formData.get("q") ?? "").trim().slice(0, 500);
  if (!q) return;

  const { assist } = await import("@/lib/ai");
  const ts = new Date().toISOString();

  await db.prepare(
    "INSERT INTO ai_messages (id, user_id, role, body, meta, created_at) VALUES (?, ?, 'user', ?, '{}', ?)",
  ).run(uid(), user.id, q, ts);

  const reply = await assist(q, user.id);
  const meta = JSON.stringify({
    href: reply.href,
    hrefLabel: reply.hrefLabel,
    projects: reply.projects.map((p) => p.slug),
    options: reply.options,
  });

  await db.prepare(
    "INSERT INTO ai_messages (id, user_id, role, body, meta, created_at) VALUES (?, ?, 'bot', ?, ?, ?)",
  ).run(uid(), user.id, reply.text, meta, new Date(Date.now() + 1).toISOString());

  revalidatePath("/ai");
  redirect("/ai#latest");
}

export async function clearAiAction() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("DELETE FROM ai_messages WHERE user_id = ?").run(user.id);
  revalidatePath("/ai");
}

/* ---------------- มินิเกมประจำสัปดาห์ ---------------- */

/**
 * บันทึกผลการเล่นในโปรเจคเกมที่ถูกสุ่มสัปดาห์นี้
 * - ชนะสะสม (บวกเพิ่ม)
 * - คะแนนเก็บค่าสูงสุด
 */
export async function submitGameResultAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/game");
  if (user.banned) redirect("/login?banned=1");

  const win = formData.get("win") ? 1 : 0;
  const scoreRaw = Number(formData.get("score") ?? 0);
  const score = Number.isFinite(scoreRaw)
    ? Math.min(999999, Math.max(0, Math.round(scoreRaw)))
    : 0;
  const note = String(formData.get("note") ?? "").trim().slice(0, 80);

  if (!win && !score && !note) redirect("/game?error=empty");

  const game = await ensureCurrentGame();
  if (!game) redirect("/game");
  const ts = now();

  await db.prepare(
    `INSERT INTO game_plays (game_id, user_id, wins, score, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(game_id, user_id) DO UPDATE SET
       wins = game_plays.wins + excluded.wins,
       score = GREATEST(game_plays.score, excluded.score),
       note = CASE
         WHEN excluded.wins > 0 OR excluded.score > game_plays.score THEN excluded.note
         ELSE game_plays.note
       END,
       updated_at = excluded.updated_at`,
  ).run(game.id, user.id, win, score, note, ts, ts);

  revalidatePath("/game");
  revalidatePath("/");
  redirect("/game?saved=1");
}

/* ---------------- comments ---------------- */

export async function addCommentAction(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  const parentId = String(formData.get("parentId") ?? "") || null;

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}`);
  if (user.banned) redirect("/login?banned=1");
  if (!body || !projectId) return;

  await db.prepare(
    "INSERT INTO comments (id, project_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(uid(), projectId, user.id, parentId, body.slice(0, 2000), now());

  revalidatePath(`/p/${slug}`);
  revalidatePath("/notifications");
}

/* ---------------- follows ---------------- */

export async function toggleFollowAction(username: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${username}`);
  if (user.banned) redirect("/login?banned=1");

  // ใช้ id เป็นหลัก เพื่อให้เปลี่ยนชื่อผู้ใช้ได้โดยไม่พัง
  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(username) as { id: string } | undefined;
  if (!target || target.id === user.id) return;

  const exists = await db
    .prepare("SELECT 1 AS x FROM follows WHERE follower_id = ? AND following_id = ?")
    .get(user.id, target.id);

  if (exists) {
    await db.prepare("DELETE FROM follows WHERE follower_id = ? AND following_id = ?").run(
      user.id,
      target.id,
    );
  } else {
    await db.prepare("INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)").run(
      user.id,
      target.id,
      now(),
    );
  }

  revalidatePath(`/u/${username}`);
  revalidatePath("/notifications");
}

/* ---------------- profile ---------------- */

export async function updateProfileAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  const bio = String(formData.get("bio") ?? "").trim().slice(0, 400);
  const skills = String(formData.get("skills") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);
  const website = String(formData.get("website") ?? "").trim().slice(0, 200);

  const links = website ? [{ label: website, href: website }] : [];

  await db.prepare(
    "UPDATE users SET name = ?, bio = ?, skills = ?, links = ? WHERE id = ?",
  ).run(name || user.name, bio, JSON.stringify(skills), JSON.stringify(links), user.id);

  revalidatePath(`/u/${user.username}`);
  revalidatePath("/settings");
  redirect(`/u/${user.username}`);
}


/* ---------------- ให้ดาวโปรไฟล์ ---------------- */

export async function rateProfileAction(targetUsername: string, stars: number) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/u/${targetUsername}`);
  if (user.banned) redirect("/login?banned=1");
  if (user.username === targetUsername) return;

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

/* ---------------- uploads ---------------- */

const MAX_IMAGE = 4 * 1024 * 1024; // 4 MB
const MAX_VIDEO = 12 * 1024 * 1024; // 12 MB

const IMAGE_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
};

async function saveUpload(file: unknown, kind: "image" | "video"): Promise<string> {
  if (!file || typeof file === "string") return "";
  const f = file as File;
  if (!f.size) return "";

  const map = kind === "image" ? IMAGE_TYPES : VIDEO_TYPES;
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  const ext = map[f.type];
  if (!ext || f.size > max) return "";

  const dir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const name = `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  const buf = Buffer.from(await f.arrayBuffer());
  fs.writeFileSync(path.join(dir, name), buf);

  return `/uploads/${name}`;
}

/* ---------------- projects ---------------- */

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `project-${Date.now().toString(36)}`;
}

export async function createProjectAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/new");
  if (user.banned) redirect("/login?banned=1");

  const title = String(formData.get("title") ?? "").trim().slice(0, 80);
  const tagline = String(formData.get("tagline") ?? "").trim().slice(0, 160);
  const description = String(formData.get("description") ?? "").trim().slice(0, 2000);
  const problem = String(formData.get("problem") ?? "").trim().slice(0, 400);
  const category =
    String(formData.get("category") ?? "").trim().slice(0, 40) || "เครื่องมือ";
  const status = String(formData.get("status") ?? "live");
  const liveUrl = String(formData.get("liveUrl") ?? "").trim();
  const repoUrl = String(formData.get("repoUrl") ?? "").trim();
  const tech = String(formData.get("tech") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const gradient = String(formData.get("gradient") ?? "g1");
  const videoUrl = String(formData.get("videoUrl") ?? "").trim().slice(0, 400);

  const coverFile = formData.get("cover");
  const videoFileInput = formData.get("video");

  const cover = await saveUpload(coverFile, "image");
  const videoFile = await saveUpload(videoFileInput, "video");

  const coverRejected =
    coverFile instanceof File && coverFile.size > 0 && !cover;
  const videoRejected =
    videoFileInput instanceof File && videoFileInput.size > 0 && !videoFile;

  if (coverRejected) redirect("/new?error=cover");
  if (videoRejected) redirect("/new?error=video");

  const video = videoFile || videoUrl;

  if (!title || !tagline) redirect("/new?error=missing");

  let slug = slugify(title);
  const clash = await db.prepare("SELECT 1 AS x FROM projects WHERE slug = ?").get(slug);
  if (clash) slug = `${slug}-${Date.now().toString(36)}`;

  const id = uid();
  const ts = now();

  await db.prepare(
    `INSERT INTO projects (id, slug, author_id, title, tagline, description, problem, category,
      status, free, emoji, gradient, published_at, updated_at, pinned, tech, features,
      cover_url, video_url, gallery)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?, ?, 0, ?, '[]', ?, ?, '[]')`,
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

  const linkStmt = await db.prepare(
    "INSERT INTO project_links (project_id, kind, label, href) VALUES (?, ?, ?, ?)",
  );
  if (liveUrl) await linkStmt.run(id, "live", "เปิดเว็บไซต์ ↗", liveUrl);
  if (repoUrl) await linkStmt.run(id, "repo", "ดูโค้ด ↗", repoUrl);

  revalidatePath("/");
  revalidatePath(`/u/${user.username}`);
  redirect(`/p/${slug}`);
}

export async function deleteProjectAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");
  const slug = String(formData.get("slug") ?? "");

  await db.prepare("DELETE FROM projects WHERE slug = ? AND author_id = ?").run(slug, user.id);

  revalidatePath("/");
  revalidatePath(`/u/${user.username}`);
  redirect(`/u/${user.username}`);
}

/* ---------------- chat ---------------- */

export async function sendMessageAction(formData: FormData) {
  const user = await getCurrentUser();
  const to = String(formData.get("to") ?? "");
  const body = String(formData.get("body") ?? "").trim();

  if (!user) redirect(`/login?next=/chat/${to}`);
  if (user.banned) return;
  if (!body || !to) return;

  // ใช้ id ของผู้รับ (ไม่ใช่ username) เพื่อรองรับการเปลี่ยนชื่อผู้ใช้
  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get(to) as { id: string } | undefined;
  if (!target || target.id === user.id) return;
  if (await isBlocked(user.id, target.id)) return;

  await db.prepare("INSERT INTO messages (id, from_id, to_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(
    uid(),
    user.id,
    target.id,
    body.slice(0, 1000),
    now(),
  );

  revalidatePath(`/chat/${to}`);
  revalidatePath("/chat");
}

/* ---------------- settings ---------------- */

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pw, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(pw: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const test = scryptSync(pw, salt, 64);
  const orig = Buffer.from(hash, "hex");
  return test.length === orig.length && timingSafeEqual(test, orig);
}

const AVATAR_PAIRS: Record<string, [string, string]> = {
  blue: ["#4b8ef8", "#0f9d58"],
  teal: ["#12a8a0", "#1a6ef5"],
  green: ["#0f9d58", "#38a3f2"],
  violet: ["#1a6ef5", "#8b5cf6"],
  amber: ["#e0a33a", "#c2410c"],
  slate: ["#64748b", "#1e293b"],
};

export async function updateProfileSettingsAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const name = String(formData.get("name") ?? "").trim().slice(0, 60);
  const bio = String(formData.get("bio") ?? "").trim().slice(0, 400);
  const email = String(formData.get("email") ?? "").trim().slice(0, 120);
  const phone = String(formData.get("phone") ?? "").trim().slice(0, 30);
  const skills = String(formData.get("skills") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);
  const website = String(formData.get("website") ?? "").trim().slice(0, 200);
  const avatarKey = String(formData.get("avatar") ?? "blue");
  const pair = AVATAR_PAIRS[avatarKey] ?? AVATAR_PAIRS.blue;

  const roleRaw = String(formData.get("role") ?? "both");
  const role = ["viewer", "developer", "both"].includes(roleRaw) ? roleRaw : "both";
  const track = String(formData.get("track") ?? "").trim().slice(0, 40);
  const ageRaw = Number(formData.get("age") ?? 0);
  const age = Number.isFinite(ageRaw) ? Math.min(100, Math.max(0, Math.round(ageRaw))) : 0;

  // รูปโปรไฟล์: อัปโหลดใหม่ > ลบรูป > คงรูปเดิม
  const avatarFile = formData.get("avatarFile");
  const uploaded = await saveUpload(avatarFile, "image");
  if (avatarFile instanceof File && avatarFile.size > 0 && !uploaded) {
    redirect("/settings?error=avatar");
  }
  const removeAvatar = formData.get("removeAvatar") ? true : false;
  const avatarUrl = uploaded || (removeAvatar ? "" : user.avatarUrl);

  // รูปหน้าปก: อัปโหลดใหม่ > ลบรูป > คงรูปเดิม
  const coverFile = formData.get("coverFile");
  const coverUploaded = await saveUpload(coverFile, "image");
  if (coverFile instanceof File && coverFile.size > 0 && !coverUploaded) {
    redirect("/settings?error=avatar");
  }
  const removeCover = formData.get("removeCover") ? true : false;
  const coverUrl = coverUploaded || (removeCover ? "" : user.coverUrl);

  // ชื่อผู้ใช้: เปลี่ยนได้ 1 ครั้งใน 30 วัน
  const usernameRaw = String(formData.get("username") ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  let username = user.username;
  let usernameChangedAt = user.usernameChangedAt;

  if (usernameRaw && usernameRaw !== user.username) {
    if (!/^[a-z0-9_]{3,24}$/.test(usernameRaw)) {
      redirect("/settings?error=username_format");
    }

    const last = user.usernameChangedAt ? new Date(user.usernameChangedAt).getTime() : 0;
    if (last && Date.now() - last < 30 * 24 * 60 * 60 * 1000) {
      redirect("/settings?error=username_cooldown");
    }

    const clash = await db
      .prepare("SELECT 1 AS x FROM users WHERE username = ? AND id <> ?")
      .get(usernameRaw, user.id);
    if (clash) redirect("/settings?error=username_taken");

    username = usernameRaw;
    usernameChangedAt = now();
  }

  await db.prepare(
    `UPDATE users SET name = ?, bio = ?, email = ?, phone = ?, skills = ?, links = ?,
       avatar_a = ?, avatar_b = ?, role = ?, track = ?, age = ?, avatar_url = ?, cover_url = ?,
       username = ?, username_changed_at = ?
     WHERE id = ?`,
  ).run(
    name || user.name,
    bio,
    email,
    phone,
    JSON.stringify(skills),
    JSON.stringify(website ? [{ label: website, href: website }] : []),
    pair[0],
    pair[1],
    role,
    track,
    age,
    avatarUrl,
    coverUrl,
    username,
    usernameChangedAt,
    user.id,
  );

  revalidatePath("/settings");
  revalidatePath(`/u/${username}`);
  redirect("/settings?saved=profile");
}

export async function updatePasswordAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next.length < 6) redirect("/settings?error=short");
  if (next !== confirm) redirect("/settings?error=mismatch");

  const row = await db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as
    | { password_hash: string | null }
    | undefined;
  const stored = row?.password_hash ?? "";

  if (stored && !verifyPassword(current, stored)) {
    redirect("/settings?error=wrongpass");
  }

  await db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
    hashPassword(next),
    user.id,
  );

  revalidatePath("/settings");
  redirect("/settings?saved=password");
}

export async function updateSecurityAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const google = formData.get("google") ? 1 : 0;

  // LINE / 2FA ถูกเอาออกจากหน้าตั้งค่าแล้ว — อัปเดตเฉพาะ Google
  await db.prepare("UPDATE users SET social_google = ? WHERE id = ?").run(google, user.id);

  revalidatePath("/settings");
  redirect("/settings?saved=security");
}

export async function updateNotificationsAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  await db.prepare("UPDATE users SET notify_email = ?, notify_system = ?, notify_app = ? WHERE id = ?").run(
    formData.get("email") ? 1 : 0,
    formData.get("system") ? 1 : 0,
    formData.get("app") ? 1 : 0,
    user.id,
  );

  revalidatePath("/settings");
  redirect("/settings?saved=notifications");
}

export async function updateAppearanceAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const theme = String(formData.get("theme") ?? "system");
  const lang = String(formData.get("lang") ?? "th");
  const timezone = String(formData.get("timezone") ?? "Asia/Bangkok");

  await db.prepare("UPDATE users SET theme = ?, lang = ?, timezone = ? WHERE id = ?").run(
    theme === "dark" || theme === "light" ? theme : "system",
    lang === "en" ? "en" : "th",
    timezone,
    user.id,
  );

  revalidatePath("/settings");
  revalidatePath("/");
  redirect("/settings?saved=appearance");
}

export async function updatePrivacyAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const visibility = String(formData.get("visibility") ?? "public");
  const cookies = formData.get("cookies") ? 1 : 0;

  await db.prepare("UPDATE users SET visibility = ?, cookies_ok = ? WHERE id = ?").run(
    ["public", "followers", "private"].includes(visibility) ? visibility : "public",
    cookies,
    user.id,
  );

  revalidatePath("/settings");
  revalidatePath(`/u/${user.username}`);
  redirect("/settings?saved=privacy");
}

export async function deleteAccountAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");

  const confirm = String(formData.get("confirm") ?? "");
  if (confirm !== user.username) redirect("/settings?error=confirm");

  const del = user.id;
  const myProjects = "SELECT id FROM projects WHERE author_id = ?";
  const myGames = `SELECT id FROM games WHERE project_id IN (${myProjects})`;
  const myEntries = "SELECT id FROM game_entries WHERE user_id = ?";

  // ลบข้อมูลที่ไม่ใช่ของเราแต่อ้างถึงโปรเจค/เกมของเราก่อน
  await db
    .prepare(
      `DELETE FROM game_votes
       WHERE voter_id = ? OR entry_id IN (${myEntries}) OR game_id IN (${myGames})`,
    )
    .run(del, del, del);
  await db
    .prepare(`DELETE FROM game_plays WHERE user_id = ? OR game_id IN (${myGames})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM game_entries WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db.prepare(`DELETE FROM games WHERE project_id IN (${myProjects})`).run(del);

  await db.prepare("DELETE FROM profile_ratings WHERE rater_id = ? OR target_id = ?").run(del, del);
  await db.prepare("DELETE FROM ai_messages WHERE user_id = ?").run(del);
  await db
    .prepare(`DELETE FROM forks WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM comments WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM likes WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await db
    .prepare(`DELETE FROM project_links WHERE project_id IN (${myProjects})`)
    .run(del);
  await db.prepare("DELETE FROM follows WHERE follower_id = ? OR following_id = ?").run(del, del);
  await db.prepare("DELETE FROM messages WHERE from_id = ? OR to_id = ?").run(del, del);
  await db.prepare("DELETE FROM reports WHERE reporter_id = ?").run(del);
  await db.prepare("DELETE FROM projects WHERE author_id = ?").run(del);
  await db.prepare("DELETE FROM users WHERE id = ?").run(del);

  await clearSession();
  revalidatePath("/");
  redirect("/");
}

export async function setThemePreferenceAction(theme: string) {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("UPDATE users SET theme = ? WHERE id = ?").run(
    theme === "dark" ? "dark" : "light",
    user.id,
  );
  revalidatePath("/settings");
}

/* ---------------- notifications / views / reports ---------------- */

export async function markNotificationsSeenAction() {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("UPDATE users SET notif_seen_at = ? WHERE id = ?").run(new Date().toISOString(), user.id);
  revalidatePath("/notifications");
  revalidatePath("/");
}

export async function pingProjectViewAction(slug: string) {
  await db.prepare("UPDATE projects SET views = COALESCE(views, 0) + 1 WHERE slug = ?").run(slug);
}

export async function createReportAction(formData: FormData) {
  const user = await getCurrentUser();
  const targetType = String(formData.get("targetType") ?? "project");
  const targetId = String(formData.get("targetId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 80);
  const detail = String(formData.get("detail") ?? "").trim().slice(0, 600);
  const slug = String(formData.get("slug") ?? "");

  if (!targetId || !reason) redirect(`/report/${slug}?error=missing`);

  await db.prepare(
    "INSERT INTO reports (id, target_type, target_id, reporter_id, reason, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(uid(), targetType, targetId, user?.id ?? null, reason, detail, now());

  redirect(`/report/${slug}?sent=1`);
}

/* ---------------- รายงาน / บล็อกผู้ใช้ ---------------- */

export async function reportUserAction(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/chat/${username}`);

  const reason = String(formData.get("reason") ?? "").trim().slice(0, 80);
  const detail = String(formData.get("detail") ?? "").trim().slice(0, 600);

  const target = await db
    .prepare("SELECT id, conduct FROM users WHERE username = ?")
    .get<{ id: string; conduct: number }>(username);

  if (!target || target.id === me.id || !reason) redirect(`/chat/${username}`);

  // หนึ่งคนรายงานได้ครั้งเดียว (กันสแปม)
  const dup = await db
    .prepare("SELECT 1 AS x FROM reports WHERE target_type = 'user' AND target_id = ? AND reporter_id = ?")
    .get(target.id, me.id);

  if (!dup) {
    await db
      .prepare(
        `INSERT INTO reports (id, target_type, target_id, reporter_id, reason, detail, status, created_at)
         VALUES (?, 'user', ?, ?, ?, ?, 'open', ?)`,
      )
      .run(uid(), target.id, me.id, reason, detail, now());

    // หักความประพฤติ 10 คะแนน · ต่ำกว่า 50 = แบน
    const next = Math.max(0, (target.conduct ?? 100) - 10);
    await db
      .prepare(
        "UPDATE users SET conduct = ?, banned = CASE WHEN ? < 50 THEN 1 ELSE banned END WHERE id = ?",
      )
      .run(next, next, target.id);
  }

  revalidatePath("/chat");
  redirect(`/chat/${username}?reported=1`);
}

export async function toggleBlockAction(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/chat/${username}`);

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) redirect(`/chat/${username}`);

  const exists = await db
    .prepare("SELECT 1 AS x FROM blocks WHERE blocker_id = ? AND blocked_id = ?")
    .get(me.id, target.id);

  if (exists) {
    await db
      .prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?")
      .run(me.id, target.id);
  } else {
    await db
      .prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)")
      .run(me.id, target.id, now());
  }

  revalidatePath("/chat");
  revalidatePath(`/chat/${username}`);
  redirect(`/chat/${username}`);
}

/* ---------------- รีวิวโปรไฟล์ ---------------- */

export async function saveProfileReviewAction(formData: FormData) {
  const me = await getCurrentUser();
  const username = String(formData.get("username") ?? "");
  if (!me) redirect(`/login?next=/u/${username}`);

  const target = await db
    .prepare("SELECT id FROM users WHERE username = ?")
    .get<{ id: string }>(username);
  if (!target || target.id === me.id) redirect(`/u/${username}`);

  const starsRaw = Number(formData.get("stars") ?? 5);
  const stars = Number.isFinite(starsRaw) ? Math.min(5, Math.max(1, Math.round(starsRaw))) : 5;
  const body = String(formData.get("body") ?? "").trim().slice(0, 400);

  await db
    .prepare(
      `INSERT INTO profile_reviews (id, target_id, author_id, stars, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (target_id, author_id) DO UPDATE SET
         stars = excluded.stars, body = excluded.body, created_at = excluded.created_at`,
    )
    .run(uid(), target.id, me.id, stars, body, now());

  revalidatePath(`/u/${username}`);
  redirect(`/u/${username}?tab=reviews`);
}
