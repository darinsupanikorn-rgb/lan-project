import { NextResponse } from "next/server";
import { runNotificationDigest } from "@/lib/notify-digest";

export const dynamic = "force-dynamic";

/**
 * สรุปการแจ้งเตือนรายวัน (Vercel Cron)
 * - guarded ด้วย CRON_SECRET แบบเดียวกับ /api/cron/check-links
 * - ?dry=1 (ต้องมี secret) = คำนวณสรุปแต่ไม่ส่งอีเมลและไม่เขียน DB ใช้ทดสอบได้ปลอดภัย
 */
export async function GET(req: Request) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (secret) {
    if (req.headers.get("authorization") !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "cron secret not configured" }, { status: 401 });
  }

  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const result = await runNotificationDigest({ dry });
  return NextResponse.json(result);
}
