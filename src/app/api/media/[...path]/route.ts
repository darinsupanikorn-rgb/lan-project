import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizeServeWidth, optimizeMediaForServe } from "@/lib/image-optimize";
import { visibleOwner } from "@/lib/queries";
import { getSessionUser } from "@/lib/session";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";
import { downloadObject, streamStorageObject } from "@/lib/storage";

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

const VIDEO_EXTS = new Set([".mp4", ".webm"]);

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
};

// แคชผลตรวจไฟล์สาธารณะในหน่วยความจำ 60 วินาทีต่อ warm instance (ลดการยิง DB ซ้ำเมื่อโหลดหลายขนาด/วิดีโอ Range)
const PUBLIC_ACCESS_TTL_MS = 60_000;
const publicAccessCache = new Map<string, number>();

function getCachedPublicAccess(url: string): boolean {
  const exp = publicAccessCache.get(url);
  if (!exp) return false;
  if (Date.now() > exp) {
    publicAccessCache.delete(url);
    return false;
  }
  return true;
}

function rememberPublicAccess(url: string) {
  if (publicAccessCache.size >= 500) {
    const first = publicAccessCache.keys().next().value;
    if (first) publicAccessCache.delete(first);
  }
  publicAccessCache.set(url, Date.now() + PUBLIC_ACCESS_TTL_MS);
}

async function readLocalIfExists(filePath: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(filePath);
  } catch {
    return null;
  }
}

async function statLocalIfExists(filePath: string): Promise<number | null> {
  try {
    const st = await fs.stat(filePath);
    return st.isFile() ? st.size : null;
  } catch {
    return null;
  }
}

/** ไฟล์นี้ผู้ชม (viewerId; null = ไม่ได้ล็อกอิน) เปิดดูได้ไหม — ใช้ Partial Index แทนการสแกนทั้งตาราง */
async function canAccess(url: string, viewerId: string | null): Promise<boolean> {
  if (viewerId === null && getCachedPublicAccess(url)) return true;

  const access = await db
    .prepare(
      `WITH owners AS (
        SELECT id FROM users WHERE avatar_url = ? OR cover_url = ?
        UNION
        SELECT author_id FROM projects
        WHERE (
          cover_url = ?
          OR video_url = ?
          OR (gallery IS NOT NULL AND gallery <> '[]' AND position(? in gallery) > 0 AND jsonb_exists(gallery::jsonb, ?))
        )
        AND (coalesce(moderation_status, 'approved') = 'approved' OR author_id = ?)
        UNION
        SELECT target_id FROM profile_reviews WHERE image_url = ?
      )
      SELECT bool_and(coalesce(${visibleOwner}, false)) AS allowed
      FROM owners
      JOIN users u ON u.id = owners.id
      CROSS JOIN (SELECT ?::text AS id) viewer`,
    )
    .get<{ allowed: boolean }>(url, url, url, url, url, url, viewerId, url, viewerId);

  const allowed = access?.allowed === true;
  if (allowed && viewerId === null) rememberPublicAccess(url);
  return allowed;
}

function parseByteRange(rangeHeader: string | null, totalSize: number): { start: number; end: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith("bytes=") || totalSize <= 0) return null;
  const spec = rangeHeader.slice(6).split(",")[0]?.trim() ?? "";
  const [startStr, endStr] = spec.split("-");
  if (startStr === "" && endStr) {
    const suffix = Number(endStr);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    const start = Math.max(0, totalSize - suffix);
    return { start, end: totalSize - 1 };
  }
  const start = Number(startStr);
  const end = endStr ? Math.min(totalSize - 1, Number(endStr)) : totalSize - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || end < start) {
    return null;
  }
  return { start, end };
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

  const name = parts[0];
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
      const me = await getSessionUser();
      if (!me || !(await canAccess(url, me.id))) {
        return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
      }
    }
  }

  const cacheControl = packaged
    ? "public, max-age=31536000, immutable"
    : isPublic
      ? "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000"
      : "private, no-store";

  // วิดีโอ (.mp4/.webm): สตรีมแบบรองรับ HTTP Range (206 Partial Content) ไม่ต้องบัฟเฟอร์ทั้งไฟล์ใน RAM
  if (VIDEO_EXTS.has(ext)) {
    const rangeHeader = req.headers.get("range");
    const storageRes = !packaged ? await streamStorageObject(name, rangeHeader) : null;
    if (storageRes && storageRes.body) {
      const headers = new Headers(SECURITY_HEADERS);
      headers.set("Content-Type", type);
      headers.set("Cache-Control", cacheControl);
      headers.set("Accept-Ranges", "bytes");
      const contentLen = storageRes.headers.get("content-length");
      const contentRange = storageRes.headers.get("content-range");
      if (contentLen) headers.set("Content-Length", contentLen);
      if (contentRange) headers.set("Content-Range", contentRange);
      return new NextResponse(storageRes.body, {
        status: storageRes.status === 206 ? 206 : 200,
        headers,
      });
    }

    const managedPath = path.join(process.cwd(), "data", "uploads", name);
    const publicPath = path.join(process.cwd(), "public", "uploads", name);
    const localFile =
      (!packaged && (await statLocalIfExists(managedPath)) !== null ? managedPath : null) ??
      ((await statLocalIfExists(publicPath)) !== null ? publicPath : null);
    if (!localFile) return new NextResponse("Not found", { status: 404 });

    const totalSize = (await statLocalIfExists(localFile)) ?? 0;
    const range = parseByteRange(rangeHeader, totalSize);
    if (range) {
      const chunkLen = range.end - range.start + 1;
      const fh = await fs.open(localFile, "r");
      try {
        const buf = Buffer.allocUnsafe(chunkLen);
        const { bytesRead } = await fh.read(buf, 0, chunkLen, range.start);
        const slice = new Uint8Array(buf.buffer, buf.byteOffset, bytesRead);
        return new NextResponse(slice, {
          status: 206,
          headers: {
            ...SECURITY_HEADERS,
            "Content-Type": type,
            "Content-Length": String(bytesRead),
            "Content-Range": `bytes ${range.start}-${range.start + bytesRead - 1}/${totalSize}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": cacheControl,
          },
        });
      } finally {
        await fh.close();
      }
    }

    const fullVideo = await readLocalIfExists(localFile);
    if (!fullVideo) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(new Uint8Array(fullVideo), {
      headers: {
        ...SECURITY_HEADERS,
        "Content-Type": type,
        "Content-Length": String(fullVideo.byteLength),
        "Accept-Ranges": "bytes",
        "Cache-Control": cacheControl,
      },
    });
  }

  const reqUrl = new URL(req.url);
  const targetWidth = normalizeServeWidth(reqUrl.searchParams.get("w"));

  // 1) ดึงจาก Supabase Storage ก่อน (บน Vercel ไฟล์ที่อัปโหลดจริงอยู่ที่นั่น)
  const stored = packaged ? null : await downloadObject(name);
  if (stored) {
    const { data, contentType } = await optimizeMediaForServe(name, stored, type, targetWidth);
    return new NextResponse(data, {
      headers: {
        ...SECURITY_HEADERS,
        "Content-Type": contentType,
        "Content-Length": String(data.byteLength),
        "Cache-Control": cacheControl,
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
    : await optimizeMediaForServe(name, diskData, type, targetWidth);

  return new NextResponse(data, {
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": contentType,
      "Content-Length": String(data.byteLength),
      "Cache-Control": cacheControl,
    },
  });
}
