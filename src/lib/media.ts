import { isInternalPath, sanitizeExternalHref } from "./links";

export type VideoEmbed =
  | { kind: "youtube"; src: string }
  | { kind: "file"; src: string }
  | { kind: "link"; src: string }
  | null;

export function parseVideo(url: string): VideoEmbed {
  const u = (url ?? "").trim();
  if (!u) return null;

  // ไฟล์ที่อัปโหลดในระบบเอง
  if (/^\/uploads\/[a-z0-9-]+\.(mp4|webm)$/i.test(u) && isInternalPath(u)) {
    return { kind: "file", src: u };
  }

  // บังคับผ่านตัวกรอง HTTPS สาธารณะก่อนเสมอ (กัน javascript:, data:, http://localhost ฝัง XSS ใน <a href>)
  const safe = sanitizeExternalHref(u);
  if (!safe) return null;

  if (/\.(mp4|webm)(\?|$)/i.test(safe)) {
    return { kind: "file", src: safe };
  }

  const yt = safe.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { kind: "youtube", src: `https://www.youtube.com/embed/${yt[1]}` };

  return { kind: "link", src: safe };
}

/**
 * แนบขนาดเป้าหมาย (?w=96|480|960|1280) ให้ไฟล์รูปที่อัปโหลดในระบบ (/uploads/*)
 * เพื่อให้ /api/media ย่อเป็น WebP ขนาดพอดีกับจุดแสดงผลจริง (ข้ามไฟล์ static ของระบบและ URL ภายนอก)
 */
export function sizedMediaUrl(url: string, width: 96 | 480 | 960 | 1280): string {
  if (!url) return "";
  if (
    /^\/uploads\/(?!category-[a-z0-9-]+\.webp$|meta-(?:creative|edu|game|health|money|music|tools|travel)\.webp$)[a-z0-9-]+\.(png|jpe?g|webp)$/i.test(
      url,
    )
  ) {
    return `${url}?w=${width}`;
  }
  return url;
}
