import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { visibleOwner } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";
import { downloadObject } from "@/lib/storage";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

/** ไฟล์นี้ผู้ชม (viewerId; null = ไม่ได้ล็อกอิน) เปิดดูได้ไหม — ไฟล์ต้องมีเจ้าของที่มองเห็นได้ทุกคน */
async function canAccess(url: string, viewerId: string | null): Promise<boolean> {
  const access = await db.prepare(`WITH owners AS (
      SELECT id FROM users WHERE avatar_url=? OR cover_url=? UNION
      SELECT author_id FROM projects WHERE (cover_url=? OR video_url=? OR jsonb_exists(gallery::jsonb, ?)) AND (coalesce(moderation_status,'approved')='approved' OR author_id = ?) UNION
      SELECT target_id FROM profile_reviews WHERE image_url=?
    ) SELECT bool_and(coalesce(${visibleOwner},false)) AS allowed FROM owners JOIN users u ON u.id=owners.id
      CROSS JOIN (SELECT ?::text AS id) viewer`).get<{allowed: boolean}>(url,url,url,url,url,viewerId,url,viewerId);
  return access?.allowed === true;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: parts } = await params;

  // กัน path traversal
  if (parts?.length !== 1 || !/^[a-z0-9-]+\.[a-z0-9]+$/.test(parts[0])) {
    return new NextResponse("Not found", { status: 404 });
  }

  const name = parts.join("/");
  const ext = path.extname(name).toLowerCase();
  const type = TYPES[ext];
  if (!type) return new NextResponse("Not found", { status: 404 });

  const url = `/uploads/${name}`;
  const packaged = Object.values(CATEGORY_IMAGES).includes(url) || /^meta-(creative|edu|game|health|money|music|tools|travel)\.webp$/.test(name);
  // สิทธิ์เข้าถึง: เช็คแบบ "ผู้ชมทั่วไป" ก่อน — ถ้าทุกคนเห็นได้ (โปรเจค approved / โปรไฟล์สาธารณะ)
  // ให้ CDN cache ได้ ไม่ต้องถาม DB + ดาวน์โหลด Storage ใหม่ทุกครั้ง
  // ถ้าไม่ใช่สาธารณะ ค่อยเช็คด้วยตัวผู้ใช้ที่ล็อกอิน (เช่นเจ้าของโปรเจคที่ยังรอตรวจ) และไม่ cache
  let isPublic = packaged;
  if (!packaged) {
    isPublic = await canAccess(url, null);
    if (!isPublic) {
      const me = await getCurrentUser();
      if (!me || !(await canAccess(url, me.id))) {
        return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
      }
    }
  }
  const cacheControl = packaged
    ? "public, max-age=31536000, immutable"
    : isPublic
      ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
      : "private, no-store";
  // Storage ก่อน (บน Vercel ไฟล์จริงอยู่ที่นั่น) — ไม่ตั้งค่า service key = ข้ามไปไฟล์ในดิสก์เหมือนเดิม
  {
    const stored = packaged ? null : await downloadObject(name);
    if (stored) {
      return new NextResponse(stored, {
        headers: {
          "Content-Type": type,
          "Content-Length": String(stored.length),
          "Cache-Control": cacheControl,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
        },
      });
    }
  }

  const managed = path.join(process.cwd(), 'data', 'uploads', name);
  const file = !packaged && fs.existsSync(managed) ? managed : path.join(process.cwd(), "public", "uploads", name);
  if (!fs.existsSync(file)) return new NextResponse("Not found", { status: 404 });

  const data = fs.readFileSync(file);
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(data.length),
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
