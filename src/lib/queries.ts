import { createHash, randomBytes } from "node:crypto";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { adminSqlList } from "./admin";
import { db, uid } from "./db";
import { hiddenUsernames } from "./hidden-users";
import { hasValidLiveLink, sanitizeExternalHref } from "./links";
import { PLAYABLES } from "./playables";
import { expandQuery, POPULAR_QUERIES, termMatchesText, thaiSegments } from "./search";
import { weekId, weekLabel } from "./week";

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

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

type UserRow = {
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

const USER_SELECT = `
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

const rankTable = cache(async (): Promise<Record<string, number>> => {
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

function toUser(row: UserRow, devRank: number, ownSettings = false, profileVisible = false): UserView {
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
    interests: show ? parseJson<string[]>(row.interests, []) : [],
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
   Users
   ------------------------------------------------------------ */

export const getUserById = cache(async (id: string, ownSettings = false): Promise<UserView | null> => {
  const row = await db.prepare(`${USER_SELECT} WHERE u.id = ?`).get<UserRow>(id);
  if (!row) return null;
  const ranks = await rankTable();
  return toUser(row, ranks[row.id] ?? 0, ownSettings);
});

/** ดึงข้อมูลผู้ใช้แบบเบา (ไม่มี 12 Correlated Subqueries และไม่ดึงตารางอันดับ) สำหรับการ์ด คอมเมนต์ แจ้งเตือน และรายการแชท */
type LiteUserRow = {
  id: string;
  username: string;
  name: string;
  initial: string;
  avatar_a: string;
  avatar_b: string;
  avatar_url: string | null;
  cover_url: string | null;
  verified: number;
  role: string | null;
  lang: string | null;
  timezone: string | null;
  theme: string | null;
  visibility: string | null;
  cookies_ok: number | null;
  banned: number | null;
  conduct: number | null;
  projects_count?: number;
};

const USER_LITE_SELECT = `
  SELECT u.id, u.username, u.name, u.initial, u.avatar_a, u.avatar_b,
         u.avatar_url, u.cover_url, u.verified, u.role, u.lang, u.timezone,
         u.theme, u.visibility, u.cookies_ok, u.banned, u.conduct
  FROM users u
`;

function toLiteUser(row: LiteUserRow): UserView {
  const show = row.visibility === "public";
  const role = (["viewer", "developer", "both"] as const).includes(row.role as UserRole)
    ? (row.role as UserRole)
    : "both";
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    initial: row.initial,
    bio: "",
    skills: [],
    links: [],
    avatar: [row.avatar_a, row.avatar_b],
    avatarUrl: show ? row.avatar_url ?? "" : "",
    coverUrl: show ? row.cover_url ?? "" : "",
    usernameChangedAt: "",
    verified: row.verified === 1,
    followers: 0,
    following: 0,
    projects: row.projects_count ?? 0,
    role,
    track: "",
    age: 0,
    memberNo: 0,
    devRank: 0,
    forks: 0,
    forkedBy: 0,
    trust: 2.4,
    ratingAvg: 0,
    ratingCount: 0,
    viewsTotal: 0,
    playsTotal: 0,
    onboarded: true,
    interests: [],
    conduct: row.conduct ?? 100,
    banned: row.banned === 1,
    email: "",
    phone: "",
    hasPassword: false,
    twofa: false,
    socialGoogle: false,
    socialLine: false,
    notifyEmail: false,
    notifySystem: false,
    notifyApp: false,
    lang: row.lang ?? "th",
    timezone: row.timezone ?? "Asia/Bangkok",
    themePref: (row.theme as UserView["themePref"]) ?? "system",
    visibility: (row.visibility as UserView["visibility"]) ?? "public",
    cookiesOk: row.cookies_ok !== 0,
  };
}

export async function getUsersLiteByIds(ids: string[]): Promise<Map<string, UserView>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return new Map();
  const rows = await db
    .prepare(`${USER_LITE_SELECT} WHERE u.id = ANY(?)`)
    .all<LiteUserRow>(unique);
  return new Map(rows.map((r) => [r.id, toLiteUser(r)] as const));
}

/** ดึงข้อมูลผู้ใช้หลายคนพร้อมกันใน 1 Query (สำหรับหน้าที่ต้องใช้สถิติเต็ม เช่น ผลค้นหาผู้ใช้ / ห้องแข่งเกม) */
export async function getUsersByIds(ids: string[]): Promise<Map<string, UserView>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!unique.length) return new Map();
  const [rows, ranks] = await Promise.all([
    db.prepare(`${USER_SELECT} WHERE u.id = ANY(?)`).all<UserRow>(unique),
    rankTable(),
  ]);
  return new Map(rows.map((r) => [r.id, toUser(r, ranks[r.id] ?? 0)] as const));
}

const loadUserRowByUsername = cache(async (username: string): Promise<UserRow | undefined> => {
  return db.prepare(`${USER_SELECT} WHERE u.username = ?`).get<UserRow>(username);
});

export const getUserByUsername = cache(async (username: string, viewerId?: string): Promise<UserView | null> => {
  const [row, ranks] = await Promise.all([loadUserRowByUsername(username), rankTable()]);
  if (!row) return null;
  const visible =
    viewerId === row.id ||
    (!!viewerId && row.visibility === "followers" && (await isFollowing(viewerId, row.id)));
  return toUser(row, ranks[row.id] ?? 0, false, visible);
});

const loadCachedChatDirectoryUsers = unstable_cache(
  async (limit: number): Promise<UserView[]> => {
    const hidden = hiddenUsernames();
    const where = hidden.length
      ? `WHERE coalesce(u.banned, 0) = 0 AND lower(u.username) NOT IN (${hidden.map(() => "?").join(",")})`
      : "WHERE coalesce(u.banned, 0) = 0";
    const rows = await db
      .prepare(
        `SELECT u.id, u.username, u.name, u.initial, u.avatar_a, u.avatar_b,
                u.avatar_url, u.cover_url, u.verified, u.role, u.lang, u.timezone,
                u.theme, u.visibility, u.cookies_ok, u.banned, u.conduct,
                (SELECT COUNT(*) FROM projects p WHERE p.author_id = u.id AND coalesce(p.moderation_status, 'approved') = 'approved') AS projects_count
         FROM users u
         ${where}
         ORDER BY u.created_at
         LIMIT ?`,
      )
      .all<LiteUserRow>(...hidden, limit);
    return rows.map(toLiteUser);
  },
  ["chat-directory-users-v1"],
  { revalidate: 60, tags: ["projects", "users"] },
);

export async function listUsersForChatDirectory(limit = 20): Promise<UserView[]> {
  return loadCachedChatDirectoryUsers(limit);
}

export async function listUsers(limit = 20): Promise<UserView[]> {
  const hidden = hiddenUsernames();
  const where = hidden.length
    ? `WHERE lower(u.username) NOT IN (${hidden.map(() => "?").join(",")})`
    : "";
  const [rows, ranks] = await Promise.all([
    db.prepare(`${USER_SELECT} ${where} ORDER BY u.created_at LIMIT ?`).all<UserRow>(...hidden, limit),
    rankTable(),
  ]);
  return rows.map((r) => toUser(r, ranks[r.id] ?? 0));
}

/** ค้นหาผู้ใช้จากชื่อผู้ใช้หรือชื่อที่แสดง (ไม่รวมบัญชีที่ถูกระงับ) */
export async function searchUsers(term: string, limit = 6): Promise<UserView[]> {
  const t = term.trim().toLowerCase();
  if (!t) return [];
  const hidden = hiddenUsernames();
  const hiddenWhere = hidden.length
    ? `AND lower(username) NOT IN (${hidden.map(() => "?").join(",")})`
    : "";
  const like = `%${t.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db
    .prepare(
      `SELECT id FROM users
       WHERE coalesce(banned, 0) = 0
         ${hiddenWhere}
         AND (lower(username) LIKE ? ESCAPE '\\' OR lower(name) LIKE ? ESCAPE '\\')
       ORDER BY (lower(username) = ?) DESC, username
       LIMIT ?`,
    )
    .all<{ id: string }>(...hidden, like, like, t, limit);
  const byId = await getUsersByIds(rows.map((r) => r.id));
  return rows.map((r) => byId.get(r.id)).filter((u): u is UserView => Boolean(u));
}

/* ------------------------------------------------------------
   Projects & Quality Gate / Author Cap
   ------------------------------------------------------------ */

type ProjectRow = {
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
const visibleProjects = `(SELECT pr.* FROM projects pr JOIN users u ON u.id=pr.author_id
  CROSS JOIN (SELECT ?::text AS id) viewer WHERE ${visibleOwner}
  AND (coalesce(pr.moderation_status, 'approved') = 'approved' OR pr.author_id = viewer.id
    OR EXISTS (SELECT 1 FROM users au WHERE au.id = viewer.id AND (au.role = 'admin' OR au.username IN (${adminSqlList()})))))`;
const PROJECT_SELECT = `
  SELECT p.*,
    (SELECT COUNT(*) FROM likes l WHERE l.project_id = p.id) AS likes,
    (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) AS comments,
    (SELECT COUNT(*) FROM forks f WHERE f.project_id = p.id) AS forks
  FROM ${visibleProjects} p
`;

const POPULARITY = `(SELECT COUNT(*) FROM likes l WHERE l.project_id = p.id) * 3
  + (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) * 2`;

function sanitizeProjectLinks(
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

function buildProject(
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

async function toProject(row: ProjectRow, viewerId?: string | null): Promise<ProjectView> {
  const [author, linkRows, likedRow, forkedRow] = await Promise.all([
    getUserById(row.author_id),
    db
      .prepare("SELECT kind, label, href FROM project_links WHERE project_id = ? ORDER BY id")
      .all<{ kind: string; label: string | null; href: string | null }>(row.id),
    viewerId
      ? db
          .prepare("SELECT 1 AS x FROM likes WHERE user_id = ? AND project_id = ?")
          .get(viewerId, row.id)
      : Promise.resolve(undefined),
    viewerId
      ? db
          .prepare("SELECT 1 AS x FROM forks WHERE user_id = ? AND project_id = ?")
          .get(viewerId, row.id)
      : Promise.resolve(undefined),
  ]);

  return buildProject(
    row,
    author!,
    sanitizeProjectLinks(linkRows),
    Boolean(likedRow),
    Boolean(forkedRow),
  );
}

/**
 * หลายโปรเจคพร้อมกัน: รวมคิวรีเป็นชุดเดียว (ผู้เขียน/ลิงก์/ไลก์/ฟอร์ค)
 * แทนการยิงทีละโปรเจค
 */
async function toProjects(
  rows: ProjectRow[],
  viewerId?: string | null,
): Promise<ProjectView[]> {
  if (!rows.length) return [];

  const ids = rows.map((r) => r.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.author_id)));

  const [authors, linkRows, likedRows, forkedRows] = await Promise.all([
    getUsersLiteByIds(authorIds),
    db
      .prepare(
        "SELECT project_id, kind, label, href FROM project_links WHERE project_id = ANY(?) ORDER BY id",
      )
      .all<{ project_id: string; kind: string; label: string | null; href: string | null }>(ids),
    viewerId
      ? db
          .prepare("SELECT project_id FROM likes WHERE user_id = ? AND project_id = ANY(?)")
          .all<{ project_id: string }>(viewerId, ids)
      : Promise.resolve([]),
    viewerId
      ? db
          .prepare("SELECT project_id FROM forks WHERE user_id = ? AND project_id = ANY(?)")
          .all<{ project_id: string }>(viewerId, ids)
      : Promise.resolve([]),
  ]);

  const rawLinksBy = new Map<string, { kind: string; label: string | null; href: string | null }[]>();
  for (const l of linkRows) {
    const list = rawLinksBy.get(l.project_id) ?? [];
    list.push(l);
    rawLinksBy.set(l.project_id, list);
  }

  const liked = new Set(likedRows.map((r) => r.project_id));
  const forked = new Set(forkedRows.map((r) => r.project_id));

  return rows
    .map((row) => {
      const author = authors.get(row.author_id);
      if (!author) return null;
      return buildProject(
        row,
        author,
        sanitizeProjectLinks(rawLinksBy.get(row.id) ?? []),
        liked.has(row.id),
        forked.has(row.id),
      );
    })
    .filter((p): p is ProjectView => p !== null);
}

/* ---------------- Quality Gate & Tiered Author Cap ---------------- */

const TEST_SPAM_RE =
  /^(test|testing|asdf+|qwer+|zxcv+|1234+|0000+|xxx+|zzz+|demo\s*\d*|sample\s*\d*|เทส|เทสต์|ทดสอบ)(\s*[-_#]?\s*\d*)$/i;

export function isTestSpamProject(p: Pick<ProjectView, "title" | "tagline" | "pinned">): boolean {
  if (p.pinned) return false;
  const title = p.title.trim();
  const tagline = p.tagline.trim();
  return TEST_SPAM_RE.test(title) || TEST_SPAM_RE.test(tagline);
}

export function isHeroQualityProject(p: ProjectView): boolean {
  if (p.moderationStatus !== "approved") return false;
  if (p.author.banned || p.author.visibility !== "public") return false;
  if (p.status !== "live") return false;
  if (p.linkStatus === "dead") return false;
  if (!hasValidLiveLink(p)) return false;
  if (isTestSpamProject(p)) return false;
  if (p.title.trim().length < 3 || p.tagline.trim().length < 8) return false;
  if (p.description.trim().length < 20) return false;
  return true;
}

export function isShelfQualityProject(p: ProjectView): boolean {
  if (p.moderationStatus !== "approved") return false;
  if (p.author.banned) return false;
  if (p.linkStatus === "dead") return false;
  if (isTestSpamProject(p)) return false;
  return true;
}

/**
 * คัดโปรเจคตาม Quality Gate + Author Cap แบบจัดลำดับขั้น (Tiered):
 * 1) ให้สิทธิ์นักพัฒนาแต่ละคนไม่เกิน maxPerAuthor ชิ้นจากกลุ่มโปรเจคคุณภาพก่อนเสมอ
 * 2) หากในระบบมีจำนวนนักพัฒนาที่ผ่านเกณฑ์น้อยกว่าจำนวนช่อง (เช่น ช่วงเริ่มต้นที่มี solodev เป็นหลัก)
 *    จะเติมโปรเจคคุณภาพที่ใช้งานได้จริงแบบสลับคน (round-robin) ให้ครบก่อน
 * 3) หากยังไม่ครบจริง ๆ จึงค่อยเติมจากโปรเจคทั่วไปที่ไม่ใช่สแปม/ลิงก์ตาย
 */
export function selectWithTieredAuthorCap(
  candidates: ProjectView[],
  opts: { limit: number; maxPerAuthor: number; mode: "hero" | "shelf" },
): ProjectView[] {
  const { limit, maxPerAuthor, mode } = opts;
  if (limit <= 0 || !candidates.length) return [];

  const isQuality = mode === "hero" ? isHeroQualityProject : isShelfQualityProject;
  const primary = candidates.filter(isQuality);
  const primaryIds = new Set(primary.map((p) => p.id));
  const fallback = candidates.filter(
    (p) => !primaryIds.has(p.id) && isShelfQualityProject(p),
  );

  const picked: ProjectView[] = [];
  const pickedIds = new Set<string>();
  const authorCounts = new Map<string, number>();

  const fillFromPool = (pool: ProjectView[], cap: number) => {
    for (const p of pool) {
      if (picked.length >= limit) break;
      if (pickedIds.has(p.id)) continue;
      const c = authorCounts.get(p.author.id) ?? 0;
      if (c >= cap) continue;
      picked.push(p);
      pickedIds.add(p.id);
      authorCounts.set(p.author.id, c + 1);
    }
  };

  // Tier 1: โปรเจคคุณภาพภายใต้เพดาน maxPerAuthor
  fillFromPool(primary, maxPerAuthor);

  // Tier 2: ถ้ายังไม่ครบจำนวนช่อง ค่อยผ่อนเพดานทีละ 1 แบบ round-robin เฉพาะโปรเจคคุณภาพที่ใช้งานได้จริง
  let overflowCap = maxPerAuthor + 1;
  while (picked.length < limit && picked.length < primary.length) {
    const before = picked.length;
    fillFromPool(primary, overflowCap);
    if (picked.length === before) break;
    overflowCap++;
  }

  // Tier 3: Fallback เผื่อ DB ทดสอบมีโปรเจค live น้อยกว่าจำนวนช่อง
  if (picked.length < limit && fallback.length > 0) {
    fillFromPool(fallback, maxPerAuthor);
    let fbCap = maxPerAuthor + 1;
    while (picked.length < limit) {
      const before = picked.length;
      fillFromPool(fallback, fbCap);
      if (picked.length === before) break;
      fbCap++;
    }
  }

  return picked;
}

const loadProjectBySlugCached = cache(
  async (slug: string, viewerKey: string): Promise<ProjectView | null> => {
    const vid = viewerKey || null;
    const row = await db.prepare(`${PROJECT_SELECT} WHERE p.slug = ?`).get<ProjectRow>(vid, slug);
    return row ? toProject(row, vid) : null;
  },
);

export async function getProject(slug: string, viewerId?: string | null): Promise<ProjectView | null> {
  return loadProjectBySlugCached(slug, viewerId ?? "");
}

export async function getProjectById(id: string, viewerId?: string | null): Promise<ProjectView | null> {
  const row = await db.prepare(`${PROJECT_SELECT} WHERE p.id = ?`).get<ProjectRow>(viewerId ?? null, id);
  return row ? toProject(row, viewerId) : null;
}

/** ตรวจสิทธิ์มองเห็นโปรเจคแบบเร็ว 1 คิวรี (ใช้ใน Like/Fork/Comment แทน getProjectById เต็มชุด) */
export async function canViewProjectFast(
  projectId: string,
  viewerId: string | null,
): Promise<{ authorId: string } | null> {
  const row = await db
    .prepare(`SELECT p.author_id FROM ${visibleProjects} p WHERE p.id = ?`)
    .get<{ author_id: string }>(viewerId, projectId);
  return row ? { authorId: row.author_id } : null;
}

export async function listProjects(
  opts: {
    order?: "popular" | "new";
    limit?: number;
    viewerId?: string | null;
    maxPerAuthor?: number;
    qualityGate?: "hero" | "shelf";
  } = {},
): Promise<ProjectView[]> {
  const { order = "popular", limit = 50, viewerId, maxPerAuthor, qualityGate } = opts;
  const orderBy =
    order === "new"
      ? "p.pinned DESC, p.published_at DESC"
      : `p.pinned DESC, ${POPULARITY} DESC, p.published_at DESC`;
  const fetchLimit = maxPerAuthor || qualityGate ? Math.max(limit * 6, 40) : limit;
  const rows = await db
    .prepare(`${PROJECT_SELECT} ORDER BY ${orderBy} LIMIT ?`)
    .all<ProjectRow>(viewerId ?? null, fetchLimit);
  const hydrated = await toProjects(rows, viewerId);
  if (!maxPerAuthor && !qualityGate) return hydrated.slice(0, limit);
  return selectWithTieredAuthorCap(hydrated, {
    limit,
    maxPerAuthor: maxPerAuthor ?? limit,
    mode: qualityGate ?? "shelf",
  });
}

export async function listProjectsByAuthor(
  username: string,
  viewerId?: string | null,
): Promise<ProjectView[]> {
  const rows = await db
    .prepare(`${PROJECT_SELECT} WHERE p.author_id = ? ORDER BY p.pinned DESC, p.published_at DESC`)
    .all<ProjectRow>(viewerId ?? null, username);
  return toProjects(rows, viewerId);
}

export async function searchProjects(terms: string[], viewerId?: string | null): Promise<ProjectView[]> {
  const list = Array.from(new Set(terms.map((t) => t.trim().toLowerCase()).filter(Boolean)));
  if (!list.length) return [];

  // 1) กรองหยาบใน SQL ด้วย substring (เร็ว) แล้วตัดสินจริงด้วยการตัดคำภาษาไทยด้านล่าง
  const whereParts: string[] = [];
  const whereArgs: unknown[] = [];
  for (const t of list) {
    const like = `%${t.replace(/[%_\\]/g, "\\$&")}%`;
    whereParts.push(
      "(lower(p.title) LIKE ? ESCAPE '\\' OR lower(p.tagline) LIKE ? ESCAPE '\\' OR lower(p.problem) LIKE ? ESCAPE '\\' OR lower(p.category) LIKE ? ESCAPE '\\' OR lower(p.tech) LIKE ? ESCAPE '\\')",
    );
    whereArgs.push(like, like, like, like, like);
  }

  const rows = await db
    .prepare(
      `${PROJECT_SELECT}
       WHERE ${whereParts.join(" OR ")}
       ORDER BY ${POPULARITY} DESC
       LIMIT 120`,
    )
    .all<ProjectRow>(viewerId ?? null, ...whereArgs);

  // 2) ให้คะแนนแบบคำเต็ม: "ติว" ไม่ควรไปเจอ "ทดสอบ"
  const scored = rows
    .map((row) => {
      const fields = [
        { text: row.title ?? "", weight: 3 },
        { text: row.tagline ?? "", weight: 3 },
        { text: row.problem ?? "", weight: 2 },
        { text: row.category ?? "", weight: 2 },
        { text: row.tech ?? "", weight: 1 },
      ].map((f) => ({ ...f, lower: f.text.toLowerCase(), segs: new Set(thaiSegments(f.text)) }));

      let score = 0;
      for (const t of list) {
        for (const f of fields) {
          if (!termMatchesText(t, f.lower, f.segs)) continue;
          score += f.weight;
          if (f.segs.has(t)) score += 1;
        }
      }
      return { row, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  return toProjects(scored.map((x) => x.row).slice(0, 60), viewerId);
}

/**
 * คำนวณชิปคำค้นยอดนิยมที่มีผลลัพธ์จริงด้วย 1 Query เบา ๆ และ Cache ไว้ 5 นาที
 * (แทนการยิง searchProjects() เต็มรูปแบบ 8–10 ครั้งทุกครั้งที่มีคนเปิดหน้าแรก)
 */
const loadCachedPopularChips = unstable_cache(
  async (): Promise<{ label: string; q: string }[]> => {
    const rows = await db
      .prepare(
        `SELECT p.title, p.tagline, p.problem, p.category, p.tech
         FROM projects p
         JOIN users u ON u.id = p.author_id
         WHERE u.visibility = 'public'
           AND coalesce(u.banned, 0) = 0
           AND coalesce(p.moderation_status, 'approved') = 'approved'
         LIMIT 300`,
      )
      .all<{
        title: string | null;
        tagline: string | null;
        problem: string | null;
        category: string | null;
        tech: string | null;
      }>();

    if (!rows.length) return [];

    const indexed = rows.map((r) =>
      [r.title ?? "", r.tagline ?? "", r.problem ?? "", r.category ?? "", r.tech ?? ""].map(
        (text) => ({ lower: text.toLowerCase(), segs: new Set(thaiSegments(text)) }),
      ),
    );

    const matched: { label: string; q: string }[] = [];
    for (const chip of POPULAR_QUERIES) {
      const terms = expandQuery(chip.q).map((t) => t.trim().toLowerCase()).filter(Boolean);
      const hit = indexed.some((fields) =>
        terms.some((term) => fields.some((f) => termMatchesText(term, f.lower, f.segs))),
      );
      if (hit) {
        matched.push({ label: chip.label, q: chip.q });
        if (matched.length >= 6) break;
      }
    }
    return matched;
  },
  ["home-popular-chips-v1"],
  { revalidate: 300, tags: ["home-feed", "projects"] },
);

/** ชิปคำค้นยอดนิยม (แคช 5 นาที) — ใช้ร่วมกับหน้า /search */
export async function popularSearchChips(): Promise<{ label: string; q: string }[]> {
  return loadCachedPopularChips();
}

/**
 * รายการโปรเจคทั้งหมดสำหรับหน้า /apps — ผู้เยี่ยมชมใช้ snapshot แคช 2 นาที
 * (ผู้ใช้ที่ล็อกอินยังดึงสดเพื่อให้เห็นโปรเจคของตัวเอง/สถานะ liked-forked)
 */
const loadCachedAllProjectsPublic = unstable_cache(
  async (): Promise<ProjectView[]> => {
    const rows = await db
      .prepare(`${PROJECT_SELECT} ORDER BY p.pinned DESC, p.published_at DESC LIMIT 200`)
      .all<ProjectRow>(null);
    return toProjects(rows, null);
  },
  ["apps-all-projects-public-v1"],
  { revalidate: 120, tags: ["projects"] },
);

/**
 * ทับสถานะ liked/forked ของผู้ชม + รวมโปรเจคเฉพาะตัว (เช่น pending ของตัวเอง / โปรไฟล์ followers)
 * ลงบน Public Snapshot ที่แคชไว้แล้ว ไม่ต้องดึงและ Hydrate 200 โปรเจคสาธารณะซ้ำทุกคลิก
 */
async function overlayViewerOnPublicList(
  publicList: ProjectView[],
  viewerId: string,
  category?: string,
): Promise<ProjectView[]> {
  const extraSql = category
    ? `${PROJECT_SELECT}
       WHERE p.category = ?
         AND (p.author_id = ? OR coalesce(p.moderation_status, 'approved') <> 'approved'
              OR EXISTS (SELECT 1 FROM users u2 WHERE u2.id = p.author_id AND u2.visibility <> 'public'))
       ORDER BY p.pinned DESC, p.published_at DESC LIMIT 60`
    : `${PROJECT_SELECT}
       WHERE (p.author_id = ? OR coalesce(p.moderation_status, 'approved') <> 'approved'
              OR EXISTS (SELECT 1 FROM users u2 WHERE u2.id = p.author_id AND u2.visibility <> 'public'))
       ORDER BY p.pinned DESC, p.published_at DESC LIMIT 60`;

  const extraRows = category
    ? await db.prepare(extraSql).all<ProjectRow>(viewerId, category, viewerId)
    : await db.prepare(extraSql).all<ProjectRow>(viewerId, viewerId);

  const extraProjects = extraRows.length ? await toProjects(extraRows, viewerId) : [];
  const mergedById = new Map<string, ProjectView>();
  for (const p of extraProjects) mergedById.set(p.id, p);
  for (const p of publicList) {
    if (!mergedById.has(p.id)) mergedById.set(p.id, p);
  }

  const allIds = publicList.map((p) => p.id);
  if (!allIds.length) return Array.from(mergedById.values());

  const [likedRows, forkedRows] = await Promise.all([
    db
      .prepare("SELECT project_id FROM likes WHERE user_id = ? AND project_id = ANY(?)")
      .all<{ project_id: string }>(viewerId, allIds),
    db
      .prepare("SELECT project_id FROM forks WHERE user_id = ? AND project_id = ANY(?)")
      .all<{ project_id: string }>(viewerId, allIds),
  ]);
  const liked = new Set(likedRows.map((r) => r.project_id));
  const forked = new Set(forkedRows.map((r) => r.project_id));
  const extraIds = new Set(extraProjects.map((p) => p.id));

  const merged = Array.from(mergedById.values()).map((p) =>
    extraIds.has(p.id)
      ? p
      : {
          ...p,
          liked: liked.has(p.id),
          forked: forked.has(p.id),
        },
  );

  merged.sort((a, b) => {
    if (!category && a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.published < b.published ? 1 : a.published > b.published ? -1 : 0;
  });
  return merged.slice(0, 200);
}

export async function listAllProjectsForApps(viewerId?: string | null): Promise<ProjectView[]> {
  const pub = await loadCachedAllProjectsPublic();
  if (!viewerId) return pub;
  return overlayViewerOnPublicList(pub, viewerId);
}

export type PublicHomeSnapshot = {
  featured: ProjectView[];
  popular: ProjectView[];
  newest: ProjectView[];
  cats: { category: string; count: number }[];
  game: GameView;
  news: NewsItem[];
  chips: { label: string; q: string }[];
};

const loadCachedPublicHomeSnapshot = unstable_cache(
  async (): Promise<PublicHomeSnapshot> => {
    const [popRows, newRows, cats, game, newsThisWeek, newsLatest, chips] = await Promise.all([
      db
        .prepare(`${PROJECT_SELECT} ORDER BY p.pinned DESC, ${POPULARITY} DESC, p.published_at DESC LIMIT 60`)
        .all<ProjectRow>(null),
      db
        .prepare(`${PROJECT_SELECT} ORDER BY p.pinned DESC, p.published_at DESC LIMIT 60`)
        .all<ProjectRow>(null),
      categoryCounts(null),
      currentGame(null),
      weeklyNews(weekId()),
      weeklyNews(undefined, 5),
      loadCachedPopularChips(),
    ]);

    // รวม Row ที่ซ้ำกันให้ Hydrate ผู้เขียนและลิงก์แค่รอบเดียว
    const mergedMap = new Map<string, ProjectRow>();
    for (const r of popRows) mergedMap.set(r.id, r);
    for (const r of newRows) if (!mergedMap.has(r.id)) mergedMap.set(r.id, r);
    const hydratedAll = await toProjects(Array.from(mergedMap.values()), null);
    const byId = new Map(hydratedAll.map((p) => [p.id, p]));

    const popCandidates = popRows.map((r) => byId.get(r.id)).filter((p): p is ProjectView => Boolean(p));
    const newCandidates = newRows.map((r) => byId.get(r.id)).filter((p): p is ProjectView => Boolean(p));

    // Hero: Quality Gate เข้มงวด (ต้อง live + ลิงก์ไม่เสีย + ไม่ใช่โปรเจคเทสต์) + จำกัดนักพัฒนาละ 1 ชิ้นใน Tier แรก
    const featured = selectWithTieredAuthorCap(popCandidates, {
      limit: 5,
      maxPerAuthor: 1,
      mode: "hero",
    });

    // ยอดนิยมตอนนี้: จำกัดนักพัฒนาละ 2 ชิ้นใน Tier แรก
    const popular = selectWithTieredAuthorCap(popCandidates, {
      limit: 6,
      maxPerAuthor: 2,
      mode: "shelf",
    });

    // มาใหม่: ไม่ซ้ำกับยอดนิยม และจำกัดนักพัฒนาละ 1 ชิ้นใน Tier แรก กันคนเดียวลงรัวกลบคนอื่น
    const popularSlugs = new Set(popular.map((p) => p.slug));
    const newestFiltered = newCandidates.filter((p) => !popularSlugs.has(p.slug));
    const newest = selectWithTieredAuthorCap(newestFiltered, {
      limit: 4,
      maxPerAuthor: 1,
      mode: "shelf",
    });

    const news = newsThisWeek.length ? newsThisWeek : newsLatest;

    return { featured, popular, newest, cats, game, news, chips };
  },
  ["public-home-snapshot-v1"],
  { revalidate: 60, tags: ["home-feed"] },
);

/**
 * ดึงข้อมูลหน้าแรกทั้งหมด:
 * - ผู้เยี่ยมชมทั่วไป (Guest): อ่านจาก Server Cache 60 วินาที (0 DB Queries ตอน Cache อุ่น)
 * - สมาชิกที่ล็อกอิน: อ่าน Snapshot เดียวกันแล้วทับเฉพาะสถานะ liked/forked ของผู้ชม + แนะนำสำหรับคุณ
 */
export async function getHomeFeed(
  viewerId: string | null,
  recCats: string[],
): Promise<PublicHomeSnapshot & { recs: ProjectView[] }> {
  const snap = await loadCachedPublicHomeSnapshot();
  if (!viewerId) {
    return { ...snap, recs: [] };
  }

  const displayedIds = Array.from(
    new Set([
      ...snap.featured.map((p) => p.id),
      ...snap.popular.map((p) => p.id),
      ...snap.newest.map((p) => p.id),
      ...(snap.game.featured ? [snap.game.featured.id] : []),
    ]),
  );

  const [likedRows, forkedRows, recs, viewerCats] = await Promise.all([
    displayedIds.length
      ? db
          .prepare("SELECT project_id FROM likes WHERE user_id = ? AND project_id = ANY(?)")
          .all<{ project_id: string }>(viewerId, displayedIds)
      : Promise.resolve([]),
    displayedIds.length
      ? db
          .prepare("SELECT project_id FROM forks WHERE user_id = ? AND project_id = ANY(?)")
          .all<{ project_id: string }>(viewerId, displayedIds)
      : Promise.resolve([]),
    recCats.length ? recommendedProjects(recCats, viewerId, 6) : Promise.resolve([]),
    categoryCounts(viewerId),
  ]);

  const liked = new Set(likedRows.map((r) => r.project_id));
  const forked = new Set(forkedRows.map((r) => r.project_id));
  const overlay = (p: ProjectView): ProjectView => ({
    ...p,
    liked: liked.has(p.id),
    forked: forked.has(p.id),
  });

  return {
    featured: snap.featured.map(overlay),
    popular: snap.popular.map(overlay),
    newest: snap.newest.map(overlay),
    cats: viewerCats,
    game: {
      ...snap.game,
      featured: snap.game.featured ? overlay(snap.game.featured) : null,
    },
    news: snap.news,
    chips: snap.chips,
    recs,
  };
}

export async function listProjectsByCategory(
  category: string,
  viewerId?: string | null,
): Promise<ProjectView[]> {
  const pubAll = await loadCachedAllProjectsPublic();
  const pubCat = pubAll
    .filter((p) => p.category === category)
    .sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0));
  if (!viewerId) return pubCat;
  return overlayViewerOnPublicList(pubCat, viewerId, category);
}

export async function listForkedProjects(
  userId: string,
  viewerId?: string | null,
): Promise<ProjectView[]> {
  const rows = await db
    .prepare(
      `${PROJECT_SELECT}
       JOIN forks f2 ON f2.project_id = p.id AND f2.user_id = ?
       ORDER BY f2.created_at DESC`,
    )
    .all<ProjectRow>(viewerId ?? null, userId);
  return toProjects(rows, viewerId);
}

export async function savedProjects(userId: string): Promise<ProjectView[]> {
  const rows = await db
    .prepare(
      `${PROJECT_SELECT}
       JOIN likes l2 ON l2.project_id = p.id AND l2.user_id = ?
       ORDER BY l2.created_at DESC`,
    )
    .all<ProjectRow>(userId, userId);
  return toProjects(rows, userId);
}

export type OnboardingView = {
  age: number;
  audience: string;
  studyLevel: string;
  interests: string[];
  workStyle: string[];
  done: boolean;
};

export async function getOnboarding(userId: string): Promise<OnboardingView | null> {
  const r = await db
    .prepare("SELECT * FROM onboarding WHERE user_id = ?")
    .get<{
      age: number;
      audience: string;
      study_level: string;
      interests: string;
      work_style: string;
      done: number;
    }>(userId);
  if (!r) return null;
  return {
    age: r.age,
    audience: r.audience,
    studyLevel: r.study_level,
    interests: parseJson<string[]>(r.interests, []),
    workStyle: parseJson<string[]>(r.work_style, []),
    done: r.done === 1,
  };
}

/** แนะนำโปรเจคตามหมวดที่ตรงกับความสนใจ (พร้อม Author Cap ไม่เกิน 2 ชิ้นต่อคนใน Tier แรก) */
export async function recommendedProjects(
  categories: string[],
  viewerId?: string | null,
  limit = 6,
): Promise<ProjectView[]> {
  if (!categories.length) return [];
  const rows = await db
    .prepare(
      `${PROJECT_SELECT} WHERE p.category = ANY(?)
       ORDER BY ${POPULARITY} DESC, p.published_at DESC LIMIT ?`,
    )
    .all<ProjectRow>(viewerId ?? null, categories, Math.max(limit * 4, 24));
  const hydrated = await toProjects(rows, viewerId);
  return selectWithTieredAuthorCap(hydrated, {
    limit,
    maxPerAuthor: 2,
    mode: "shelf",
  });
}

export async function categoryCounts(
  viewerId: string | null = null,
): Promise<{ category: string; count: number }[]> {
  return db
    .prepare(
      `SELECT category, COUNT(*) AS count FROM ${visibleProjects} p GROUP BY category ORDER BY count DESC`,
    )
    .all<{ category: string; count: number }>(viewerId);
}

/* ------------------------------------------------------------
   Social & รีวิวโปรไฟล์
   ------------------------------------------------------------ */

export type ProfilePost = {
  id: string;
  body: string;
  imageUrl: string;
  createdAt: string;
  author: UserView;
};

export async function listProfilePosts(targetId: string): Promise<ProfilePost[]> {
  const rows = await db
    .prepare("SELECT * FROM profile_reviews WHERE target_id = ? ORDER BY created_at DESC LIMIT 60")
    .all<{
      id: string;
      body: string | null;
      image_url: string | null;
      created_at: string;
      author_id: string;
    }>(targetId);

  if (!rows.length) return [];
  const authors = await getUsersLiteByIds(rows.map((r) => r.author_id));

  return rows
    .map((r) => {
      const author = authors.get(r.author_id);
      if (!author) return null;
      return {
        id: r.id,
        body: r.body ?? "",
        imageUrl: r.image_url ?? "",
        createdAt: r.created_at,
        author,
      };
    })
    .filter((p): p is ProfilePost => p !== null);
}

export async function profilePostCount(targetId: string): Promise<number> {
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM profile_reviews WHERE target_id = ?")
    .get<{ n: number }>(targetId);
  return r?.n ?? 0;
}

export async function myRatingFor(raterId: string, targetId: string): Promise<number> {
  const r = await db
    .prepare("SELECT stars FROM profile_ratings WHERE rater_id = ? AND target_id = ?")
    .get<{ stars: number }>(raterId, targetId);
  return r?.stars ?? 0;
}

export async function isBlocked(a: string, b: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare(
        `SELECT 1 AS x FROM blocks
         WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`,
      )
      .get(a, b, b, a),
  );
}

export async function didIBlock(me: string, other: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare("SELECT 1 AS x FROM blocks WHERE blocker_id = ? AND blocked_id = ?")
      .get(me, other),
  );
}

export async function isFollowing(followerId: string, followingId: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare("SELECT 1 AS x FROM follows WHERE follower_id = ? AND following_id = ?")
      .get(followerId, followingId),
  );
}

/** ติดตามกันทั้งสองฝ่ายหรือไม่ (ใช้กั้นแชทส่วนตัว) */
export async function isMutualFollow(a: string, b: string): Promise<boolean> {
  return Boolean(
    await db
      .prepare(
        `SELECT 1 AS x FROM follows f1
         WHERE f1.follower_id = ? AND f1.following_id = ?
           AND EXISTS (SELECT 1 FROM follows f2
                       WHERE f2.follower_id = ? AND f2.following_id = ?)`,
      )
      .get(a, b, b, a),
  );
}

/** id ของคนที่ติดตามกันทั้งสองฝ่ายกับ userId */
export async function mutualFollowIds(userId: string): Promise<Set<string>> {
  const rows = await db
    .prepare(
      `SELECT f1.following_id AS id FROM follows f1
       WHERE f1.follower_id = ?
         AND EXISTS (SELECT 1 FROM follows f2
                     WHERE f2.follower_id = f1.following_id AND f2.following_id = f1.follower_id)`,
    )
    .all<{ id: string }>(userId);
  return new Set(rows.map((r) => r.id));
}

export type CommentRow = {
  id: string;
  project_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
};

export async function listComments(
  projectId: string,
  viewerId?: string | null,
): Promise<CommentView[]> {
  const rows = await db
    .prepare(
      `SELECT c.*,
         (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes,
         EXISTS (SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked_by_me
       FROM comments c WHERE c.project_id = ? ORDER BY c.created_at ASC`,
    )
    .all<CommentRow & { likes: number; liked_by_me: boolean }>(viewerId ?? null, projectId);

  if (!rows.length) return [];
  const authors = await getUsersLiteByIds(rows.map((r) => r.user_id));

  const byId = new Map<string, CommentView>();
  const ordered: { row: (typeof rows)[number]; node: CommentView }[] = [];

  for (const r of rows) {
    const author = authors.get(r.user_id);
    if (!author) continue;
    const node: CommentView = {
      id: r.id,
      body: r.body,
      createdAt: r.created_at,
      author,
      likes: r.likes,
      likedByMe: r.liked_by_me,
      replies: [],
    };
    byId.set(node.id, node);
    ordered.push({ row: r, node });
  }

  const roots: CommentView[] = [];
  for (const { row, node } of ordered) {
    if (row.parent_id && byId.has(row.parent_id)) byId.get(row.parent_id)!.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

/* ------------------------------------------------------------
   Notifications (Batch Hydrate + Fast Unread Count)
   ------------------------------------------------------------ */

export type Notif = {
  id: string;
  type: "like" | "comment" | "follow";
  actor: UserView;
  projectTitle?: string;
  projectSlug?: string;
  body?: string;
  at: string;
};

export async function notificationsFor(userId: string): Promise<Notif[]> {
  const [likes, cmts, fols] = await Promise.all([
    db
      .prepare(
        `SELECT l.created_at AS at, p.title, p.slug, l.user_id
         FROM likes l JOIN projects p ON p.id = l.project_id
         WHERE p.author_id = ? AND l.user_id <> ?
         ORDER BY l.created_at DESC LIMIT 30`,
      )
      .all<{ at: string; title: string; slug: string; user_id: string }>(userId, userId),
    db
      .prepare(
        `SELECT c.created_at AS at, c.body, c.user_id, p.title, p.slug
         FROM comments c JOIN projects p ON p.id = c.project_id
         WHERE p.author_id = ? AND c.user_id <> ?
         ORDER BY c.created_at DESC LIMIT 30`,
      )
      .all<{ at: string; body: string; user_id: string; title: string; slug: string }>(
        userId,
        userId,
      ),
    db
      .prepare(
        `SELECT created_at AS at, follower_id FROM follows
         WHERE following_id = ? ORDER BY created_at DESC LIMIT 30`,
      )
      .all<{ at: string; follower_id: string }>(userId),
  ]);

  const actorIds = [
    ...likes.map((r) => r.user_id),
    ...cmts.map((r) => r.user_id),
    ...fols.map((r) => r.follower_id),
  ];
  const actors = await getUsersLiteByIds(actorIds);

  const out: Notif[] = [];
  for (const r of likes) {
    const actor = actors.get(r.user_id);
    if (!actor) continue;
    out.push({
      id: `like-${r.slug}-${r.user_id}-${r.at}`,
      type: "like",
      actor,
      projectTitle: r.title,
      projectSlug: r.slug,
      at: r.at,
    });
  }
  for (const r of cmts) {
    const actor = actors.get(r.user_id);
    if (!actor) continue;
    out.push({
      id: `cmt-${r.slug}-${r.user_id}-${r.at}`,
      type: "comment",
      actor,
      projectTitle: r.title,
      projectSlug: r.slug,
      body: r.body,
      at: r.at,
    });
  }
  for (const r of fols) {
    const actor = actors.get(r.follower_id);
    if (!actor) continue;
    out.push({
      id: `fol-${r.follower_id}`,
      type: "follow",
      actor,
      at: r.at,
    });
  }

  return out.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 40);
}

/* ------------------------------------------------------------
   ประวัติแชทกับผู้ช่วย AI
   ------------------------------------------------------------ */

export type AiMeta = {
  href?: string;
  hrefLabel?: string;
  projects?: string[];
  options?: { label: string; q: string }[];
};

export type AiMessage = {
  id: string;
  role: "user" | "bot";
  body: string;
  meta: AiMeta;
  at: string;
};

export async function aiHistory(userId: string, limit = 80): Promise<AiMessage[]> {
  const rows = await db
    .prepare(
      `SELECT id, role, body, meta, created_at FROM ai_messages
       WHERE user_id = ? ORDER BY created_at ASC LIMIT ?`,
    )
    .all<{ id: string; role: string; body: string; meta: string | null; created_at: string }>(
      userId,
      limit,
    );

  return rows.map((r) => ({
    id: r.id,
    role: r.role === "user" ? "user" : "bot",
    body: r.body,
    meta: parseJson<AiMeta>(r.meta, {}),
    at: r.created_at,
  }));
}

/* ------------------------------------------------------------
   ข่าวประจำสัปดาห์
   ------------------------------------------------------------ */

export type NewsItem = {
  id: string;
  week: string;
  publishedAt: string;
  tag: string;
  title: string;
  body: string;
  href: string;
};

export async function weeklyNews(week?: string, limit = 12): Promise<NewsItem[]> {
  const rows = week
    ? await db
        .prepare("SELECT * FROM news WHERE week = ? ORDER BY published_at ASC LIMIT ?")
        .all<{
          id: string;
          week: string;
          published_at: string;
          tag: string | null;
          title: string;
          body: string | null;
          href: string | null;
        }>(week, limit)
    : await db
        .prepare("SELECT * FROM news ORDER BY published_at DESC LIMIT ?")
        .all<{
          id: string;
          week: string;
          published_at: string;
          tag: string | null;
          title: string;
          body: string | null;
          href: string | null;
        }>(limit);

  return rows.map((r) => ({
    id: r.id,
    week: r.week,
    publishedAt: r.published_at,
    tag: r.tag ?? "",
    title: r.title,
    body: r.body ?? "",
    href: sanitizeExternalHref(r.href),
  }));
}

/* ------------------------------------------------------------
   มินิเกมประจำสัปดาห์
   ------------------------------------------------------------ */

export type GamePlayer = {
  user: UserView;
  wins: number;
  score: number;
  note: string;
  at: string;
};

export type GameView = {
  id: string;
  week: string;
  label: string;
  featured: ProjectView | null;
  players: GamePlayer[];
  leader: GamePlayer | null;
};

type GameRow = { id: string; week: string; project_id: string; created_at: string };

/* สร้างเกมของสัปดาห์นี้ถ้ายังไม่มี (คัดเฉพาะโปรเจคเกมที่เล่นได้จริงหรือมีลิงก์ live ที่ไม่เสียก่อน) */
export async function ensureCurrentGame(): Promise<GameRow | null> {
  const week = weekId();
  const existing = await db.prepare("SELECT * FROM games WHERE week = ?").get<GameRow>(week);
  if (existing) return existing;

  const playableSlugs = Object.keys(PLAYABLES);

  // ลำดับ 1: หมวด "เกม" ที่เล่นในเว็บได้เลย (/play/*) หรือมีลิงก์ live จริงที่ไม่ใช่ '#' และไม่ dead
  let pool = await db
    .prepare(
      `SELECT p.id, p.author_id
       FROM projects p
       WHERE p.category = 'เกม'
         AND coalesce(p.moderation_status, 'approved') = 'approved'
         AND coalesce(p.link_status, 'unknown') <> 'dead'
         AND (
           p.slug = ANY(?)
           OR EXISTS (
             SELECT 1 FROM project_links pl
             WHERE pl.project_id = p.id
               AND pl.kind = 'live'
               AND pl.href IS NOT NULL
               AND trim(pl.href) <> ''
               AND trim(pl.href) <> '#'
           )
         )
       ORDER BY RANDOM()`,
    )
    .all<{ id: string; author_id: string }>(playableSlugs);

  // ลำดับ 2: fallback หมวดเกมทั่วไป
  if (!pool.length) {
    pool = await db
      .prepare(
        "SELECT id, author_id FROM projects WHERE category = 'เกม' AND coalesce(moderation_status, 'approved') = 'approved' ORDER BY RANDOM()",
      )
      .all<{ id: string; author_id: string }>();
  }

  // ลำดับ 3: fallback โปรเจคอื่นที่ approved กันหน้าพังใน DB ว่าง
  if (!pool.length) {
    pool = await db
      .prepare(
        "SELECT id, author_id FROM projects WHERE coalesce(moderation_status, 'approved') = 'approved' ORDER BY RANDOM()",
      )
      .all<{ id: string; author_id: string }>();
  }

  const featured = pool[0];
  if (!featured) return null;

  const id = `game-${week}`;
  const ts = new Date().toISOString();
  try {
    await db
      .prepare("INSERT INTO games (id, week, project_id, created_at) VALUES (?, ?, ?, ?)")
      .run(id, week, featured.id, ts);
  } catch {
    return (await db.prepare("SELECT * FROM games WHERE week = ?").get<GameRow>(week))!;
  }

  const seen = new Set<string>();
  const entrants: { id: string; author_id: string }[] = [];
  for (const p of pool) {
    if (seen.has(p.author_id)) continue;
    seen.add(p.author_id);
    entrants.push(p);
    if (entrants.length === 4) break;
  }

  const ins = db.prepare(
    `INSERT INTO game_entries (id, game_id, project_id, user_id, created_at)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  );
  for (const p of entrants) await ins.run(`entry-${id}-${p.id}`, id, p.id, p.author_id, ts);

  return (await db.prepare("SELECT * FROM games WHERE id = ?").get<GameRow>(id))!;
}

/**
 * ออก play session token สำหรับหน้า /game โดยยกเลิก token เก่าที่ยังไม่ได้ใช้ของ (userId, gameId) ทิ้งก่อนเสมอ
 * ทำให้ผู้ใช้สะสม token จากการรีเฟรชหน้าเว็บหลายรอบเพื่อยิงสแปมไม่ได้ (มี active token ได้สูงสุด 1 ใบต่อคน)
 */
export async function issueGameSession(userId: string, gameId: string): Promise<string> {
  try {
    await db
      .prepare(
        "DELETE FROM game_sessions WHERE expires_at < now() OR (user_id = ? AND game_id = ? AND consumed_at IS NULL)",
      )
      .run(userId, gameId);
    const playToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(playToken).digest("hex");
    await db
      .prepare(
        "INSERT INTO game_sessions (id, token_hash, user_id, game_id, expires_at) VALUES (?, ?, ?, ?, now() + interval '45 minutes')",
      )
      .run(uid(), tokenHash, userId, gameId);
    return playToken;
  } catch {
    return "";
  }
}

export async function currentGame(viewerId?: string | null): Promise<GameView> {
  const g = await ensureCurrentGame();
  if (!g) {
    return { id: "", week: weekId(), label: weekLabel(), featured: null, players: [], leader: null };
  }

  const [rows, featured] = await Promise.all([
    db
      .prepare(
        `SELECT user_id, wins, score, note, updated_at
         FROM game_plays
         WHERE game_id = ?
         ORDER BY wins DESC, score DESC, updated_at ASC
         LIMIT 50`,
      )
      .all<{ user_id: string; wins: number; score: number; note: string | null; updated_at: string }>(
        g.id,
      ),
    getProjectById(g.project_id, viewerId),
  ]);

  const usersById = await getUsersLiteByIds(rows.map((r) => r.user_id));
  const players: GamePlayer[] = [];
  for (const r of rows) {
    const user = usersById.get(r.user_id);
    if (!user) continue;
    players.push({ user, wins: r.wins, score: r.score, note: r.note ?? "", at: r.updated_at });
  }

  return {
    id: g.id,
    week: g.week,
    label: weekLabel(),
    featured,
    players,
    leader: players[0] ?? null,
  };
}

/* ------------------------------------------------------------
   Chat
   ------------------------------------------------------------ */

export type Conversation = {
  user: UserView;
  last: string;
  lastAt: string;
  unread: number;
};

export async function conversationsFor(userId: string): Promise<Conversation[]> {
  const [rows, blockedRows] = await Promise.all([
    db
      .prepare(
        `SELECT
           CASE WHEN from_id = ? THEN to_id ELSE from_id END AS other,
           body, created_at, read_at, from_id
         FROM messages
         WHERE from_id = ? OR to_id = ?
         ORDER BY created_at DESC`,
      )
      .all<{
        other: string;
        body: string;
        created_at: string;
        read_at: string | null;
        from_id: string;
      }>(userId, userId, userId),
    db
      .prepare(
        "SELECT blocked_id AS other FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?",
      )
      .all<{ other: string }>(userId, userId),
  ]);

  const blocked = new Set(blockedRows.map((r) => r.other));
  const summaryMap = new Map<string, { last: string; lastAt: string; unread: number }>();

  for (const r of rows) {
    if (blocked.has(r.other)) continue;
    const existing = summaryMap.get(r.other);
    if (existing) {
      if (r.from_id !== userId && !r.read_at) existing.unread += 1;
      continue;
    }
    summaryMap.set(r.other, {
      last: r.body,
      lastAt: r.created_at,
      unread: r.from_id !== userId && !r.read_at ? 1 : 0,
    });
  }

  const usersById = await getUsersLiteByIds(Array.from(summaryMap.keys()));
  const out: Conversation[] = [];
  for (const [otherId, info] of summaryMap.entries()) {
    const other = usersById.get(otherId);
    if (!other) continue;
    out.push({
      user: other,
      last: info.last,
      lastAt: info.lastAt,
      unread: info.unread,
    });
  }
  return out;
}

export type MessageView = {
  id: string;
  body: string;
  at: string;
  mine: boolean;
};

export async function messagesWith(
  userId: string,
  otherId: string,
  after?: string,
): Promise<MessageView[]> {
  if (after) {
    const rows = await db
      .prepare(
        `SELECT id, from_id, body, created_at FROM messages
         WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))
           AND created_at > ?
         ORDER BY created_at ASC LIMIT 200`,
      )
      .all<{ id: string; from_id: string; body: string; created_at: string }>(
        userId,
        otherId,
        otherId,
        userId,
        after,
      );
    if (rows.some((r) => r.from_id === otherId)) {
      await db
        .prepare("UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL")
        .run(new Date().toISOString(), otherId, userId);
    }
    return rows.map((r) => ({
      id: r.id,
      body: r.body,
      at: r.created_at,
      mine: r.from_id === userId,
    }));
  }

  // โหลดครั้งแรก: อ่านข้อความ + ทำเครื่องหมายว่าอ่านแล้ว พร้อมกัน
  const [rows] = await Promise.all([
    db
      .prepare(
        `SELECT id, from_id, body, created_at FROM messages
         WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)
         ORDER BY created_at ASC LIMIT 200`,
      )
      .all<{ id: string; from_id: string; body: string; created_at: string }>(
        userId,
        otherId,
        otherId,
        userId,
      ),
    db
      .prepare("UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL")
      .run(new Date().toISOString(), otherId, userId),
  ]);

  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    at: r.created_at,
    mine: r.from_id === userId,
  }));
}

/** รวมการนับแชทและกระดิ่งแจ้งเตือนที่ยังไม่ได้อ่านไว้ใน 1 SQL Query เดียว + แคชสั้น ๆ 15 วินาทีต่อผู้ใช้ */
async function loadUnreadBadgesRaw(userId: string): Promise<{ chat: number; notif: number }> {
  const row = await db
    .prepare(
      `WITH me AS (
         SELECT COALESCE(notif_seen_at, '') AS seen FROM users WHERE id = ?
       )
       SELECT
         (SELECT COUNT(*)::int FROM messages WHERE to_id = ? AND read_at IS NULL) AS chat,
         LEAST(
           40,
           (SELECT COUNT(*) FROM likes l JOIN projects p ON p.id = l.project_id, me
            WHERE p.author_id = ? AND l.user_id <> ? AND (me.seen = '' OR l.created_at > me.seen))
           +
           (SELECT COUNT(*) FROM comments c JOIN projects p ON p.id = c.project_id, me
            WHERE p.author_id = ? AND c.user_id <> ? AND (me.seen = '' OR c.created_at > me.seen))
           +
           (SELECT COUNT(*) FROM follows f, me
            WHERE f.following_id = ? AND f.follower_id <> ? AND (me.seen = '' OR f.created_at > me.seen))
         )::int AS notif`,
    )
    .get<{ chat: number; notif: number }>(
      userId,
      userId,
      userId,
      userId,
      userId,
      userId,
      userId,
      userId,
    );
  return { chat: row?.chat ?? 0, notif: row?.notif ?? 0 };
}

export async function getCachedUnreadBadges(
  userId: string,
): Promise<{ chat: number; notif: number }> {
  return unstable_cache(
    async () => loadUnreadBadgesRaw(userId),
    ["unread-badges-v1", userId],
    { revalidate: 15, tags: [`badges:${userId}`] },
  )();
}

export async function unreadMessages(userId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM messages WHERE to_id = ? AND read_at IS NULL")
    .get<{ n: number }>(userId);
  return row?.n ?? 0;
}

/** นับจำนวนแจ้งเตือนที่ยังไม่ได้อ่านด้วย 1 SQL Query เบา ๆ (แทนการดึง 90 แถว + Hydrate ผู้ใช้ทุกหน้า) */
export async function unreadNotifications(userId: string): Promise<number> {
  const row = await db
    .prepare(
      `WITH me AS (
         SELECT COALESCE(notif_seen_at, '') AS seen FROM users WHERE id = ?
       )
       SELECT LEAST(
         40,
         (SELECT COUNT(*) FROM likes l JOIN projects p ON p.id = l.project_id, me
          WHERE p.author_id = ? AND l.user_id <> ? AND (me.seen = '' OR l.created_at > me.seen))
         +
         (SELECT COUNT(*) FROM comments c JOIN projects p ON p.id = c.project_id, me
          WHERE p.author_id = ? AND c.user_id <> ? AND (me.seen = '' OR c.created_at > me.seen))
         +
         (SELECT COUNT(*) FROM follows f, me
          WHERE f.following_id = ? AND f.follower_id <> ? AND (me.seen = '' OR f.created_at > me.seen))
       )::int AS n`,
    )
    .get<{ n: number }>(userId, userId, userId, userId, userId, userId, userId);
  return row?.n ?? 0;
}
