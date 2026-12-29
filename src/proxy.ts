import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  VISITOR_COOKIE,
  createSignedVisitorId,
  verifySignedVisitorId,
  visitorCookieOptions,
} from "@/lib/visitor-id";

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
  /^\/api\/game\/play/,
  /^\/play\//,
  /^\/p\//,
  /^\/search/,
];

const PASS_COOKIE = "sila_demo_pass";

function isLocalHost(host: string): boolean {
  const t = host.trim().toLowerCase();
  if (t.startsWith("[")) {
    const close = t.indexOf("]");
    return close > 0 && t.slice(1, close) === "::1";
  }
  if (t.split(":").length > 2) return t === "::1";
  const h = t.split(":")[0];
  return h === "localhost" || h === "127.0.0.1";
}

/**
 * สร้าง Content-Security-Policy แบบ Nonce ต่อคำขอ:
 * - ตัด 'unsafe-inline' และ 'unsafe-eval' ออกจาก script-src บน Production
 * - Next.js 16 อ่าน nonce จาก Content-Security-Policy ของ request headers ไปใส่ใน <script> ของ framework อัตโนมัติ
 * - ใส่ 'wasm-unsafe-eval' เพื่อให้ WASM ของเกมคณิต (mathQuestions.ts) compile ได้โดยไม่ต้องเปิด eval ของ JS
 * - /demos/* ใส่ 'nonce-...' ไว้ด้วยเผื่อ route ถูกใช้ rewrite ไปหน้า /locked หรือ 404 ซึ่งเป็น Next HTML
 */
function buildCsp(nonce: string, pathname: string, isLocal: boolean): string {
  const isProd = process.env.NODE_ENV === "production";
  const isDev = process.env.NODE_ENV === "development";
  const scriptSrc = pathname.startsWith("/demos/")
    ? `script-src 'self' 'nonce-${nonce}' https://cdnjs.cloudflare.com 'wasm-unsafe-eval'`
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`;

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isProd && !isLocal ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** ออกคุกกี้ sila_vid แบบเซ็น HMAC เฉพาะตอนเปิดหน้าเว็บด้วย GET (สคริปต์ยิง POST ตรงจะไม่มีคุกกี้นี้) */
function ensureVisitorCookie(req: NextRequest, res: NextResponse): NextResponse {
  if (req.method !== "GET") return res;
  if (req.headers.get("next-router-prefetch") || req.headers.get("purpose") === "prefetch") {
    return res;
  }
  const existing = req.cookies.get(VISITOR_COOKIE)?.value;
  if (!verifySignedVisitorId(existing)) {
    res.cookies.set(VISITOR_COOKIE, createSignedVisitorId(), visitorCookieOptions());
  }
  return res;
}

export function proxy(req: NextRequest) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const local = isLocalHost(host || req.nextUrl.hostname);

  // บังคับ HTTPS บน Production (กันการเข้าผ่าน http:// ไม่เข้ารหัส)
  if (process.env.NODE_ENV === "production") {
    const proto = req.headers.get("x-forwarded-proto");
    if (proto === "http" && host && !local) {
      const httpsUrl = new URL(req.nextUrl.pathname + req.nextUrl.search, `https://${host}`);
      return NextResponse.redirect(httpsUrl, 308);
    }
  }

  // คำนวณ nonce/CSP ครั้งเดียวก่อนแยก branch DEMO_LOCK เพื่อให้ทุก response (ทั้งปกติ, lock bypass, ไปถึง /locked) มี CSP nonce ครบ
  const { pathname, searchParams } = req.nextUrl;
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, pathname, local);

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  if (process.env.DEMO_LOCK !== "1") {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", csp);
    return ensureVisitorCookie(req, res);
  }

  const key = process.env.DEMO_LOCK_KEY;
  // cookie ต้องเซ็นด้วยคีย์ ไม่ใช่ค่าคงที่ (กันการปลอม Cookie ง่าย ๆ)
  const passValue = key
    ? createHmac("sha256", key).update("demo-pass").digest("hex").slice(0, 32)
    : null;

  // เจ้าของเปิดด้วย ?key=... ครั้งเดียว แล้วได้ cookie ผ่านชั่วคราว
  if (key && passValue && searchParams.get("key") === key) {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", csp);
    res.cookies.set(PASS_COOKIE, passValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return ensureVisitorCookie(req, res);
  }

  const passed = !!passValue && req.cookies.get(PASS_COOKIE)?.value === passValue;
  if (passed || ALLOW.some((re) => re.test(pathname))) {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set("Content-Security-Policy", csp);
    if (!passed) res.headers.set("X-Robots-Tag", "noindex");
    return ensureVisitorCookie(req, res);
  }

  const res = NextResponse.rewrite(new URL("/locked", req.url), {
    request: { headers: requestHeaders },
  });
  res.headers.set("Content-Security-Policy", csp);
  res.headers.set("X-Robots-Tag", "noindex");
  return ensureVisitorCookie(req, res);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon|logo|manifest|sw.js|uploads|hook-studio-cover|robots.txt|sitemap.xml).*)",
  ],
};
