import { headers } from "next/headers";

/**
 * IP ของผู้เรียกสำหรับ rate limit
 *
 * ลำดับความน่าเชื่อถือ — ใช้ตัวที่ผู้เรียกปลอมไม่ได้ก่อนเสมอ:
 *  1. x-vercel-forwarded-for — Vercel ตั้งเอง แก้จากฝั่ง client ไม่ได้
 *  2. x-real-ip — Vercel/proxy ส่วนใหญ่ตั้งทับ
 *  3. x-forwarded-for "ตัวขวาสุด" — proxy ต่อท้าย IP ที่มันเห็นจริงจากปลายทาง
 *     ⚠️ ห้ามใช้ตัวแรก/ซ้ายสุด: ค่านั้นคือค่าที่ client ส่งมา และจะกลายเป็น
 *     ค่าปลอมได้ทันทีเมื่อมี proxy/tunnel (Cloudflare, nginx) ต่อท้าย header
 *  4. ค่าที่ไม่ใช่รูป IP → "local" (ไม่ใช้ค่าดิบจาก client เป็นคีย์)
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for") ?? "";
  const candidate =
    h.get("x-vercel-forwarded-for")?.split(",").at(-1)?.trim() ||
    h.get("x-real-ip")?.trim() ||
    forwarded.split(",").at(-1)?.trim() ||
    "";
  return /^[0-9a-fA-F:.]+$/.test(candidate) ? candidate : "local";
}
