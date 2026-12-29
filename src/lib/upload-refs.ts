/**
 * ไฟล์อัปโหลด (/uploads/<name>) — ตรวจการอ้างอิงก่อนลบ
 *
 * อ้างอิงจาก 6 คอลัมน์:
 *   users.avatar_url, users.cover_url,
 *   projects.cover_url, projects.video_url, projects.gallery (JSON array),
 *   profile_reviews.image_url
 *
 * กติกา: ลบได้ต่อเมื่อ "ไม่มีแถวไหนอ้างถึง" และตรวจไม่ได้ = ไม่ลบ (fail-closed)
 * ทุกการลบต้องเรียกหลัง commit เท่านั้น (ไม่ลบใน transaction)
 */
import fs from "node:fs";
import path from "node:path";
import { db } from "./db";
import { deleteObject, storageConfigured } from "./storage";

const UPLOAD_PREFIX = "/uploads/";
/** ชื่อไฟล์ที่ระบบสร้าง/จัดการได้เท่านั้น (image-…, video-…) — ไม่แตะไฟล์ static เช่น category-*.webp */
const MANAGED_NAME = /^(image|video)-[a-z0-9-]+\.[a-z0-9]+$/i;

/** "/uploads/<name>" (หรือ URL เต็มที่ path เป็น /uploads/<name>) → "<name>" · "" ถ้าไม่ใช่ URL ไฟล์อัปโหลด */
export function uploadNameFromUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const value = raw.trim();
  if (!value) return "";
  let pathname = "";
  if (value.startsWith(UPLOAD_PREFIX)) {
    pathname = value;
  } else if (/^https?:\/\//i.test(value)) {
    try {
      pathname = new URL(value).pathname;
    } catch {
      return "";
    }
  } else {
    return "";
  }
  if (!pathname.startsWith(UPLOAD_PREFIX)) return "";
  let name = pathname.slice(UPLOAD_PREFIX.length);
  // ตัด query/hash ที่ต่อท้าย (เช่น /uploads/x.png?v=1) — ชื่อไฟล์จริงคือส่วนก่อน ?/#
  const cut = name.search(/[?#]/);
  if (cut >= 0) name = name.slice(0, cut);
  if (!name || /[\\/\u0000-\u001F\u007F]/.test(name)) return "";
  return name;
}

/** ชื่อนี้เป็นไฟล์ที่ระบบเราสร้างและลบได้ไหม */
export function isManagedUploadName(name: string): boolean {
  return MANAGED_NAME.test(name);
}

/** gallery (text JSON array) — parse ไม่ผ่าน/ชนิดผิด = throw (ใช้ในตัวตรวจ ref: ต้องหยุด ไม่ใช่ข้าม) */
function parseGalleryStrict(raw: string | null | undefined, where: string): string[] {
  const text = (raw ?? "").trim();
  if (!text) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`gallery parse failed: ${where}`);
  }
  if (!Array.isArray(parsed) || parsed.some((v) => typeof v !== "string")) {
    throw new Error(`gallery format invalid: ${where}`);
  }
  return parsed as string[];
}

/** gallery (text JSON array) แบบ best-effort — ใช้เก็บรายการ URL ก่อนลบแถว (มี ref check กันซ้ำอีกชั้น) */
export function galleryUrls(raw: string | null | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse((raw ?? "").trim() || "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function addName(set: Set<string>, value: unknown) {
  const name = uploadNameFromUrl(value);
  if (name) set.add(name);
}

/**
 * ชื่อไฟล์ทั้งหมดที่ยังถูกอ้างถึงใน 6 คอลัมน์ — throw ถ้า query/parse พัง (caller ต้องหยุดทันที)
 */
export async function listReferencedUploadNames(): Promise<Set<string>> {
  const refs = new Set<string>();

  const users = await db
    .prepare("SELECT avatar_url, cover_url FROM users")
    .all<{ avatar_url: string | null; cover_url: string | null }>();
  for (const r of users) {
    addName(refs, r.avatar_url);
    addName(refs, r.cover_url);
  }

  const projects = await db
    .prepare("SELECT slug, cover_url, video_url, gallery FROM projects")
    .all<{ slug: string; cover_url: string | null; video_url: string | null; gallery: string | null }>();
  for (const r of projects) {
    addName(refs, r.cover_url);
    addName(refs, r.video_url);
    for (const url of parseGalleryStrict(r.gallery, `project ${r.slug}`)) addName(refs, url);
  }

  const reviews = await db
    .prepare("SELECT image_url FROM profile_reviews WHERE image_url IS NOT NULL AND image_url <> ''")
    .all<{ image_url: string | null }>();
  for (const r of reviews) addName(refs, r.image_url);

  return refs;
}

/**
 * ไฟล์นี้ยังมีแถวไหนอ้างถึงอยู่ไหม (6 คอลัมน์) — fail-closed: ตรวจไม่ได้/ไม่ใช่ไฟล์ของระบบ = true (ห้ามลบ)
 */
export async function isUploadReferenced(nameOrUrl: string): Promise<boolean> {
  const name = nameOrUrl.startsWith(UPLOAD_PREFIX) ? uploadNameFromUrl(nameOrUrl) : nameOrUrl;
  if (!name || !isManagedUploadName(name)) return true;
  const url = `${UPLOAD_PREFIX}${name}`;
  // เทียบแบบ "อยู่ข้างใน" (%url%) เพื่อไม่พลาดค่าที่มี query/hash ต่อท้าย — ถ้า match เกิน (false positive)
  // ผลคือ "ไม่ลบ" (fail-closed) · name ผ่าน MANAGED_NAME แล้วจึงไม่มีอักขระ wildcard ของ LIKE
  const like = `%${url}%`;
  try {
    const row = await db
      .prepare(
        `SELECT (
           EXISTS (SELECT 1 FROM users WHERE avatar_url LIKE ? OR cover_url LIKE ?)
           OR EXISTS (SELECT 1 FROM projects WHERE cover_url LIKE ? OR video_url LIKE ? OR jsonb_exists(gallery::jsonb, ?) OR gallery::text LIKE ?)
           OR EXISTS (SELECT 1 FROM profile_reviews WHERE image_url LIKE ?)
         ) AS ref`,
      )
      .get<{ ref: boolean }>(like, like, like, like, url, like, like);
    return row?.ref === true;
  } catch (e) {
    console.error("isUploadReferenced: ref check failed — treating as referenced (fail-closed, not deleting)", {
      name,
      error: (e as Error)?.message ?? String(e),
    });
    return true;
  }
}

/**
 * ลบไฟล์ /uploads/<name> — เรียกหลัง commit เท่านั้น
 * ลบได้ต่อเมื่อ: เป็นชื่อที่ระบบสร้าง (image-/video-), ไม่ถูกอ้างถึงใน DB (6 คอลัมน์)
 * คืน true เมื่อลบ (สั่งลบ) · ไม่ throw
 */
export async function deleteUploadIfUnreferenced(rawUrl: string): Promise<boolean> {
  const name = uploadNameFromUrl(rawUrl);
  if (!name || !isManagedUploadName(name)) return false;
  if (await isUploadReferenced(name)) return false;

  if (storageConfigured()) await deleteObject(name);
  try {
    fs.unlinkSync(path.join(process.cwd(), "data", "uploads", name));
  } catch {
    /* ไม่มีไฟล์บนดิสก์ — ไม่เป็นไร */
  }
  return true;
}

/** ลบหลายไฟล์ (dedupe) ผ่าน ref check ทีละไฟล์ */
export async function deleteUploadsIfUnreferenced(urls: string[]): Promise<void> {
  for (const url of new Set(urls)) await deleteUploadIfUnreferenced(url);
}
