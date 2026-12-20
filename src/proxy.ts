import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * โหมดเดโมชั่วคราว (DEMO_LOCK=1):
 * เปิดเฉพาะหน้าแรกและหน้าที่เข้าถึงได้จากการ์ด/ข่าว/มินิเกม
 * หน้าอื่น (ล็อกอิน/สมัคร/ตั้งค่า/แชท/โปรไฟล์ส่วนตัว/แก้ไข/แอดมิน/ไฟล์เดโม) ตอบหน้าจอ "ปิดชั่วคราว"
 * กันการดาวน์โหลดไฟล์เดโมด้วย (ทุก path ที่ไม่อยู่ใน allowlist ถูกปิด รวมถึง /demos/*)
 *
 * bypass สำหรับเจ้าของ: เปิด /?key=<DEMO_LOCK_KEY> ครั้งเดียว แล้ว cookie จะช่วยให้เข้าทุกหน้าได้ 12 ชม.
 */
const ALLOW: RegExp[] = [
  /^\/$/,
  /^\/locked$/,
  /^\/apps/,
  /^\/c\//,
  /^\/news/,
  /^\/game/,
  /^\/play\//,
  /^\/p\//,
  /^\/search/,
];

const PASS_COOKIE = "sila_demo_pass";

export function proxy(req: NextRequest) {
  if (process.env.DEMO_LOCK !== "1") return NextResponse.next();

  const { pathname, searchParams } = req.nextUrl;
  const key = process.env.DEMO_LOCK_KEY;
  // cookie ต้องเซ็นด้วยคีย์ ไม่ใช่ค่าคงที่ (กันการปลอม Cookie ง่าย ๆ)
  const passValue = key
    ? createHmac("sha256", key).update("demo-pass").digest("hex").slice(0, 32)
    : null;

  // เจ้าของเปิดด้วย ?key=... ครั้งเดียว แล้วได้ cookie ผ่านชั่วคราว
  if (key && passValue && searchParams.get("key") === key) {
    const res = NextResponse.next();
    res.cookies.set(PASS_COOKIE, passValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  }

  const passed = !!passValue && req.cookies.get(PASS_COOKIE)?.value === passValue;
  if (passed || ALLOW.some((re) => re.test(pathname))) {
    const res = NextResponse.next();
    if (!passed) res.headers.set("X-Robots-Tag", "noindex");
    return res;
  }

  const res = NextResponse.rewrite(new URL("/locked", req.url));
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon|logo|manifest|sw.js|uploads|hook-studio-cover|robots.txt|sitemap.xml).*)",
  ],
};
