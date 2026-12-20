import type { MetadataRoute } from "next";

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lan-project-eight.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/admin/",
        "/api/",
        "/settings",
        "/chat",
        "/login",
        "/register",
        "/welcome",
        "/forgot",
        "/reset",
      ],
    },
    sitemap: `${BASE}/sitemap.xml`,
  };
}
