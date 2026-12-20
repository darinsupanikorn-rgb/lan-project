import { cache } from "react";
import { adminSqlList } from "./admin";
import { db } from "./db";
import { hiddenUsernames } from "./hidden-users";
import { termMatchesText, thaiSegments } from "./search";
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

/* อันดับนักพัฒนา: like ×3 + คอมเมนต์ ×2 + รีโปรเจค ×4 + ผลงาน ×5 */
let rankCache: { at: number; map: Map<string, number> } | null = null;

const rankTable = cache(async () => {
  if (rankCache && Date.now() - rankCache.at < 10_000) return rankCache.map;
  const rows = await db
    .prepare(
      `SELECT u.id,
         COALESCE((
           SELECT SUM(
             (SELECT COUNT(*) FROM likes l WHERE l.project_id = p.id) * 3 +
             (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) * 2 +
             (SELECT COUNT(*) FROM forks f WHERE f.project_id = p.id) * 4
           )::int
           FROM projects p WHERE p.author_id = u.id AND coalesce(p.moderation_status, 'approved') = 'approved'
         ), 0)
         + (SELECT COUNT(*) FROM projects p2 WHERE p2.author_id = u.id AND coalesce(p2.moderation_status, 'approved') = 'approved') * 5 AS score
       FROM users u
       WHERE u.role IN ('developer', 'both')
          OR EXISTS (SELECT 1 FROM projects p3 WHERE p3.author_id = u.id AND coalesce(p3.moderation_status, 'approved') = 'approved')`,
    )
    .all<{ id: string; score: number }>();

  const sorted = rows.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const map = new Map(sorted.map((r, i) => [r.id, i + 1]));
  rankCache = { at: Date.now(), map };
  return map;
});

function toUser(row: UserRow, devRank: number, ownSettings = false, profileVisible = false): UserView {
  const show = ownSettings || profileVisible || row.visibility === 'public';
  const bio = show ? row.bio ?? "" : "";
  const skills = show ? parseJson<string[]>(row.skills, []) : [];
  const links = show ? parseJson<{ label: string; href: string }[]>(row.links, []) : [];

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
  return toUser(row, ranks.get(row.id) ?? 0, ownSettings);
});

export const getUserByUsername = cache(async (username: string, viewerId?: string): Promise<UserView | null> => {
  const row = await db.prepare(`${USER_SELECT} WHERE u.username = ?`).get<UserRow>(username);
  if (!row) return null;
  const ranks = await rankTable();
  const visible = viewerId === row.id || (!!viewerId && row.visibility === 'followers' && await isFollowing(viewerId,row.id));
  return toUser(row, ranks.get(row.id) ?? 0, false, visible);
});

export async function listUsers(limit = 20): Promise<UserView[]> {
  const hidden = hiddenUsernames();
  const where = hidden.length
    ? `WHERE lower(u.username) NOT IN (${hidden.map(() => "?").join(",")})`
    : "";
  const rows = await db
    .prepare(`${USER_SELECT} ${where} ORDER BY u.created_at LIMIT ?`)
    .all<UserRow>(...hidden, limit);
  const ranks = await rankTable();
  return rows.map((r) => toUser(r, ranks.get(r.id) ?? 0));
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
  const users = await Promise.all(rows.map((r) => getUserById(r.id)));
  return users.filter((u): u is UserView => u !== null);
}

/* ------------------------------------------------------------
   Projects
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

  const links = linkRows.map((l) => ({
    kind: String(l.kind),
    label: String(l.label ?? ""),
    href: String(l.href ?? ""),
  }));

  return buildProject(row, author!, links, Boolean(likedRow), Boolean(forkedRow));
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

  const [authorRows, linkRows, likedRows, forkedRows] = await Promise.all([
    db.prepare(`${USER_SELECT} WHERE u.id = ANY(?)`).all<UserRow>(authorIds),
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

  const ranks = await rankTable();
  const authors = new Map(
    authorRows.map((r) => [r.id, toUser(r, ranks.get(r.id) ?? 0)] as const),
  );

  const linksBy = new Map<string, ProjectView["links"]>();
  for (const l of linkRows) {
    const list = linksBy.get(l.project_id) ?? [];
    list.push({
      kind: String(l.kind),
      label: String(l.label ?? ""),
      href: String(l.href ?? ""),
    });
    linksBy.set(l.project_id, list);
  }

  const liked = new Set(likedRows.map((r) => r.project_id));
  const forked = new Set(forkedRows.map((r) => r.project_id));

  return rows.map((row) =>
    buildProject(
      row,
      authors.get(row.author_id)!,
      linksBy.get(row.id) ?? [],
      liked.has(row.id),
      forked.has(row.id),
    ),
  );
}

export async function getProject(slug: string, viewerId?: string | null): Promise<ProjectView | null> {
  const row = await db.prepare(`${PROJECT_SELECT} WHERE p.slug = ?`).get<ProjectRow>(viewerId ?? null, slug);
  return row ? toProject(row, viewerId) : null;
}

export async function getProjectById(id: string, viewerId?: string | null): Promise<ProjectView | null> {
  const row = await db.prepare(`${PROJECT_SELECT} WHERE p.id = ?`).get<ProjectRow>(viewerId ?? null, id);
  return row ? toProject(row, viewerId) : null;
}

export async function listProjects(
  opts: { order?: "popular" | "new"; limit?: number; viewerId?: string | null } = {},
): Promise<ProjectView[]> {
  const { order = "popular", limit = 50, viewerId } = opts;
  const orderBy =
    order === "new"
      ? "p.pinned DESC, p.published_at DESC"
      : `${POPULARITY} DESC, p.published_at DESC`;
  const rows = await db
    .prepare(`${PROJECT_SELECT} ORDER BY ${orderBy} LIMIT ?`)
    .all<ProjectRow>(viewerId ?? null, limit);
  return toProjects(rows, viewerId);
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
          // คำตรงเต็มได้แต้มเพิ่ม กันผลที่บังเอิญมีคำพ้อง
          if (f.segs.has(t)) score += 1;
        }
      }
      return { row, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  return toProjects(scored.map((x) => x.row).slice(0, 60), viewerId);
}

export async function listProjectsByCategory(
  category: string,
  viewerId?: string | null,
): Promise<ProjectView[]> {
  const rows = await db
    .prepare(`${PROJECT_SELECT} WHERE p.category = ? ORDER BY p.published_at DESC`)
    .all<ProjectRow>(viewerId ?? null, category);
  return toProjects(rows, viewerId);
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

/** แนะนำโปรเจคตามหมวดที่ตรงกับความสนใจ */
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
    .all<ProjectRow>(viewerId ?? null, categories, limit);
  return toProjects(rows, viewerId);
}

export async function categoryCounts(viewerId: string | null = null): Promise<{ category: string; count: number }[]> {
  return db
    .prepare(`SELECT category, COUNT(*) AS count FROM ${visibleProjects} p GROUP BY category ORDER BY count DESC`)
    .all<{ category: string; count: number }>(viewerId);
}

/* ------------------------------------------------------------
   Social
   ------------------------------------------------------------ */

/* ------------------------------------------------------------
   รีวิวโปรไฟล์ (ข้อความ)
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

  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      body: r.body ?? "",
      imageUrl: r.image_url ?? "",
      createdAt: r.created_at,
      author: (await getUserById(r.author_id))!,
    })),
  );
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

  const nodes = await Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      body: r.body,
      createdAt: r.created_at,
      author: (await getUserById(r.user_id))!,
      likes: r.likes,
      likedByMe: r.liked_by_me,
      replies: [] as CommentView[],
    })),
  );

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const roots: CommentView[] = [];
  rows.forEach((r, i) => {
    const node = nodes[i];
    if (r.parent_id && byId.has(r.parent_id)) byId.get(r.parent_id)!.replies.push(node);
    else roots.push(node);
  });
  return roots;
}

/* ------------------------------------------------------------
   Notifications (คำนวณสดจาก activity)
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

  const raw = await Promise.all([
    ...likes.map(async (r) => ({
      id: `like-${r.slug}-${r.user_id}-${r.at}`,
      type: "like" as const,
      actor: await getUserById(r.user_id),
      projectTitle: r.title,
      projectSlug: r.slug,
      at: r.at,
    })),
    ...cmts.map(async (r) => ({
      id: `cmt-${r.slug}-${r.user_id}-${r.at}`,
      type: "comment" as const,
      actor: await getUserById(r.user_id),
      projectTitle: r.title,
      projectSlug: r.slug,
      body: r.body,
      at: r.at,
    })),
    ...fols.map(async (r) => ({
      id: `fol-${r.follower_id}`,
      type: "follow" as const,
      actor: await getUserById(r.follower_id),
      at: r.at,
    })),
  ]);

  const out: Notif[] = [];
  for (const n of raw) {
    if (!n.actor) continue;
    out.push({ ...n, actor: n.actor } as Notif);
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
          id: string; week: string; published_at: string; tag: string | null;
          title: string; body: string | null; href: string | null;
        }>(week, limit)
    : await db
        .prepare("SELECT * FROM news ORDER BY published_at DESC LIMIT ?")
        .all<{
          id: string; week: string; published_at: string; tag: string | null;
          title: string; body: string | null; href: string | null;
        }>(limit);

  return rows.map((r) => ({
    id: r.id,
    week: r.week,
    publishedAt: r.published_at,
    tag: r.tag ?? "",
    title: r.title,
    body: r.body ?? "",
    href: r.href ?? "",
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

/* สร้างเกมของสัปดาห์นี้ถ้ายังไม่มี (สุ่มจากหมวดเกม) */
export async function ensureCurrentGame(): Promise<GameRow | null> {
  const week = weekId();
  const existing = await db.prepare("SELECT * FROM games WHERE week = ?").get<GameRow>(week);
  if (existing) return existing;

  // มินิเกมใช้เฉพาะโปรเจคหมวด "เกม" (ถ้ายังไม่มีเลย ค่อยใช้โปรเจคอื่นกันหน้าพัง)
  let pool = await db
    .prepare("SELECT id, author_id FROM projects WHERE category = 'เกม' AND coalesce(moderation_status, 'approved') = 'approved' ORDER BY RANDOM()")
    .all<{ id: string; author_id: string }>();
  if (!pool.length) {
    pool = await db
      .prepare("SELECT id, author_id FROM projects WHERE coalesce(moderation_status, 'approved') = 'approved' ORDER BY RANDOM()")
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
    // อีกคำขอสร้างเกมสัปดาห์นี้ไปก่อนแล้ว
    return (await db.prepare("SELECT * FROM games WHERE week = ?").get<GameRow>(week))!;
  }

  // หนึ่งคนต่อหนึ่งเกม: ข้ามถ้าเจ้าของโปรเจคมีสิทธิ์อยู่แล้ว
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

export async function currentGame(viewerId?: string | null): Promise<GameView> {
  const g = await ensureCurrentGame();
  if (!g) {
    return { id: "", week: weekId(), label: weekLabel(), featured: null, players: [], leader: null };
  }

  const rows = await db
    .prepare(
      `SELECT user_id, wins, score, note, updated_at
       FROM game_plays
       WHERE game_id = ?
       ORDER BY wins DESC, score DESC, updated_at ASC
       LIMIT 50`,
    )
    .all<{ user_id: string; wins: number; score: number; note: string | null; updated_at: string }>(
      g.id,
    );

  const players: GamePlayer[] = [];
  for (const r of rows) {
    const user = await getUserById(r.user_id);
    if (!user) continue;
    players.push({ user, wins: r.wins, score: r.score, note: r.note ?? "", at: r.updated_at });
  }

  return {
    id: g.id,
    week: g.week,
    label: weekLabel(),
    featured: await getProjectById(g.project_id, viewerId),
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
  const rows = await db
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
    }>(userId, userId, userId);

  const blockedRows = await db
    .prepare(
      "SELECT blocked_id AS other FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?",
    )
    .all<{ other: string }>(userId, userId);
  const blocked = new Set(blockedRows.map((r) => r.other));

  const seen = new Map<string, Conversation>();
  for (const r of rows) {
    if (blocked.has(r.other)) continue;
    if (seen.has(r.other)) {
      if (r.from_id !== userId && !r.read_at) seen.get(r.other)!.unread += 1;
      continue;
    }
    const other = await getUserById(r.other);
    if (!other) continue;
    seen.set(r.other, {
      user: other,
      last: r.body,
      lastAt: r.created_at,
      unread: r.from_id !== userId && !r.read_at ? 1 : 0,
    });
  }
  return Array.from(seen.values());
}

export type MessageView = {
  id: string;
  body: string;
  at: string;
  mine: boolean;
};

export async function messagesWith(userId: string, otherId: string): Promise<MessageView[]> {
  const rows = await db
    .prepare(
      `SELECT * FROM messages
       WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)
       ORDER BY created_at ASC LIMIT 200`,
    )
    .all<{ id: string; from_id: string; body: string; created_at: string }>(
      userId,
      otherId,
      otherId,
      userId,
    );

  await db
    .prepare("UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL")
    .run(new Date().toISOString(), otherId, userId);

  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    at: r.created_at,
    mine: r.from_id === userId,
  }));
}

export async function unreadMessages(userId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM messages WHERE to_id = ? AND read_at IS NULL")
    .get<{ n: number }>(userId);
  return row?.n ?? 0;
}

export async function unreadNotifications(userId: string): Promise<number> {
  const row = await db
    .prepare("SELECT notif_seen_at FROM users WHERE id = ?")
    .get<{ notif_seen_at: string | null }>(userId);
  const seen = row?.notif_seen_at ?? "";
  const all = await notificationsFor(userId);
  if (!seen) return all.length;
  return all.filter((n) => n.at > seen).length;
}
