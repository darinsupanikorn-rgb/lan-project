import "./server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/** เปรียบเทียบสตริงแบบ constant-time โดยไม่รั่วความยาวของ secret */
export function constantTimeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * ตรวจสิทธิ์ Cron Request ด้วย CRON_SECRET แบบ constant-time
 * - Production ต้องตั้ง CRON_SECRET เสมอ (fail-closed)
 * - คืน NextResponse(401) เมื่อไม่ผ่าน หรือ null เมื่ออนุญาตให้ทำงานต่อ
 */
export function verifyCronRequest(req: Request): NextResponse | null {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "cron secret not configured" }, { status: 401 });
    }
    return null;
  }
  const auth = req.headers.get("authorization") ?? "";
  if (!constantTimeEqual(auth, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}
