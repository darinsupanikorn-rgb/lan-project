import type { MetadataRoute } from "next";
import { db } from "@/lib/db";

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://lan-project-eight.vercel.app";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const projects = await db
    .prepare(
      `SELECT slug, COALESCE(published_at, updated_at) AS changed
       FROM projects
       WHERE COALESCE(moderation_status, 'approved') = 'approved'
       ORDER BY changed DESC NULLS LAST
       LIMIT 500`,
    )
    .all<{ slug: string; changed: string | Date | null }>();

  const profiles = await db
    .prepare("SELECT username FROM users ORDER BY created_at DESC LIMIT 500")
    .all<{ username: string }>();

  const stamp = (v: string | Date | null | undefined) =>
    v ? new Date(v) : undefined;

  return [
    { url: `${BASE}/`, changeFrequency: "daily", priority: 1 },
    { url: `${BASE}/apps`, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE}/developers`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${BASE}/game`, changeFrequency: "weekly", priority: 0.5 },
    ...projects.map((p) => ({
      url: `${BASE}/p/${p.slug}`,
      lastModified: stamp(p.changed),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...profiles.map((u) => ({
      url: `${BASE}/u/${u.username}`,
      changeFrequency: "weekly" as const,
      priority: 0.4,
    })),
  ];
}
