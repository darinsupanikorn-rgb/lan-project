import "../server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db, uid } from "@/lib/db";
import { optimizeImageForStorage } from "@/lib/image-optimize";
import { attemptHash } from "@/lib/rate-limit";
import { hasValidMediaSignature } from "@/lib/sanitize";
import { getCurrentUser } from "@/lib/session";
import {
  createSignedUploadUrl,
  deleteObject,
  objectSize,
  storageConfigured,
  uploadObject,
} from "@/lib/storage";

export const MAX_IMAGE = 4 * 1024 * 1024; // 4 MB
export const MAX_VIDEO = 12 * 1024 * 1024; // 12 MB

export const IMAGE_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
};

export async function saveUpload(file: unknown, kind: "image" | "video"): Promise<string> {
  if (!file || typeof file === "string") return "";
  const f = file as File;
  if (!f.size) return "";

  const map = kind === "image" ? IMAGE_TYPES : VIDEO_TYPES;
  const max = kind === "image" ? MAX_IMAGE : MAX_VIDEO;
  const ext = map[f.type];
  if (!ext || f.size > max) return "";

  const name = `${kind}-${uid()}${ext}`;
  const rawBuf = Buffer.from(await f.arrayBuffer());
  if (!hasValidMediaSignature(rawBuf, f.type)) return "";
  const buf = kind === "image" ? await optimizeImageForStorage(rawBuf, f.type) : rawBuf;

  if (storageConfigured()) {
    const ok = await uploadObject(name, buf, f.type);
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

  const dir = path.join(process.cwd(), "data", "uploads");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buf);

  return `/uploads/${name}`;
}

export type MediaUploadTicket =
  | { ok: true; name: string; uploadUrl: string }
  | { ok: false; error: string };

/** ป้ายเจ้าของในชื่อไฟล์ — ให้ผู้ใช้อ้างได้เฉพาะไฟล์ที่ตัวเองขอตั๋วอัปโหลดไว้ */
export function uploaderTag(userId: string) {
  return "u" + createHash("sha256").update(`upload|${userId}`).digest("hex").slice(0, 12);
}

const UPLOADED_NAME: Record<"image" | "video", RegExp> = {
  image: /^image-u[0-9a-f]{12}-[0-9a-f-]{36}\.(png|jpg|webp|gif)$/,
  video: /^video-u[0-9a-f]{12}-[0-9a-f-]{36}\.(mp4|webm)$/,
};

export async function createMediaUploadImpl(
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

  const key = attemptHash("upload", user.id, "-");
  const n = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM login_attempts WHERE key_hash = ? AND kind = 'upload' AND ts > now() - interval '1 hour'",
    )
    .get<{ n: number }>(key);
  if ((n?.n ?? 0) >= 30) return { ok: false, error: "slow" };
  await db.prepare("INSERT INTO login_attempts (key_hash, kind) VALUES (?, 'upload')").run(key);

  const name = `${kind}-${uploaderTag(user.id)}-${uid()}${ext}`;
  const uploadUrl = await createSignedUploadUrl(name);
  if (!uploadUrl) return { ok: false, error: kind === "image" ? "cover" : "video" };
  return { ok: true, name, uploadUrl };
}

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
