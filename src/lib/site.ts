/**
 * ค่ากลางของโดเมนและข้อมูลหลักสำหรับ SEO / OpenGraph / Sitemap / Robots
 */

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://www.lanprojects.com"
).replace(/\/+$/, "");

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
