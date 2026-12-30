import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { isAdminSessionUser } from "@/lib/admin";
import { db } from "@/lib/db";
import { optimizeMediaForServe } from "@/lib/image-optimize";
import { visibleOwner } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";
import { downloadObject, objectSize, openObject } from "@/lib/storage";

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

/** ช่วงละไม่เกิน 4 MB: Safari/iPhone ขอวิดีโอเป็นช่วงเท่านั้น และ Vercel ตอบได้ไม่เกิน 4.5 MB ต่อครั้งถ้าไม่ stream */
const RANGE_CHUNK = 4 * 1024 * 1024;

/** แปลง Range header เป็น [เริ่ม, จบ] · null = ไม่มี/ไม่รองรับ (ส่งทั้งไฟล์) · "bad" = เกินขนาดไฟล์ */
function parseRange(header: string | null, size: number): [number, number] | null | "bad" {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end || start >= size) return "bad";
  return [start, Math.min(end, start + RANGE_CHUNK - 1)];
}

/** วิดีโอ: ตอบเป็นช่วง (206) หรือ stream ทั้งไฟล์ · null = ไม่พบไฟล์ */
async function serveVideo(name: string, req: Request, headers: Record<string, string>): Promise<Response | null> {
  const wanted = req.headers.get("range");
  const base = { ...headers, "Accept-Ranges": "bytes" };
  const local = async () =>
    (await readLocalIfExists(path.join(process.cwd(), "data", "uploads", name))) ??
    (await readLocalIfExists(path.join(process.cwd(), "public", "uploads", name)));

  const remoteSize = await objectSize(name);
  const disk = remoteSize === null ? await local() : null;
  const size = remoteSize ?? disk?.length ?? 0;
  if (!size) return null;

  const range = parseRange(wanted, size);
  if (range === "bad") {
    return new NextResponse(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
  }
  if (!range) {
    const body = disk ? new Uint8Array(disk) : (await openObject(name))?.body;
    return body ? new NextResponse(body, { headers: { ...base, "Content-Length": String(size) } }) : null;
  }

  const [start, end] = range;
  const partHeaders = {
    ...base,
    "Content-Length": String(end - start + 1),
    "Content-Range": `bytes ${start}-${end}/${size}`,
  };
  if (disk) return new NextResponse(new Uint8Array(disk.subarray(start, end + 1)), { status: 206, headers: partHeaders });
  const part = await openObject(name, `bytes=${start}-${end}`);
  if (!part) return null;
  // Storage ที่ไม่สนใจ Range จะตอบทั้งไฟล์ (200) → ตัดช่วงเอง
  const body = part.status === 206 ? part.body : new Uint8Array(await part.arrayBuffer()).slice(start, end + 1);
  return new NextResponse(body, { status: 206, headers: partHeaders });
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
      // แอดมินต้องเห็นรูป/วิดีโอของโปรเจคที่ยังไม่อนุมัติ ไม่งั้นตรวจไม่ได้
      const me = await getCurrentUser();
      if (!me || !((await canAccess(url, me.id)) || (await isAdminSessionUser(me)))) {
        return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
      }
    }
  }

  const cacheControl = packaged
    ? "public, max-age=31536000, immutable"
    : isPublic
      ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
      : "private, no-store";


  if (type.startsWith("video/")) {
    const res = await serveVideo(name, req, {
      "Content-Type": type,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    });
    return res ?? new NextResponse("Not found", { status: 404 });
  }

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
