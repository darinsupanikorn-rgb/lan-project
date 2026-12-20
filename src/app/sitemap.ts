import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [projects, profiles] = await Promise.all([
    db
      .prepare(
        `SELECT p.slug, COALESCE(p.updated_at, p.published_at) AS changed
         FROM projects p
         JOIN users u ON u.id = p.author_id
         WHERE COALESCE(p.moderation_status, 'approved') = 'approved'
           AND u.visibility = 'public'
           AND COALESCE(u.banned, 0) = 0
         ORDER BY changed DESC NULLS LAST
         LIMIT 500`,
      )
      .all<{ slug: string; changed: string | Date | null }>(),
    db
      .prepare(
        `SELECT username
         FROM users
         WHERE visibility = 'public' AND COALESCE(banned, 0) = 0
         ORDER BY created_at DESC
         LIMIT 500`,
      )
      .all<{ username: string }>(),
  ]);

  const stamp = (v: string | Date | null | undefined) =>
    v ? new Date(v) : undefined;

  return [
    { url: `${SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/apps`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/developers`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE_URL}/game`, changeFrequency: "weekly", priority: 0.5 },
    ...projects.map((p) => ({
      url: `${SITE_URL}/p/${p.slug}`,
      lastModified: stamp(p.changed),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...profiles.map((u) => ({
      url: `${SITE_URL}/u/${u.username}`,
      changeFrequency: "weekly" as const,
      priority: 0.4,
    })),
  ];
}
