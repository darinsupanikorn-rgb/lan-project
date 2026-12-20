import { headers } from "next/headers";

/**
 * IP ของผู้เรียกสำหรับ rate limit
 * (บน Vercel ใช้ segment แรกของ x-forwarded-for; นอกนั้นถือเป็น local)
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}
