import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// CSP พื้นฐานสำหรับไฟล์ static / asset ที่ไม่ผ่าน proxy.ts (เช่น /uploads/**, /sw.js, /robots.txt)
// ส่วนหน้าเว็บทั้งหมดที่ผ่าน src/proxy.ts จะถูกตั้งทับด้วย Nonce-based CSP แบบสุ่มต่อคำขอ
const fallbackCspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval'${isProd ? "" : " 'unsafe-eval'"}`,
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
];

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: fallbackCspDirectives.join("; "),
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
      { pathname: "/uploads/**" },
      { pathname: "/logo.png" },
      { pathname: "/hook-studio-cover.jpg" },
    ],
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async rewrites() {
    return {
      // ยกเว้นไฟล์รูปหมวดหมู่ของระบบใน public/uploads/ (category-*.webp, meta-*.webp)
      // ให้เสิร์ฟตรงจาก Vercel Edge Static CDN ไม่ต้องวิ่งอ้อมเข้า Serverless Function /api/media
      beforeFiles: [
        {
          source:
            "/uploads/:path((?!category-[a-z0-9-]+\\.webp$|meta-(?:creative|edu|game|health|money|music|tools|travel)\\.webp$).*)",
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
