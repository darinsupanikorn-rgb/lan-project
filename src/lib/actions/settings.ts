/* ------------------------------------------------------------
   Settings (profile / password / security / appearance / privacy / account)
   (แยกจาก src/app/actions.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { db, now, transaction } from "@/lib/db";
import { isValidProjectUrl } from "@/lib/links";
import { isReservedEmail, isReservedUsername } from "@/lib/identity";
import { PROVE_PASSWORD } from "@/lib/rate-limit";
import { allowAttempt } from "@/lib/rate-limit-store";
import { cleanUgcText } from "@/lib/sanitize";
import { deleteUploadsIfUnreferenced, galleryUrls } from "@/lib/upload-refs";
import { clearSession, getCurrentUser, hashPassword, proveCurrentPassword } from "@/lib/session";
import { clientIp as requestIp } from "@/lib/request-ip";
import { isValidUploadCandidate, reserveUploadQuota, saveUpload } from "./uploads";

/* ---------------- settings ---------------- */

const AVATAR_PAIRS: Record<string, [string, string]> = {
  blue: ["#4b8ef8", "#0f9d58"],
  teal: ["#12a8a0", "#1a6ef5"],
  green: ["#0f9d58", "#38a3f2"],
  violet: ["#1a6ef5", "#8b5cf6"],
  amber: ["#e0a33a", "#c2410c"],
  slate: ["#64748b", "#1e293b"],
};

export async function updateProfileSettingsActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  // ฟอร์มเดียวกันแยกเป็นสองหน้า (รูป / ข้อมูล) — บันทึกแล้วกลับหน้าเดิม
  const back = `/settings?s=${formData.get("section") === "photo" ? "photo" : "profile"}`;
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
  if (websiteRaw && !isValidProjectUrl(websiteRaw)) redirect(`${back}&error=website`);
  const website = websiteRaw;
  const avatarKey = String(formData.get("avatar") ?? "blue");
  const pair = AVATAR_PAIRS[avatarKey] ?? AVATAR_PAIRS.blue;

  const roleRaw = String(formData.get("role") ?? "both");
  const role = ["viewer", "developer", "both"].includes(roleRaw) ? roleRaw : "both";
  const track = cleanUgcText(formData.get("track"), 40, { singleLine: true });
  const ageRaw = Number(formData.get("age") ?? 0);
  const age = Number.isFinite(ageRaw) ? Math.min(100, Math.max(0, Math.round(ageRaw))) : 0;

  const avatarFile = formData.get("avatarFile");
  const coverFile = formData.get("coverFile");
  const removeAvatar = formData.get("removeAvatar") ? true : false;
  const removeCover = formData.get("removeCover") ? true : false;

  // ชื่อผู้ใช้: เปลี่ยนได้ 1 ครั้งใน 30 วัน
  const usernameRaw = String(formData.get("username") ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  let username = user.username;
  let usernameChangedAt = user.usernameChangedAt;

  if (usernameRaw && usernameRaw !== user.username) {
    if (!/^[a-z0-9_]{3,24}$/.test(usernameRaw)) {
      redirect(`${back}&error=username_format`);
    }

    const last = user.usernameChangedAt ? new Date(user.usernameChangedAt).getTime() : 0;
    if (last && Date.now() - last < 30 * 24 * 60 * 60 * 1000) {
      redirect(`${back}&error=username_cooldown`);
    }

    const clash = await db
      .prepare("SELECT 1 AS x FROM users WHERE lower(username) = lower(?) AND id <> ?")
      .get(usernameRaw, user.id);
    if (clash || isReservedUsername(usernameRaw)) redirect(`${back}&error=username_taken`);

    username = usernameRaw;
    usernameChangedAt = now();
  }

  // ป้องกันบัญชี Google Sign-In ล็อกเอาต์ตัวเอง (เพราะ OAuth ผูกบัญชีด้วยอีเมล) และห้ามตั้งอีเมลซ้ำกับบัญชีอื่น
  let safeEmail = user.email;
  if (!user.socialGoogle) {
    if (emailRaw === "") {
      safeEmail = "";
    } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      safeEmail = emailRaw;
    } else {
      redirect(`${back}&error=email`);
    }
  }
  const emailChanged = safeEmail.toLowerCase() !== user.email.toLowerCase();
  if (emailChanged && isReservedEmail(safeEmail)) redirect(`${back}&error=email`);

  // อัปโหลดหลังตรวจช่องข้อความเสร็จ — บังคับโควต้าอัปโหลด (reserveUploadQuota) และลบไฟล์ทันทีหากบันทึกไม่ผ่าน
  const ip = await requestIp();
  const newUploads: string[] = [];
  let uploadedAvatar = "";
  if (avatarFile instanceof File && avatarFile.size > 0) {
    if (!isValidUploadCandidate(avatarFile, "image")) redirect(`${back}&error=avatar`);
    if (!(await reserveUploadQuota(user.id, ip))) redirect(`${back}&error=upload_slow`);
    uploadedAvatar = await saveUpload(avatarFile, "image", user.id);
    if (!uploadedAvatar) redirect(`${back}&error=avatar`);
    newUploads.push(uploadedAvatar);
  }
  let uploadedCover = "";
  if (coverFile instanceof File && coverFile.size > 0) {
    if (!isValidUploadCandidate(coverFile, "image")) {
      await deleteUploadsIfUnreferenced(newUploads);
      redirect(`${back}&error=avatar`);
    }
    if (!(await reserveUploadQuota(user.id, ip))) {
      await deleteUploadsIfUnreferenced(newUploads);
      redirect(`${back}&error=upload_slow`);
    }
    uploadedCover = await saveUpload(coverFile, "image", user.id);
    if (!uploadedCover) {
      await deleteUploadsIfUnreferenced(newUploads);
      redirect(`${back}&error=avatar`);
    }
    newUploads.push(uploadedCover);
  }

  let removedUploads: string[] = [];
  try {
    removedUploads = await transaction(async (tx) => {
      await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`user:${username}`);
      if (safeEmail) {
        await tx.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get(`email:${safeEmail.toLowerCase()}`);
        const emailClash = await tx
          .prepare("SELECT 1 AS x FROM users WHERE email <> '' AND lower(email) = lower(?) AND id <> ?")
          .get(safeEmail, user.id);
        if (emailClash) redirect(`${back}&error=email`);
      }
      const userClash = await tx
        .prepare("SELECT 1 AS x FROM users WHERE lower(username) = lower(?) AND id <> ?")
        .get(username, user.id);
      if (userClash) redirect(`${back}&error=username_taken`);

      // อ่านรูปเดิมจาก DB ใน transaction (ไม่เชื่อค่าใน session ที่อาจเก่า/มี 2 แท็บชนกัน)
      const current = await tx
        .prepare("SELECT avatar_url, cover_url FROM users WHERE id = ? FOR UPDATE")
        .get<{ avatar_url: string | null; cover_url: string | null }>(user.id);
      const oldAvatar = (current?.avatar_url ?? "").trim();
      const oldCover = (current?.cover_url ?? "").trim();
      const avatarUrl = uploadedAvatar || (removeAvatar ? "" : oldAvatar);
      const coverUrl = uploadedCover || (removeCover ? "" : oldCover);

      await tx.prepare(
        `UPDATE users SET name = ?, bio = ?, email = ?, phone = ?, skills = ?, links = ?,
           avatar_a = ?, avatar_b = ?, role = ?, track = ?, age = ?, avatar_url = ?, cover_url = ?,
           username = ?, username_changed_at = ?${emailChanged ? ", social_line = 0, reset_token_hash = NULL, reset_expires_at = NULL" : ""}
         WHERE id = ?`,
      ).run(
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

      // รูปเก่าที่ถูกแทน/ลบ — จะลบไฟล์จริงหลัง commit เท่านั้น
      const toRemove: string[] = [];
      if (oldAvatar && oldAvatar !== avatarUrl) toRemove.push(oldAvatar);
      if (oldCover && oldCover !== coverUrl) toRemove.push(oldCover);
      return toRemove;
    });
  } catch (err) {
    // บันทึกไม่สำเร็จ (รวม redirect ที่ออกจาก transaction) — ลบไฟล์ใหม่ที่เพิ่งอัป
    await deleteUploadsIfUnreferenced(newUploads);
    const e = err as { code?: string; message?: string };
    if (e?.code === "23505" || /duplicate key|unique/i.test(e?.message ?? "")) {
      redirect(`${back}&error=username_taken`);
    }
    throw err;
  }

  // ลบรูปเก่าหลัง commit — ผ่าน ref check 6 คอลัมน์ (ไฟล์ที่ยังถูกแถวอื่นอ้างถึงจะไม่ถูกลบ)
  await deleteUploadsIfUnreferenced(removedUploads);

  updateTag("home-feed");
  updateTag("projects");
  revalidatePath("/settings");
  revalidatePath(`/u/${username}`);
  redirect(`${back}&saved=profile`);
}

export async function updatePasswordActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next.length < 8) redirect("/settings?s=account&error=short");
  if (next !== confirm) redirect("/settings?s=account&error=mismatch");

  if (Buffer.byteLength(next) > 4096) redirect("/settings?s=account&error=long");
  if (!(await allowAttempt("prove-password", user.id, "-", PROVE_PASSWORD))) redirect("/settings?s=account&error=pass_slow");
  await transaction(async tx => {
    if (!await proveCurrentPassword(tx, user.id, current)) redirect("/settings?s=account&error=wrongpass");
    await tx.prepare("UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?").run(await hashPassword(next), user.id);
    await tx.prepare("DELETE FROM sila_private.sessions WHERE user_id = ?").run(user.id);
  });
  await clearSession();
  revalidatePath("/", "layout");
  redirect("/login?changed=1&next=/settings");
}

export async function updateSecurityActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  // ปิดการเชื่อม Google ได้จากที่นี่ แต่เปิดเองไม่ได้: ต้องเข้าสู่ระบบด้วย Google จริง
  // (ถ้าเปิดเองได้ คนที่สมัครดักด้วยอีเมลคนอื่นจะทำให้ระบบเชื่อว่าอีเมลนั้นพิสูจน์แล้ว)
  if (!formData.get("google")) {
    await db.prepare("UPDATE users SET social_google = 0 WHERE id = ?").run(user.id);
  }

  revalidatePath("/settings");
  redirect("/settings?s=account&saved=security");
}

export async function updateNotificationsActionImpl(formData: FormData) {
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
  redirect("/settings?s=notifications&saved=notifications");
}

export async function updateAppearanceActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/settings");
  if (user.banned) redirect("/login?banned=1");

  // ธีมเปลี่ยนจากปุ่มมุมขวาบน (header) เท่านั้น — ฟอร์มนี้ไม่มีช่องธีมแล้ว ถ้าไม่ส่งมาให้คงค่าเดิม
  const themeRaw = formData.get("theme");
  const theme = themeRaw ? String(themeRaw) : user.themePref;
  let timezone = String(formData.get("timezone") ?? "Asia/Bangkok");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    timezone = "Asia/Bangkok"; // ชื่อ timezone ไม่ถูกต้อง → ค่าเริ่มต้น
  }

  await db.prepare("UPDATE users SET theme = ?, timezone = ? WHERE id = ?").run(
    theme === "dark" || theme === "light" ? theme : "system",
    timezone,
    user.id,
  );

  revalidatePath("/settings");
  revalidatePath("/");
  redirect("/settings?s=appearance&saved=appearance");
}

export async function updatePrivacyActionImpl(formData: FormData) {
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

  updateTag("home-feed");
  updateTag("projects");
  revalidatePath("/settings");
  revalidatePath(`/u/${user.username}`);
  redirect("/settings?s=privacy&saved=privacy");
}

export async function deleteAccountActionImpl(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.banned) redirect("/login?banned=1");

  const confirm = String(formData.get("confirm") ?? "");
  if (confirm !== user.username) redirect("/settings?s=danger&error=confirm");

  if (!(await allowAttempt("prove-password", user.id, "-", PROVE_PASSWORD))) redirect("/settings?s=danger&error=pass_slow");
  let uploads: string[] = [];
  await transaction(async tx => {
    if (!await proveCurrentPassword(tx, user.id, String(formData.get("password") ?? ""))) {
      redirect("/settings?s=danger&error=wrongpass");
    }
    uploads = await deleteAccountData(tx, user.id);
  });
  await clearSession();
  // ลบไฟล์อัปโหลดหลัง commit — ผ่าน ref check 6 คอลัมน์ (ไฟล์ที่แถวอื่นยังอ้างถึงจะไม่ถูกลบ)
  await deleteUploadsIfUnreferenced(uploads);
  updateTag("home-feed");
  updateTag("projects");
  updateTag("ranks");
  revalidatePath("/");
  redirect("/");
}

async function deleteAccountData(db: typeof import("@/lib/db").db, del: string): Promise<string[]> {
  const myProjects = "SELECT id FROM projects WHERE author_id = ?";
  const myGames = `SELECT id FROM games WHERE project_id IN (${myProjects})`;
  const myEntries = "SELECT id FROM game_entries WHERE user_id = ?";

  // เก็บ URL ไฟล์อัปโหลดที่จะกำพร้าไว้ก่อนลบแถว (ลบไฟล์จริงหลัง commit เท่านั้น)
  const uploads: string[] = [];
  const me = await db
    .prepare("SELECT avatar_url, cover_url FROM users WHERE id = ?")
    .get<{ avatar_url: string | null; cover_url: string | null }>(del);
  if (me?.avatar_url) uploads.push(me.avatar_url);
  if (me?.cover_url) uploads.push(me.cover_url);
  const myProjectFiles = await db
    .prepare("SELECT cover_url, video_url, gallery FROM projects WHERE author_id = ?")
    .all<{ cover_url: string | null; video_url: string | null; gallery: string | null }>(del);
  for (const p of myProjectFiles) {
    if (p.cover_url) uploads.push(p.cover_url);
    if (p.video_url) uploads.push(p.video_url);
    uploads.push(...galleryUrls(p.gallery));
  }
  const reviewFiles = await db
    .prepare(
      "SELECT image_url FROM profile_reviews WHERE (author_id = ? OR target_id = ?) AND image_url IS NOT NULL AND image_url <> ''",
    )
    .all<{ image_url: string | null }>(del, del);
  for (const r of reviewFiles) if (r.image_url) uploads.push(r.image_url);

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
  // ตารางที่ไม่อยู่ใน schema.sql แต่ FK อ้าง users แบบ NO ACTION ใน DB จริง — ต้องลบเองก่อน users ไม่งั้น DELETE FROM users พัง 500
  await db.prepare("DELETE FROM profile_reviews WHERE author_id = ? OR target_id = ?").run(del, del);
  await db.prepare("DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?").run(del, del);
  await db.prepare("DELETE FROM onboarding WHERE user_id = ?").run(del);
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
  // ตารางที่เพิ่มทีหลัง (ไม่มี FK) — เก็บกวาดไม่ให้ข้อมูลค้างแบบกำพร้า
  await db.prepare("DELETE FROM comment_likes WHERE user_id = ?").run(del);
  // ตารางเกม/ชุมชน/ตลาด/ตารางเรียน ที่มี FK อ้าง users (ลบลูกก่อนเสมอ)
  await db
    .prepare(
      `DELETE FROM mb_scores
       WHERE user_id = ? OR room_id IN (SELECT id FROM mb_rooms WHERE host_id = ? OR guest_id = ?)`,
    )
    .run(del, del, del);
  await db.prepare("DELETE FROM mb_rooms WHERE host_id = ? OR guest_id = ?").run(del, del);
  await db
    .prepare(
      `DELETE FROM gc_comments
       WHERE user_id = ? OR post_id IN (SELECT id FROM gc_posts WHERE user_id = ?)`,
    )
    .run(del, del);
  await db
    .prepare(
      `DELETE FROM gc_likes
       WHERE user_id = ? OR post_id IN (SELECT id FROM gc_posts WHERE user_id = ?)`,
    )
    .run(del, del);
  await db.prepare("DELETE FROM gc_posts WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM market_items WHERE seller_id = ? OR buyer_id = ?").run(del, del);
  await db.prepare("DELETE FROM study_tasks WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM period_logs WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM rr_bookings WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM mt_goal WHERE user_id = ?").run(del);
  await db.prepare("DELETE FROM mt_tx WHERE user_id = ?").run(del);
  await db
    .prepare(`DELETE FROM project_ping_dedupes WHERE viewer_key = ? OR project_id IN (${myProjects})`)
    .run(`u:${del}`, del);
  await db.prepare("DELETE FROM projects WHERE author_id = ?").run(del);
  await db.prepare("DELETE FROM users WHERE id = ?").run(del);
  return uploads;
}

/** จำภาษาไว้กับบัญชี (ภาษาที่แสดงจริงมาจากคุกกี้ lan_lang ของเครื่องนั้น) */
export async function setLanguageActionImpl(lang: string) {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("UPDATE users SET lang = ? WHERE id = ?").run(lang === "en" ? "en" : "th", user.id);
}

export async function setThemePreferenceActionImpl(theme: string) {
  const user = await getCurrentUser();
  if (!user) return;
  await db.prepare("UPDATE users SET theme = ? WHERE id = ?").run(
    theme === "dark" ? "dark" : "light",
    user.id,
  );
  revalidatePath("/settings");
}
