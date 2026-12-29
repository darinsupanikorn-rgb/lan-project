import "../server-only";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction } from "@/lib/db";
import { isValidProjectUrl } from "@/lib/links";
import { cleanUgcText } from "@/lib/sanitize";
import { clearSession, getCurrentUser, hashPassword, proveCurrentPassword } from "@/lib/session";
import { deleteUploadsIfUnreferenced, galleryUrls } from "@/lib/upload-refs";
import { saveUpload } from "./uploads";

const AVATAR_PAIRS: Record<string, [string, string]> = {
  blue: ["#4b8ef8", "#0f9d58"],
  teal: ["#12a8a0", "#1a6ef5"],
  green: ["#0f9d58", "#38a3f2"],
  violet: ["#1a6ef5", "#8b5cf6"],
  amber: ["#e0a33a", "#c2410c"],
  slate: ["#64748b", "#1e293b"],
};

export async function updateProfileImpl(formData: FormData) {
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
    redirect("/settings?error=website#profile");
  }
  const website = websiteRaw;
  const links = website ? [{ label: website, href: website }] : [];

  await db
    .prepare("UPDATE users SET name = ?, bio = ?, skills = ?, links = ? WHERE id = ?")
    .run(name || user.name, bio, JSON.stringify(skills), JSON.stringify(links), user.id);

  revalidatePath(`/u/${user.username}`);
  revalidatePath("/settings");
  redirect(`/u/${user.username}`);
}

export async function updateProfileSettingsImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const name = cleanUgcText(formData.get("name"), 60, { singleLine: true });
  const bio = cleanUgcText(formData.get("bio"), 400);
  const emailRaw = cleanUgcText(formData.get("email"), 120, { singleLine: true });
  const phone = cleanUgcText(formData.get("phone"), 30, { singleLine: true });
  const skills = String(formData.get("skills") ?? "")
    .split(",")
    .map((s) => cleanUgcText(s, 30, { singleLine: true }))
    .filter(Boolean)
    .slice(0, 12);
  const websiteRaw = String(formData.get("website") ?? "").trim().slice(0, 200);
  const website = websiteRaw && isValidProjectUrl(websiteRaw) ? websiteRaw : "";
  const avatarKey = String(formData.get("avatar") ?? "blue");
  const pair = AVATAR_PAIRS[avatarKey] ?? AVATAR_PAIRS.blue;

  const roleRaw = String(formData.get("role") ?? "both");
  const role = ["viewer", "developer", "both"].includes(roleRaw) ? roleRaw : "both";
  const track = cleanUgcText(formData.get("track"), 40, { singleLine: true });
  const ageRaw = Number(formData.get("age") ?? 0);
  const age = Number.isFinite(ageRaw) ? Math.min(100, Math.max(0, Math.round(ageRaw))) : 0;

  const avatarFile = formData.get("avatarFile");
  const coverFile = formData.get("coverFile");
  const removeAvatar = Boolean(formData.get("removeAvatar"));
  const removeCover = Boolean(formData.get("removeCover"));

  const usernameRaw = String(formData.get("username") ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  let username = user.username;
  let usernameChangedAt = user.usernameChangedAt;

  if (usernameRaw && usernameRaw !== user.username) {
    if (!/^[a-z0-9_]{3,24}$/.test(usernameRaw)) {
      redirect("/settings?error=username_format#profile");
    }

    const last = user.usernameChangedAt ? new Date(user.usernameChangedAt).getTime() : 0;
    if (last && Date.now() - last < 30 * 24 * 60 * 60 * 1000) {
      redirect("/settings?error=username_cooldown#profile");
    }

    const clash = await db
      .prepare("SELECT 1 AS x FROM users WHERE lower(username) = lower(?) AND id <> ?")
      .get(usernameRaw, user.id);
    if (clash) redirect("/settings?error=username_taken#profile");

    username = usernameRaw;
    usernameChangedAt = now();
  }

  let safeEmail = user.email;
  if (!user.socialGoogle) {
    if (emailRaw === "") {
      safeEmail = "";
    } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      safeEmail = emailRaw;
    }
  }

  const newUploads: string[] = [];
  let uploadedAvatar = "";
  if (avatarFile instanceof File && avatarFile.size > 0) {
    uploadedAvatar = await saveUpload(avatarFile, "image");
    if (!uploadedAvatar) redirect("/settings?error=avatar#profile");
    newUploads.push(uploadedAvatar);
  }
  let uploadedCover = "";
  if (coverFile instanceof File && coverFile.size > 0) {
    uploadedCover = await saveUpload(coverFile, "image");
    if (!uploadedCover) {
      await deleteUploadsIfUnreferenced(newUploads);
      redirect("/settings?error=avatar#profile");
    }
    newUploads.push(uploadedCover);
  }

  let removedUploads: string[] = [];
  try {
    removedUploads = await transaction(async (tx) => {
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`user:${username}`);
      if (safeEmail) {
        await tx
          .prepare("SELECT pg_advisory_xact_lock(hashtext(?))")
          .get(`email:${safeEmail.toLowerCase()}`);
        const emailClash = await tx
          .prepare("SELECT 1 AS x FROM users WHERE email <> '' AND lower(email) = lower(?) AND id <> ?")
          .get(safeEmail, user.id);
        if (emailClash) {
          safeEmail = user.email;
        }
      }
      const userClash = await tx
        .prepare("SELECT 1 AS x FROM users WHERE lower(username) = lower(?) AND id <> ?")
        .get(username, user.id);
      if (userClash) redirect("/settings?error=username_taken#profile");

      const current = await tx
        .prepare("SELECT avatar_url, cover_url FROM users WHERE id = ? FOR UPDATE")
        .get<{ avatar_url: string | null; cover_url: string | null }>(user.id);
      const oldAvatar = (current?.avatar_url ?? "").trim();
      const oldCover = (current?.cover_url ?? "").trim();
      const avatarUrl = uploadedAvatar || (removeAvatar ? "" : oldAvatar);
      const coverUrl = uploadedCover || (removeCover ? "" : oldCover);

      await tx
        .prepare(
          `UPDATE users SET name = ?, bio = ?, email = ?, phone = ?, skills = ?, links = ?,
             avatar_a = ?, avatar_b = ?, role = ?, track = ?, age = ?, avatar_url = ?, cover_url = ?,
             username = ?, username_changed_at = ?
           WHERE id = ?`,
        )
        .run(
          name || user.name,
          bio,
          safeEmail,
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

      const toRemove: string[] = [];
      if (oldAvatar && oldAvatar !== avatarUrl) toRemove.push(oldAvatar);
      if (oldCover && oldCover !== coverUrl) toRemove.push(oldCover);
      return toRemove;
    });
  } catch (err) {
    await deleteUploadsIfUnreferenced(newUploads);
    const e = err as { code?: string; message?: string };
    if (e?.code === "23505" || /duplicate key|unique/i.test(e?.message ?? "")) {
      redirect("/settings?error=username_taken#profile");
    }
    throw err;
  }

  await deleteUploadsIfUnreferenced(removedUploads);

  updateTag("home-feed");
  revalidatePath("/settings");
  revalidatePath(`/u/${username}`);
  redirect("/settings?saved=profile#profile");
}

export async function updatePasswordImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next.length < 8) redirect("/settings?error=short#account");
  if (next !== confirm) redirect("/settings?error=mismatch#account");
  if (Buffer.byteLength(next) > 4096) redirect("/settings?error=long#account");

  await transaction(async (tx) => {
    if (!(await proveCurrentPassword(tx, user.id, current))) {
      redirect("/settings?error=wrongpass#account");
    }
    await tx
      .prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .run(await hashPassword(next), user.id);
    await tx.prepare("DELETE FROM sila_private.sessions WHERE user_id = ?").run(user.id);
  });
  await clearSession();
  revalidatePath("/", "layout");
  redirect("/login?changed=1&next=/settings");
}

export async function updateSecurityImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const google = formData.get("google") ? 1 : 0;
  await db.prepare("UPDATE users SET social_google = ? WHERE id = ?").run(google, user.id);

  revalidatePath("/settings");
  redirect("/settings?saved=security#account");
}

export async function updateNotificationsImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  await db
    .prepare("UPDATE users SET notify_email = ?, notify_system = ?, notify_app = ? WHERE id = ?")
    .run(
      formData.get("email") ? 1 : 0,
      formData.get("system") ? 1 : 0,
      formData.get("app") ? 1 : 0,
      user.id,
    );

  revalidatePath("/settings");
  redirect("/settings?saved=notifications#notifications");
}

export async function updateAppearanceImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const themeRaw = formData.get("theme");
  const theme = themeRaw ? String(themeRaw) : user.themePref;
  const lang = String(formData.get("lang") ?? "th");
  let timezone = String(formData.get("timezone") ?? "Asia/Bangkok");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    timezone = "Asia/Bangkok";
  }

  await db
    .prepare("UPDATE users SET theme = ?, lang = ?, timezone = ? WHERE id = ?")
    .run(
      theme === "dark" || theme === "light" ? theme : "system",
      lang === "en" ? "en" : "th",
      timezone,
      user.id,
    );

  revalidatePath("/settings");
  revalidatePath("/");
  redirect("/settings?saved=appearance#appearance");
}

export async function updatePrivacyImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const visibility = String(formData.get("visibility") ?? "public");
  const cookies = formData.get("cookies") ? 1 : 0;

  await db
    .prepare("UPDATE users SET visibility = ?, cookies_ok = ? WHERE id = ?")
    .run(
      ["public", "followers", "private"].includes(visibility) ? visibility : "public",
      cookies,
      user.id,
    );

  revalidatePath("/settings");
  revalidatePath(`/u/${user.username}`);
  redirect("/settings?saved=privacy#privacy");
}

export async function deleteAccountImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");

  const confirm = String(formData.get("confirm") ?? "");
  if (confirm !== user.username) redirect("/settings?error=confirm#danger");

  let uploads: string[] = [];
  await transaction(async (tx) => {
    if (!(await proveCurrentPassword(tx, user.id, String(formData.get("password") ?? "")))) {
      redirect("/settings?error=wrongpass#danger");
    }
    uploads = await deleteAccountData(tx, user.id);
  });
  await clearSession();
  await deleteUploadsIfUnreferenced(uploads);
  revalidatePath("/");
  redirect("/");
}

async function deleteAccountData(tx: typeof db, del: string): Promise<string[]> {
  const myProjects = "SELECT id FROM projects WHERE author_id = ?";
  const myGames = `SELECT id FROM games WHERE project_id IN (${myProjects})`;
  const myEntries = "SELECT id FROM game_entries WHERE user_id = ?";

  const uploads: string[] = [];
  const me = await tx
    .prepare("SELECT avatar_url, cover_url FROM users WHERE id = ?")
    .get<{ avatar_url: string | null; cover_url: string | null }>(del);
  if (me?.avatar_url) uploads.push(me.avatar_url);
  if (me?.cover_url) uploads.push(me.cover_url);
  const myProjectFiles = await tx
    .prepare("SELECT cover_url, video_url, gallery FROM projects WHERE author_id = ?")
    .all<{ cover_url: string | null; video_url: string | null; gallery: string | null }>(del);
  for (const p of myProjectFiles) {
    if (p.cover_url) uploads.push(p.cover_url);
    if (p.video_url) uploads.push(p.video_url);
    uploads.push(...galleryUrls(p.gallery));
  }
  const reviewFiles = await tx
    .prepare(
      "SELECT image_url FROM profile_reviews WHERE (author_id = ? OR target_id = ?) AND image_url IS NOT NULL AND image_url <> ''",
    )
    .all<{ image_url: string | null }>(del, del);
  for (const r of reviewFiles) if (r.image_url) uploads.push(r.image_url);

  await tx
    .prepare(
      `DELETE FROM game_votes
       WHERE voter_id = ? OR entry_id IN (${myEntries}) OR game_id IN (${myGames})`,
    )
    .run(del, del, del);
  await tx
    .prepare(`DELETE FROM game_plays WHERE user_id = ? OR game_id IN (${myGames})`)
    .run(del, del);
  await tx
    .prepare(`DELETE FROM game_entries WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await tx.prepare(`DELETE FROM games WHERE project_id IN (${myProjects})`).run(del);

  await tx.prepare("DELETE FROM profile_ratings WHERE rater_id = ? OR target_id = ?").run(del, del);
  await tx.prepare("DELETE FROM profile_reviews WHERE author_id = ? OR target_id = ?").run(del, del);
  await tx.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(del, del);
  await tx.prepare("DELETE FROM onboarding WHERE user_id = ?").run(del);
  await tx.prepare("DELETE FROM ai_messages WHERE user_id = ?").run(del);
  await tx
    .prepare(`DELETE FROM forks WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await tx
    .prepare(`DELETE FROM comments WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await tx
    .prepare(`DELETE FROM likes WHERE user_id = ? OR project_id IN (${myProjects})`)
    .run(del, del);
  await tx.prepare(`DELETE FROM project_links WHERE project_id IN (${myProjects})`).run(del);
  await tx.prepare("DELETE FROM follows WHERE follower_id = ? OR following_id = ?").run(del, del);
  await tx.prepare("DELETE FROM messages WHERE from_id = ? OR to_id = ?").run(del, del);
  await tx.prepare("DELETE FROM reports WHERE reporter_id = ?").run(del);
  await tx.prepare("DELETE FROM comment_likes WHERE user_id = ?").run(del);
  await tx
    .prepare(
      `DELETE FROM mb_scores
       WHERE user_id = ? OR room_id IN (SELECT id FROM mb_rooms WHERE host_id = ? OR guest_id = ?)`,
    )
    .run(del, del, del);
  await tx.prepare("DELETE FROM mb_rooms WHERE host_id = ? OR guest_id = ?").run(del, del);
  await tx
    .prepare(
      `DELETE FROM gc_comments
       WHERE user_id = ? OR post_id IN (SELECT id FROM gc_posts WHERE user_id = ?)`,
    )
    .run(del, del);
  await tx
    .prepare(
      `DELETE FROM gc_likes
       WHERE user_id = ? OR post_id IN (SELECT id FROM gc_posts WHERE user_id = ?)`,
    )
    .run(del, del);
  await tx.prepare("DELETE FROM gc_posts WHERE user_id = ?").run(del);
  await tx.prepare("DELETE FROM market_items WHERE seller_id = ? OR buyer_id = ?").run(del, del);
  await tx.prepare("DELETE FROM study_tasks WHERE user_id = ?").run(del);
  await tx.prepare("DELETE FROM period_logs WHERE user_id = ?").run(del);
  await tx.prepare("DELETE FROM rr_bookings WHERE user_id = ?").run(del);
  await tx.prepare("DELETE FROM mt_goal WHERE user_id = ?").run(del);
  await tx.prepare("DELETE FROM mt_tx WHERE user_id = ?").run(del);
  await tx
    .prepare(`DELETE FROM project_ping_dedupes WHERE viewer_key = ? OR project_id IN (${myProjects})`)
    .run(`u:${del}`, del);
  await tx.prepare("DELETE FROM projects WHERE author_id = ?").run(del);
  await tx.prepare("DELETE FROM users WHERE id = ?").run(del);
  return uploads;
}

export async function setThemePreferenceImpl(theme: string) {
  const user = await getCurrentUser();
  if (!user) return;
  await db
    .prepare("UPDATE users SET theme = ? WHERE id = ?")
    .run(theme === "dark" ? "dark" : "light", user.id);
  revalidatePath("/settings");
}
