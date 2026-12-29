/**
 * ค่ากลางของโดเมนและข้อมูลหลักสำหรับ SEO / OpenGraph / Sitemap / Robots / ลิงก์อีเมลความปลอดภัย
 */

const DEFAULT_SITE_URL = "https://www.lanprojects.com";

/**
 * บังคับให้ SITE_URL เป็น origin คงที่ที่ผ่านการตรวจโครงสร้าง URL แล้วเท่านั้น (ตัด path/query/userinfo ทิ้งเสมอ)
 * อนุญาต http:// เฉพาะ localhost / 127.0.0.1 ตอนพัฒนา ส่วนโดเมนจริงบังคับ https:// เสมอ
 * เพื่อป้องกันการส่งลิงก์รีเซ็ตรหัสผ่านออกไปยัง URL ที่ผิดรูปแบบหรือไม่เข้ารหัส
 */
export function resolveSiteOrigin(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return DEFAULT_SITE_URL;
  try {
    const parsed = new URL(trimmed);
    const isLocal =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "[::1]";
    if (parsed.protocol === "https:") return parsed.origin;
    if (parsed.protocol === "http:" && isLocal) return parsed.origin;
    if (parsed.protocol === "http:" && !isLocal) {
      return `https://${parsed.host}`;
    }
  } catch {
    // ค่า env ผิดรูปแบบ → ใช้โดเมนหลักที่ปลอดภัยเสมอ
  }
  return DEFAULT_SITE_URL;
}

export const SITE_URL = resolveSiteOrigin(process.env.NEXT_PUBLIC_SITE_URL);

export const SITE_NAME = "Lan Project";
export const SITE_DEFAULT_TITLE = "Lan Project — space ของ นักพัฒนา และคนทั่วไป";
export const SITE_DESCRIPTION =
  "รวมโปรเจคที่นักพัฒนาไทยสร้างขึ้น ค้นด้วยปัญหาที่คุณมี แล้วลองใช้ได้ทันที";

/** แปลง path ภายในหรือ URL เต็มให้เป็น absolute HTTPS URL สำหรับ OG / Canonical */
export function absoluteUrl(pathOrUrl: string): string {
  const v = pathOrUrl.trim();
  if (!v) return SITE_URL;
  if (/^https:\/\//i.test(v)) return v;
  if (/^http:\/\//i.test(v)) return v.replace(/^http:\/\//i, "https://");
  return `${SITE_URL}${v.startsWith("/") ? v : `/${v}`}`;
}
