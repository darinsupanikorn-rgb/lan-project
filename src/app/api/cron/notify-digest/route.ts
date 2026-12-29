import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { runNotificationDigest } from "@/lib/notify-digest";

export const dynamic = "force-dynamic";

/**
 * สรุปการแจ้งเตือนรายวัน (Vercel Cron)
 * - guarded ด้วย CRON_SECRET แบบเดียวกับ /api/cron/check-links
 * - ?dry=1 (ต้องมี secret) = คำนวณสรุปแต่ไม่ส่งอีเมลและไม่เขียน DB ใช้ทดสอบได้ปลอดภัย
 */
export async function GET(req: Request) {
  const denied = verifyCronRequest(req);
  if (denied) return denied;

  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const result = await runNotificationDigest({ dry });
  return NextResponse.json(result);
}
