/* ------------------------------------------------------------
   Shared types, helpers และ SQL fragments ของ queries
   (แยกจาก src/lib/queries.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { adminSqlList } from "../admin";
import { db } from "../db";
import { sanitizeExternalHref } from "../links";

/* ------------------------------------------------------------
   Types ที่หน้าเว็บใช้
   ------------------------------------------------------------ */

export type UserRole = "viewer" | "developer" | "both";

export type UserView = {
  id: string;
  username: string;
  name: string;
  initial: string;
  bio: string;
  skills: string[];
  links: { label: string; href: string }[];
  avatar: [string, string];
  avatarUrl: string;
  coverUrl: string;
  usernameChangedAt: string;
  verified: boolean;
  followers: number;
  following: number;
  projects: number;
  role: UserRole;
  track: string;
  age: number;
  memberNo: number;
  devRank: number;
  forks: number;
  forkedBy: number;
  trust: number;
  ratingAvg: number;
  ratingCount: number;
  viewsTotal: number;
  playsTotal: number;
  onboarded: boolean;
  interests: string[];
  conduct: number;
  banned: boolean;
  email: string;
  phone: string;
  hasPassword: boolean;
  twofa: boolean;
  socialGoogle: boolean;
  socialLine: boolean;
  notifyEmail: boolean;
  notifySystem: boolean;
  notifyApp: boolean;
  lang: string;
  timezone: string;
  themePref: "light" | "dark" | "system";
  visibility: "public" | "followers" | "private";
  cookiesOk: boolean;
};

export type ProjectView = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  problem: string;
  category: string;
  status: "live" | "building" | "idea";
  free: boolean;
  emoji: string;
  gradient: string;
  likes: number;
  comments: number;
  views: number;
  plays: number;
  forks: number;
  published: string;
  updated: string;
  pinned: boolean;
  tech: string[];
  features: string[];
  coverUrl: string;
  videoUrl: string;
  gallery: string[];
  verifiedAt: string;
  author: UserView;
  links: { kind: string; label: string; href: string }[];
  liked: boolean;
  forked: boolean;
  linkStatus: string;
  moderationStatus: string;
};

export type CommentView = {
  id: string;
  body: string;
  createdAt: string;
  author: UserView;
  likes: number;
  likedByMe: boolean;
  replies: CommentView[];
};

/* ------------------------------------------------------------
   helpers
   ------------------------------------------------------------ */

export function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export type UserRow = {
  id: string;
  username: string;
  name: string;
  initial: string;
  bio: string | null;
  skills: string | null;
  links: string | null;
  avatar_a: string;
  avatar_b: string;
  verified: number;
  email: string | null;
  phone: string | null;
  password_hash: string | null;
  twofa: number | null;
  social_google: number | null;
  social_line: number | null;
  notify_email: number | null;
  notify_system: number | null;
  notify_app: number | null;
  lang: string | null;
  timezone: string | null;
  theme: string | null;
  visibility: string | null;
  cookies_ok: number | null;
  role: string | null;
  track: string | null;
  age: number | null;
  avatar_url: string | null;
  cover_url: string | null;
  username_changed_at: string | null;
  followers: number;
  following: number;
  projects: number;
  forks: number;
  forked_by: number;
  member_no: number;
  rating_avg: number;
  rating_count: number;
  onboarded: number | null;
  interests: string | null;
  views_total: number;
  plays_total: number;
  conduct: number | null;
  banned: number | null;
};

export const USER_SELECT = `
  SELECT u.*,
    (SELECT COUNT(*) FROM follows WHERE following_id = u.id) AS followers,
    (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) AS following,
    (SELECT COUNT(*) FROM projects WHERE author_id = u.id AND coalesce(moderation_status, 'approved') = 'approved') AS projects,
    (SELECT COUNT(*) FROM forks WHERE user_id = u.id) AS forks,
    (SELECT COUNT(*) FROM forks f JOIN projects p ON p.id = f.project_id WHERE p.author_id = u.id) AS forked_by,
    (SELECT COUNT(*) FROM users u2
      WHERE u2.created_at < u.created_at
         OR (u2.created_at = u.created_at AND u2.id < u.id)) + 1 AS member_no,
    COALESCE((SELECT AVG(stars)::float FROM profile_ratings WHERE target_id = u.id), 0) AS rating_avg,
    (SELECT COUNT(*) FROM profile_ratings WHERE target_id = u.id) AS rating_count,
    (SELECT done FROM onboarding WHERE user_id = u.id) AS onboarded,
    (SELECT interests FROM onboarding WHERE user_id = u.id) AS interests,
    (SELECT COALESCE(SUM(views), 0)::int FROM projects WHERE author_id = u.id AND coalesce(moderation_status, 'approved') = 'approved') AS views_total,
    (SELECT COALESCE(SUM(plays), 0)::int FROM projects WHERE author_id = u.id AND coalesce(moderation_status, 'approved') = 'approved') AS plays_total
  FROM users u
`;

/* อันดับนักพัฒนา: like ×3 + คอมเมนต์ ×2 + รีโปรเจค ×4 + ผลงาน ×5 (คำนวณแบบ Set-based CTE + Cache ข้าม Request) */

const loadCachedRankRecord = unstable_cache(
  async (): Promise<Record<string, number>> => {
    const rows = await db
      .prepare(
        `WITH proj_stats AS (
           SELECT
             p.id,
             p.author_id,
             COALESCE(l.cnt, 0) * 3 + COALESCE(c.cnt, 0) * 2 + COALESCE(f.cnt, 0) * 4 + 5 AS pts
           FROM projects p
           LEFT JOIN (SELECT project_id, COUNT(*)::int AS cnt FROM likes GROUP BY project_id) l ON l.project_id = p.id
           LEFT JOIN (SELECT project_id, COUNT(*)::int AS cnt FROM comments GROUP BY project_id) c ON c.project_id = p.id
           LEFT JOIN (SELECT project_id, COUNT(*)::int AS cnt FROM forks GROUP BY project_id) f ON f.project_id = p.id
           WHERE coalesce(p.moderation_status, 'approved') = 'approved'
         )
         SELECT u.id, COALESCE(SUM(ps.pts), 0)::int AS score
         FROM users u
         LEFT JOIN proj_stats ps ON ps.author_id = u.id
         WHERE u.role IN ('developer', 'both') OR ps.id IS NOT NULL
         GROUP BY u.id`,
      )
      .all<{ id: string; score: number }>();

    const sorted = rows.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
    const out: Record<string, number> = {};
    for (let i = 0; i < sorted.length; i++) {
      out[sorted[i].id] = i + 1;
    }
    return out;
  },
  ["dev-ranks-v1"],
  { revalidate: 120, tags: ["ranks", "home-feed"] },
);

export const rankTable = cache(async (): Promise<Record<string, number>> => {
  return loadCachedRankRecord();
});

function sanitizeUserLinks(raw: { label: string; href: string }[]): { label: string; href: string }[] {
  const out: { label: string; href: string }[] = [];
  for (const item of raw) {
    if (!item || typeof item.href !== "string") continue;
    const safeHref = sanitizeExternalHref(item.href);
    if (!safeHref) continue;
    out.push({ label: String(item.label || safeHref).slice(0, 200), href: safeHref });
  }
  return out;
}

export function toUser(row: UserRow, devRank: number, ownSettings = false, profileVisible = false): UserView {
  const show = ownSettings || profileVisible || row.visibility === "public";
  const bio = show ? row.bio ?? "" : "";
  const skills = show ? parseJson<string[]>(row.skills, []) : [];
  const links = show ? sanitizeUserLinks(parseJson<{ label: string; href: string }[]>(row.links, [])) : [];

  let trust = 2.4;
  if (row.verified === 1) trust += 0.5;
  if (bio) trust += 0.3;
  if (skills.length) trust += 0.25;
  if (links.length) trust += 0.25;
  if (row.projects >= 1) trust += 0.4;
  if (row.projects >= 3) trust += 0.4;
  if (row.followers >= 3) trust += 0.3;
  if (row.forked_by >= 1) trust += 0.3;
  trust = Math.min(5, Math.round(trust * 10) / 10);

  const role = (["viewer", "developer", "both"] as const).includes(row.role as UserRole)
    ? (row.role as UserRole)
    : "both";

  return {
    id: row.id,
    username: row.username,
    name: row.name,
    initial: row.initial,
    bio,
    skills,
    links,
    avatar: [row.avatar_a, row.avatar_b],
    avatarUrl: show ? row.avatar_url ?? "" : "",
    coverUrl: show ? row.cover_url ?? "" : "",
    usernameChangedAt: row.username_changed_at ?? "",
    verified: row.verified === 1,
    followers: row.followers,
    following: row.following,
    projects: row.projects,
    role,
    track: show ? row.track ?? "" : "",
    age: show ? row.age ?? 0 : 0,
    memberNo: row.member_no,
    devRank,
    forks: row.forks,
    forkedBy: row.forked_by,
    trust,
    ratingAvg: Math.round((row.rating_avg ?? 0) * 10) / 10,
    ratingCount: row.rating_count,
    onboarded: row.onboarded === 1,
    interests: ownSettings ? parseJson<string[]>(row.interests, []) : [],
    viewsTotal: row.views_total ?? 0,
    playsTotal: row.plays_total ?? 0,
    conduct: row.conduct ?? 100,
    banned: row.banned === 1,
    email: ownSettings ? row.email ?? "" : "",
    phone: ownSettings ? row.phone ?? "" : "",
    hasPassword: ownSettings && Boolean(row.password_hash),
    twofa: ownSettings && row.twofa === 1,
    socialGoogle: ownSettings && row.social_google === 1,
    socialLine: ownSettings && row.social_line === 1,
    notifyEmail: ownSettings && row.notify_email !== 0,
    notifySystem: ownSettings && row.notify_system !== 0,
    notifyApp: ownSettings && row.notify_app !== 0,
    lang: row.lang ?? "th",
    timezone: row.timezone ?? "Asia/Bangkok",
    themePref: (row.theme as UserView["themePref"]) ?? "system",
    visibility: (row.visibility as UserView["visibility"]) ?? "public",
    cookiesOk: row.cookies_ok !== 0,
  };
}

/* ------------------------------------------------------------
   Projects & Quality Gate / Author Cap
   ------------------------------------------------------------ */

export type ProjectRow = {
  id: string;
  slug: string;
  author_id: string;
  title: string;
  tagline: string;
  description: string | null;
  problem: string | null;
  category: string;
  status: string;
  free: number;
  emoji: string | null;
  gradient: string;
  published_at: string;
  updated_at: string;
  pinned: number;
  tech: string | null;
  features: string | null;
  cover_url: string | null;
  video_url: string | null;
  gallery: string | null;
  verified_at: string | null;
  link_status: string | null;
  moderation_status: string | null;
  likes: number;
  comments: number;
  views: number;
  plays: number;
  forks: number;
};

// One bound viewer ID; NULL represents a guest. Unknown visibility fails closed.

export const visibleOwner = `(u.visibility = 'public' OR u.id = viewer.id OR
  (u.visibility = 'followers' AND EXISTS (SELECT FROM follows WHERE following_id=u.id AND follower_id=viewer.id)))`;

export const visibleProjects = `(SELECT pr.* FROM projects pr JOIN users u ON u.id=pr.author_id
  CROSS JOIN (
    SELECT v.id,
      (v.id IS NOT NULL AND EXISTS (
        SELECT 1 FROM users au WHERE au.id = v.id AND (au.role = 'admin' OR au.username IN (${adminSqlList()}))
      )) AS is_admin
    FROM (SELECT ?::text AS id) v
  ) viewer
  WHERE ${visibleOwner}
    AND (coalesce(pr.moderation_status, 'approved') = 'approved' OR pr.author_id = viewer.id OR viewer.is_admin))`;

/** สำหรับดึงโปรเจคเดี่ยว (getProject / getProjectById) — ใช้ Index Probe ตรงเฉพาะ 1 โปรเจค */

export const SINGLE_PROJECT_SELECT = `
  SELECT p.*,
    (SELECT COUNT(*) FROM likes l WHERE l.project_id = p.id) AS likes,
    (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) AS comments,
    (SELECT COUNT(*) FROM forks f WHERE f.project_id = p.id) AS forks
  FROM ${visibleProjects} p
`;

/** สำหรับดึงหลายโปรเจคและเรียงตามยอดนิยม — รวมยอดด้วย LEFT JOIN รอบเดียว ไม่ต้องรัน Subquery ซ้ำทุกแถวใน SELECT และ ORDER BY */

export const PROJECT_SELECT = `
  SELECT p.*,
    COALESCE(lc.cnt, 0)::int AS likes,
    COALESCE(cc.cnt, 0)::int AS comments,
    COALESCE(fc.cnt, 0)::int AS forks
  FROM ${visibleProjects} p
  LEFT JOIN (SELECT project_id, COUNT(*)::int AS cnt FROM likes GROUP BY project_id) lc ON lc.project_id = p.id
  LEFT JOIN (SELECT project_id, COUNT(*)::int AS cnt FROM comments GROUP BY project_id) cc ON cc.project_id = p.id
  LEFT JOIN (SELECT project_id, COUNT(*)::int AS cnt FROM forks GROUP BY project_id) fc ON fc.project_id = p.id
`;

export const POPULARITY = `(COALESCE(lc.cnt, 0) * 3 + COALESCE(cc.cnt, 0) * 2)`;

export function sanitizeProjectLinks(
  rows: { kind: string; label: string | null; href: string | null }[],
): ProjectView["links"] {
  const out: ProjectView["links"] = [];
  for (const l of rows) {
    const rawHref = String(l.href ?? "").trim();
    if (!rawHref || rawHref === "#") continue;
    const safeHref = sanitizeExternalHref(rawHref);
    if (!safeHref) continue;
    out.push({
      kind: String(l.kind),
      label: String(l.label ?? ""),
      href: safeHref,
    });
  }
  return out;
}

export function buildProject(
  row: ProjectRow,
  author: UserView,
  links: ProjectView["links"],
  liked: boolean,
  forked: boolean,
): ProjectView {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    tagline: row.tagline,
    description: row.description ?? "",
    problem: row.problem ?? "",
    category: row.category,
    status: (row.status as ProjectView["status"]) ?? "live",
    free: row.free === 1,
    emoji: row.emoji ?? "",
    gradient: row.gradient,
    likes: row.likes,
    comments: row.comments,
    views: row.views ?? 0,
    plays: row.plays ?? 0,
    forks: row.forks ?? 0,
    published: row.published_at,
    updated: row.updated_at,
    pinned: row.pinned === 1,
    tech: parseJson<string[]>(row.tech, []),
    features: parseJson<string[]>(row.features, []),
    coverUrl: row.cover_url ?? "",
    videoUrl: row.video_url ?? "",
    gallery: parseJson<string[]>(row.gallery, []),
    verifiedAt: row.verified_at ?? "",
    author: author!,
    links,
    liked,
    forked,
    linkStatus: row.link_status ?? "unknown",
    moderationStatus: row.moderation_status ?? "approved",
  };
}

export async function isFollowing(followerId: string, followingId: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare("SELECT 1 AS x FROM follows WHERE follower_id = ? AND following_id = ?")
      .get(followerId, followingId),
  );
}
