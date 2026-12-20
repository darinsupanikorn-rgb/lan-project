import type { NextConfig } from "next";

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
    return { beforeFiles: [{ source: '/uploads/:path*', destination: '/api/media/:path*' }], afterFiles: [], fallback: [] };
  },
  serverExternalPackages: ["pg"],
  experimental: {
    serverActions: { bodySizeLimit: "16mb" },
    // เก็บหน้าเพจที่เพิ่งเปิดไว้ 30 วิใน client cache → เปลี่ยนหน้าไปกลับไม่ต้องโหลดใหม่ทุกครั้ง
    // (การกระทำที่แก้ข้อมูลเรียก revalidatePath อยู่แล้ว จึงเห็นของใหม่ทันที)
    staleTimes: { dynamic: 30, static: 300 },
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
