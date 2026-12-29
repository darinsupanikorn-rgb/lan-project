/**
 * บีบอัดและย่อขนาดรูปภาพฝั่งเซิร์ฟเวอร์อัตโนมัติ (โดยไม่ต้องแก้โค้ด <img> ฝั่งหน้าบ้าน)
 * - ขาอัปโหลด (saveUpload): ย่อรูปใหญ่เกิน 1600px และบีบอัดก่อนเก็บเข้า Storage
 * - ขาเสิร์ฟ (/api/media): ย่อไฟล์รูปขนาดใหญ่ (>160 KB เช่น 3–4 MB) ลงเหลือ ~50–100 KB WebP
 *   พร้อม In-memory LRU Cache ต่อ Instance เพื่อไม่ให้ประมวลผลซ้ำในขณะที่ Serverless ยังอุ่นอยู่
 */

const SERVE_OPTIMIZE_THRESHOLD = 160 * 1024; // 160 KB
const UPLOAD_OPTIMIZE_THRESHOLD = 150 * 1024; // 150 KB
const SERVE_MAX_DIM = 1280;
const UPLOAD_MAX_DIM = 1600;
/** กันรูปไฟล์เล็กแต่ขยายแล้วกินแรมมหาศาล (รูปมือถือทั่วไป 12–50 ล้านพิกเซล) */
const MAX_PIXELS = 60_000_000;

type CachedMedia = { data: Uint8Array<ArrayBuffer>; contentType: string; bytes: number };

const MAX_CACHE_BYTES = 24 * 1024 * 1024; // 24 MB ต่อ warm instance
const mediaCache = new Map<string, CachedMedia>();
let cachedBytesTotal = 0;

function getCached(key: string): CachedMedia | null {
  const hit = mediaCache.get(key);
  if (!hit) return null;
  // เลื่อนขึ้นเป็นรายการล่าสุด (LRU)
  mediaCache.delete(key);
  mediaCache.set(key, hit);
  return hit;
}

function setCached(key: string, entry: CachedMedia) {
  if (entry.bytes > 2 * 1024 * 1024) return; // ไม่เก็บไฟล์เดี่ยวที่ใหญ่เกิน 2 MB ใน RAM
  const existing = mediaCache.get(key);
  if (existing) {
    cachedBytesTotal -= existing.bytes;
    mediaCache.delete(key);
  }
  while (cachedBytesTotal + entry.bytes > MAX_CACHE_BYTES && mediaCache.size > 0) {
    const oldestKey = mediaCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = mediaCache.get(oldestKey)!;
    cachedBytesTotal -= oldest.bytes;
    mediaCache.delete(oldestKey);
  }
  mediaCache.set(key, entry);
  cachedBytesTotal += entry.bytes;
}

type SharpFactory = (input: Uint8Array | Buffer, options?: { failOn?: "none"; limitInputPixels?: number }) => {
  rotate: () => ReturnType<SharpFactory>;
  resize: (opts: {
    width: number;
    height: number;
    fit: "inside";
    withoutEnlargement: boolean;
  }) => ReturnType<SharpFactory>;
  webp: (opts: { quality: number; effort?: number }) => ReturnType<SharpFactory>;
  jpeg: (opts: { quality: number; mozjpeg?: boolean }) => ReturnType<SharpFactory>;
  png: (opts: { compressionLevel: number }) => ReturnType<SharpFactory>;
  toBuffer: () => Promise<Buffer>;
};

let sharpLoader: Promise<SharpFactory | null> | null = null;

async function loadSharp(): Promise<SharpFactory | null> {
  if (!sharpLoader) {
    sharpLoader = import("sharp")
      .then((m) => ((m as { default?: unknown }).default ?? m) as SharpFactory)
      .catch(() => null);
  }
  return sharpLoader;
}

function toArrayBufferBytes(buf: Uint8Array | Buffer): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(buf.byteLength);
  copy.set(buf);
  return copy;
}

/**
 * ย่อและแปลงรูปตอนเสิร์ฟจาก /api/media:
 * - ข้ามไฟล์วิดีโอ (.mp4/.webm), ไฟล์ .gif (รักษาอนิเมชัน) และไฟล์ที่เล็กอยู่แล้ว (<= 160 KB)
 * - ถ้าเบราว์เซอร์รองรับ image/webp จะแปลงเป็น WebP คุณภาพ 80 ขนาดไม่เกิน 1280px (ลดไฟล์ 3.17 MB เหลือ ~70 KB)
 */
export async function optimizeMediaForServe(
  cacheName: string,
  raw: Uint8Array | Buffer,
  mime: string,
  acceptHeader: string | null,
): Promise<{ data: Uint8Array<ArrayBuffer>; contentType: string }> {
  const isResizableImage =
    mime === "image/jpeg" || mime === "image/png" || mime === "image/webp";
  if (!isResizableImage || raw.byteLength <= SERVE_OPTIMIZE_THRESHOLD) {
    return { data: toArrayBufferBytes(raw), contentType: mime };
  }

  const wantsWebp = Boolean(acceptHeader && acceptHeader.includes("image/webp"));
  const cacheKey = `${cacheName}:${wantsWebp ? "webp" : "orig"}`;
  const hit = getCached(cacheKey);
  if (hit) return { data: hit.data, contentType: hit.contentType };

  const sharp = await loadSharp();
  if (!sharp) {
    return { data: toArrayBufferBytes(raw), contentType: mime };
  }

  try {
    let pipeline = sharp(raw, { failOn: "none", limitInputPixels: MAX_PIXELS }).rotate().resize({
      width: SERVE_MAX_DIM,
      height: SERVE_MAX_DIM,
      fit: "inside",
      withoutEnlargement: true,
    });

    let outType = mime;
    if (wantsWebp) {
      pipeline = pipeline.webp({ quality: 80, effort: 3 });
      outType = "image/webp";
    } else if (mime === "image/jpeg") {
      pipeline = pipeline.jpeg({ quality: 80, mozjpeg: true });
    } else if (mime === "image/png") {
      pipeline = pipeline.png({ compressionLevel: 8 });
    } else {
      pipeline = pipeline.webp({ quality: 80, effort: 3 });
    }

    const outBuf = await pipeline.toBuffer();
    if (outBuf.byteLength >= raw.byteLength) {
      const orig = toArrayBufferBytes(raw);
      setCached(cacheKey, { data: orig, contentType: mime, bytes: orig.byteLength });
      return { data: orig, contentType: mime };
    }

    const optimized = toArrayBufferBytes(outBuf);
    setCached(cacheKey, { data: optimized, contentType: outType, bytes: optimized.byteLength });
    return { data: optimized, contentType: outType };
  } catch {
    return { data: toArrayBufferBytes(raw), contentType: mime };
  }
}

/**
 * บีบอัดรูปตั้งแต่ขาอัปโหลดใน saveUpload (คงชนิดไฟล์เดิมไว้ให้ตรงกับนามสกุลไฟล์)
 */
export async function optimizeImageForStorage(
  raw: Buffer,
  mime: string,
): Promise<Buffer> {
  const isResizableImage =
    mime === "image/jpeg" || mime === "image/png" || mime === "image/webp";
  if (!isResizableImage || raw.byteLength <= UPLOAD_OPTIMIZE_THRESHOLD) {
    return raw;
  }

  const sharp = await loadSharp();
  if (!sharp) return raw;

  try {
    let pipeline = sharp(raw, { failOn: "none", limitInputPixels: MAX_PIXELS }).rotate().resize({
      width: UPLOAD_MAX_DIM,
      height: UPLOAD_MAX_DIM,
      fit: "inside",
      withoutEnlargement: true,
    });

    if (mime === "image/jpeg") {
      pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
    } else if (mime === "image/webp") {
      pipeline = pipeline.webp({ quality: 82, effort: 3 });
    } else {
      pipeline = pipeline.png({ compressionLevel: 8 });
    }

    const out = await pipeline.toBuffer();
    return out.byteLength < raw.byteLength ? out : raw;
  } catch {
    return raw;
  }
}
