import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { optimizeMediaForServe } from "@/lib/image-optimize";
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

async function readLocalIfExists(filePath: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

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
  req: Request,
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
  const packaged =
    Object.values(CATEGORY_IMAGES).includes(url) ||
    /^meta-(creative|edu|game|health|money|music|tools|travel)\.webp$/.test(name);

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


  const accept = req.headers.get("accept");

  // 1) ดึงจาก Supabase Storage ก่อน (บน Vercel ไฟล์ที่อัปโหลดจริงอยู่ที่นั่น)
  const stored = packaged ? null : await downloadObject(name);
  if (stored) {
    const { data, contentType } = await optimizeMediaForServe(name, stored, type, accept);
    return new NextResponse(data, {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(data.byteLength),
        "Cache-Control": cacheControl,
        "Vary": "Accept",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    });
  }

  // 2) ตกกลับไปอ่านไฟล์ในดิสก์แบบ async (ไม่บล็อก Event Loop)
  const managedPath = path.join(process.cwd(), "data", "uploads", name);
  const publicPath = path.join(process.cwd(), "public", "uploads", name);
  const diskData =
    (!packaged ? await readLocalIfExists(managedPath) : null) ??
    (await readLocalIfExists(publicPath));

  if (!diskData) return new NextResponse("Not found", { status: 404 });

  const { data, contentType } = packaged
    ? { data: new Uint8Array(diskData), contentType: type }
    : await optimizeMediaForServe(name, diskData, type, accept);

  return new NextResponse(data, {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(data.byteLength),
      "Cache-Control": cacheControl,
      "Vary": "Accept",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
