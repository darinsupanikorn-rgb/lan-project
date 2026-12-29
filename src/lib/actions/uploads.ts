/* ------------------------------------------------------------
   Uploads (quota / save / media ticket)
   (แยกจาก src/app/actions.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { createHash } from "node:crypto";
import { db, uid } from "@/lib/db";
import { optimizeImageForStorage } from "@/lib/image-optimize";
import { hasValidMediaSignature } from "@/lib/sanitize";
import { createSignedUploadUrl, deleteObject, objectSize, storageConfigured, uploadObject } from "@/lib/storage";
import { getCurrentUser } from "@/lib/session";
import { MAX_PROJECTS_PER_USER, UPLOAD_IP, UPLOAD_USER, UPLOAD_USER_DAILY, attemptHash } from "@/lib/rate-limit";
import { reserveWindowAttempts } from "@/lib/rate-limit-store";
import { clientIp as requestIp } from "@/lib/request-ip";
import fs from "node:fs";
import path from "node:path";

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

export function isValidUploadCandidate(file: unknown, kind: "image" | "video"): file is File {
  if (!(file instanceof File) || file.size <= 0) return false;
  const map = kind === "image" ? IMAGE_TYPES : VIDEO_TYPES;
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  return Boolean(map[file.type]) && file.size <= max;
}

/**
 * จองโควต้าอัปโหลดไฟล์แบบ atomic ใช้ร่วมกันทุกช่องทาง (ตั๋ว signed URL, โปรเจค, รูปโปรไฟล์/ปก, โพสต์เครดิต):
 * จำกัด 20 ไฟล์/ชั่วโมง และ 60 ไฟล์/วัน ต่อบัญชีผู้ใช้ + 120 ไฟล์/ชั่วโมง ต่อ IP เพื่อกันถมพื้นที่ Storage และกันเผา CPU ของ Sharp
 */

export async function reserveUploadQuota(userId: string, ip: string): Promise<boolean> {
  return reserveWindowAttempts([
    { keyHash: attemptHash("upload", userId, "-"), kind: "upload", policy: UPLOAD_USER },
    { keyHash: attemptHash("upload-day", userId, "-"), kind: "upload-day", policy: UPLOAD_USER_DAILY },
    { keyHash: attemptHash("upload-ip", "", ip), kind: "upload-ip", policy: UPLOAD_IP },
  ]);
}

export async function saveUpload(file: unknown, kind: "image" | "video", userId?: string): Promise<string> {
  if (!isValidUploadCandidate(file, kind)) return "";

  const map = kind === "image" ? IMAGE_TYPES : VIDEO_TYPES;
  const ext = map[file.type];
  const name = userId
    ? `${kind}-${uploaderTag(userId)}-${uid()}${ext}`
    : `${kind}-${uid()}${ext}`;
  const rawBuf = Buffer.from(await file.arrayBuffer());
  if (!hasValidMediaSignature(rawBuf, file.type)) return "";
  const buf = kind === "image" ? await optimizeImageForStorage(rawBuf, file.type) : rawBuf;

  // Storage เป็นที่เก็บหลักเมื่อตั้งค่าไว้: อัปโหลดก่อนตัดสินผล
  // (บน Vercel filesystem อ่านอย่างเดียว — การเขียนดิสก์ต้องไม่ทำให้ request พังเด็ดขาด)
  if (storageConfigured()) {
    const ok = await uploadObject(name, buf, file.type);
    if (!ok) return "";
    try {
      const dir = path.join(process.cwd(), "data", "uploads");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), buf);
    } catch {
      /* best-effort mirror บนดิสก์ (dev) เท่านั้น — Storage สำเร็จแล้วถือว่าไฟล์ผ่าน */
    }
    return `/uploads/${name}`;
  }

  // ไม่มี Storage (dev ไม่ตั้ง service key): ใช้ไฟล์ในดิสก์แบบเดิม
  const dir = path.join(process.cwd(), "data", "uploads");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buf);

  return `/uploads/${name}`;
}

/* ---------- อัปโหลดตรงจากเบราว์เซอร์ขึ้น Storage ---------- */

export type MediaUploadTicket = { ok: true; name: string; uploadUrl: string } | { ok: false; error: string };

/**
 * ออก "ตั๋ว" อัปโหลด: ชื่อไฟล์ที่เซิร์ฟเวอร์ตั้ง + signed URL ให้เบราว์เซอร์ PUT ไฟล์ขึ้น Storage เอง
 * ไฟล์ใหญ่จึงไม่ต้องวิ่งผ่าน Vercel Function (จำกัด request 4.5 MB)
 * error "unconfigured" = ไม่มี Storage (dev) → ฝั่งฟอร์มส่งไฟล์แบบเดิม
 */

export async function createMediaUploadActionImpl(
  kind: "image" | "video",
  contentType: string,
  size: number,
): Promise<MediaUploadTicket> {
  const user = await getCurrentUser();
  if (!user || user.banned) return { ok: false, error: "auth" };
  if (!storageConfigured()) return { ok: false, error: "unconfigured" };
  const map = kind === "image" ? IMAGE_TYPES : kind === "video" ? VIDEO_TYPES : null;
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  const ext = map?.[contentType];
  if (!map || !ext || !Number.isFinite(size) || size <= 0 || size > max) {
    return { ok: false, error: kind === "image" ? "cover" : "video" };
  }
  // บล็อกการออกตั๋วให้บัญชีที่ชนเพดานโปรเจคสะสมแล้ว — กันตั๋วถูกอัปไฟล์ขึ้น Storage แล้วไม่ถูกส่งมา claim (กลายเป็นที่อัปโหลดกำพร้า)
  const projCount = await db
    .prepare("SELECT COUNT(*) AS n FROM projects WHERE author_id = ?")
    .get<{ n: number }>(user.id);
  if ((projCount?.n ?? 0) >= MAX_PROJECTS_PER_USER) return { ok: false, error: "cap" };

  // กันสแปมขอตั๋วแบบ atomic (แชร์โควต้าร่วมกับ saveUpload ทุกจุด): 20 ไฟล์/ชม. และ 60 ไฟล์/วัน ต่อผู้ใช้ + 40 ไฟล์/ชม. ต่อ IP
  if (!(await reserveUploadQuota(user.id, await requestIp()))) {
    return { ok: false, error: "slow" };
  }

  const name = `${kind}-${uploaderTag(user.id)}-${uid()}${ext}`;
  const uploadUrl = await createSignedUploadUrl(name);
  if (!uploadUrl) return { ok: false, error: kind === "image" ? "cover" : "video" };
  return { ok: true, name, uploadUrl };
}

/** ป้ายเจ้าของในชื่อไฟล์ — ให้ผู้ใช้อ้างได้เฉพาะไฟล์ที่ตัวเองขอตั๋วอัปโหลดไว้ */

function uploaderTag(userId: string) {
  return "u" + createHash("sha256").update(`upload|${userId}`).digest("hex").slice(0, 12);
}

const UPLOADED_NAME: Record<"image" | "video", RegExp> = {
  image: /^image-u[0-9a-f]{12}-[0-9a-f-]{36}\.(png|jpg|webp|gif)$/,
  video: /^video-u[0-9a-f]{12}-[0-9a-f-]{36}\.(mp4|webm)$/,
};

/**
 * รับไฟล์ที่เบราว์เซอร์อัปขึ้น Storage แล้ว (ชื่ออยู่ในช่อง hidden) — ตรวจชื่อ + มีไฟล์จริง + ขนาดไม่เกิน
 * คืน "/uploads/<name>" · "" ถ้าไม่ได้ส่งมา · null ถ้าไม่ผ่าน (ไฟล์เกินจะถูกลบทิ้ง)
 */

export async function claimUploaded(
  raw: FormDataEntryValue | null,
  kind: "image" | "video",
  userId: string,
): Promise<string | null> {
  const name = String(raw ?? "").trim();
  if (!name) return "";
  if (!UPLOADED_NAME[kind].test(name)) return null;
  if (!name.startsWith(`${kind}-${uploaderTag(userId)}-`)) return null;
  const size = await objectSize(name);
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  if (size === null) return null;
  if (size > max) {
    await deleteObject(name);
    return null;
  }
  return `/uploads/${name}`;
}
