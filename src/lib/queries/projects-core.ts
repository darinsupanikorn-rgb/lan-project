import { unstable_cache } from "next/cache";
import { db } from "../db";
import { hasValidLiveLink } from "../links";
import { expandQuery, POPULAR_QUERIES, termMatchesText, thaiSegments } from "../search";
import {
  POPULARITY,
  PROJECT_SELECT,
  buildProject,
  sanitizeProjectLinks,
  visibleProjects,
  type ProjectRow,
  type ProjectView,
} from "./shared";
import { getUserById, getUsersByIds } from "./users";

export async function toProject(row: ProjectRow, viewerId?: string | null): Promise<ProjectView> {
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
export async function toProjects(
  rows: ProjectRow[],
  viewerId?: string | null,
): Promise<ProjectView[]> {
  if (!rows.length) return [];

  const ids = rows.map((r) => r.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.author_id)));

  const [authors, linkRows, likedRows, forkedRows] = await Promise.all([
    getUsersByIds(authorIds),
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
 * คัดโปรเจคตาม Quality Gate + Author Cap แบบจัดลำดับขั้น (Tiered)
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

  fillFromPool(primary, maxPerAuthor);

  let overflowCap = maxPerAuthor + 1;
  while (picked.length < limit && picked.length < primary.length) {
    const before = picked.length;
    fillFromPool(primary, overflowCap);
    if (picked.length === before) break;
    overflowCap++;
  }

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

export async function getProject(slug: string, viewerId?: string | null): Promise<ProjectView | null> {
  const row = await db.prepare(`${PROJECT_SELECT} WHERE p.slug = ?`).get<ProjectRow>(viewerId ?? null, slug);
  return row ? toProject(row, viewerId) : null;
}

export async function getProjectById(id: string, viewerId?: string | null): Promise<ProjectView | null> {
  const row = await db.prepare(`${PROJECT_SELECT} WHERE p.id = ?`).get<ProjectRow>(viewerId ?? null, id);
  return row ? toProject(row, viewerId) : null;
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

export const loadCachedPopularChips = unstable_cache(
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

export async function popularSearchChips(): Promise<{ label: string; q: string }[]> {
  return loadCachedPopularChips();
}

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

export async function listAllProjectsForApps(viewerId?: string | null): Promise<ProjectView[]> {
  if (!viewerId) return loadCachedAllProjectsPublic();
  return listProjects({ order: "new", limit: 200, viewerId });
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
