import type { NextConfig } from "next";
import { PACKAGED_UPLOAD_FILES } from "./src/lib/categoryImages";

const packagedUploadPattern = PACKAGED_UPLOAD_FILES.map((f) =>
  f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
).join("|");

const isProd = process.env.NODE_ENV === "production";

const cspDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
];

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: cspDirectives.join("; "),
  },
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  images: {
    // รูปที่อัปโหลดถูกเสิร์ฟผ่าน /uploads/** (rewrite ไป /api/media) และไฟล์ใน public/
    localPatterns: [
      { pathname: '/uploads/**' },
      { pathname: '/logo.png' },
      { pathname: '/hook-studio-cover.jpg' },
    ],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async rewrites() {
    return {
      // ยกเว้นเฉพาะไฟล์รูปหมวดหมู่ของระบบที่ระบุไว้ใน PACKAGED_UPLOAD_FILES เท่านั้น
      // (ใช้แหล่งข้อมูลเดียวกับ /api/media เพื่อไม่ให้ regex กว้างกว่าไฟล์จริง)
      beforeFiles: [
        {
          source: `/uploads/:path((?!(?:${packagedUploadPattern})$).*)`,
          destination: "/api/media/:path",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  serverExternalPackages: ["pg", "sharp"],
  experimental: {
    serverActions: { bodySizeLimit: "16mb" },
    // dynamic: 0 — ห้าม replay หน้า dynamic จาก client cache ข้ามแท็บ
    // (เดิม dynamic: 30 ทำให้แท็บที่ค้างอยู่แสดงหน้า/ประวัติของผู้ใช้คนเดิมหลัง logout ในแท็บอื่นได้)
    // static: 300 — ไฟล์ static ยัง cache ได้ตามเดิม
    staleTimes: { dynamic: 0, static: 300 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
