/* ------------------------------------------------------------
   Projects (list/search/catalog/quality gate)
   (แยกจาก src/lib/queries.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { unstable_cache } from "next/cache";
import { db } from "../db";
import { hasValidLiveLink } from "../links";
import { POPULAR_QUERIES, rankProjects, type SearchDoc } from "../search";
import { ProjectView, ProjectRow, visibleProjects, SINGLE_PROJECT_SELECT, PROJECT_SELECT, POPULARITY, sanitizeProjectLinks, buildProject } from "./shared";
import { getUserById, getUsersByIds } from "./users";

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

const PUBLIC_CATALOG_MAX = 300;

const DELTA_CATALOG_LIMIT = 100;

/**
 * แคชรายการโปรเจคสาธารณะที่อนุมัติแล้ว (พร้อมผู้เขียนและลิงก์) ไว้ 60 วินาที
 * เพื่อให้ทั้งผู้เยี่ยมชมและผู้ใช้ที่ล็อกอินเรียงตาม "ยอดนิยม" / "มาใหม่" ได้ทันทีโดยไม่ต้องสแกนและ Hydrate ผู้เขียนใหม่ทุกครั้ง
 * (ถูกสั่งล้างทันทีผ่าน updateTag('projects' | 'home-feed') เมื่อมีการไลก์ ฟอร์ก คอมเมนต์ แก้โปรเจค หรือเปลี่ยนความเป็นส่วนตัว)
 */

const loadCachedPublicCatalog = unstable_cache(
  async (): Promise<ProjectView[]> => {
    const rows = await db
      .prepare(
        `${PROJECT_SELECT} ORDER BY p.pinned DESC, ${POPULARITY} DESC, p.published_at DESC LIMIT ?`,
      )
      .all<ProjectRow>(null, PUBLIC_CATALOG_MAX);
    return toProjects(rows, null);
  },
  ["public-projects-catalog-v1"],
  { revalidate: 60, tags: ["projects", "home-feed"] },
);

function comparePopular(a: ProjectView, b: ProjectView): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  const scoreA = a.likes * 3 + a.comments * 2;
  const scoreB = b.likes * 3 + b.comments * 2;
  if (scoreB !== scoreA) return scoreB - scoreA;
  return a.published < b.published ? 1 : a.published > b.published ? -1 : 0;
}

function compareNewest(a: ProjectView, b: ProjectView): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return a.published < b.published ? 1 : a.published > b.published ? -1 : 0;
}

/** ดึงเฉพาะโปรเจคที่ไม่ใช่ public+approved แต่ผู้ชมที่ล็อกอินมีสิทธิ์เห็น (ใช้ SINGLE_PROJECT_SELECT เพื่อไม่สแกน GROUP BY ทั้งตาราง) */

async function viewerPrivateDeltaProjects(
  viewerId: string,
): Promise<{ items: ProjectView[]; complete: boolean }> {
  const rows = await db
    .prepare(
      `${SINGLE_PROJECT_SELECT}
       WHERE coalesce(p.moderation_status, 'approved') <> 'approved'
          OR EXISTS (SELECT 1 FROM users u2 WHERE u2.id = p.author_id AND u2.visibility <> 'public')
       ORDER BY p.pinned DESC, p.published_at DESC
       LIMIT ${DELTA_CATALOG_LIMIT}`,
    )
    .all<ProjectRow>(viewerId);
  if (!rows.length) return { items: [], complete: true };
  return { items: await toProjects(rows, null), complete: rows.length < DELTA_CATALOG_LIMIT };
}

/** ทับสถานะ liked / forked ของผู้ใช้ที่ล็อกอินด้วย PK lookup เบา ๆ เฉพาะโปรเจคที่จะแสดงผล */

async function overlayViewerState(
  projects: ProjectView[],
  viewerId?: string | null,
): Promise<ProjectView[]> {
  if (!viewerId || !projects.length) return projects;
  const ids = projects.map((p) => p.id);
  const [likedRows, forkedRows] = await Promise.all([
    db
      .prepare("SELECT project_id FROM likes WHERE user_id = ? AND project_id = ANY(?)")
      .all<{ project_id: string }>(viewerId, ids),
    db
      .prepare("SELECT project_id FROM forks WHERE user_id = ? AND project_id = ANY(?)")
      .all<{ project_id: string }>(viewerId, ids),
  ]);
  const liked = new Set(likedRows.map((r) => r.project_id));
  const forked = new Set(forkedRows.map((r) => r.project_id));
  return projects.map((p) => ({
    ...p,
    liked: liked.has(p.id),
    forked: forked.has(p.id),
  }));
}

async function getCatalogForViewer(
  viewerId: string | null | undefined,
  order: "popular" | "new",
): Promise<{ items: ProjectView[]; complete: boolean }> {
  const [publicList, delta] = await Promise.all([
    loadCachedPublicCatalog(),
    viewerId
      ? viewerPrivateDeltaProjects(viewerId)
      : Promise.resolve({ items: [] as ProjectView[], complete: true }),
  ]);
  // ใช้แคชในการเรียง/slice ได้เฉพาะเมื่อ "ทั้งสองส่วน" ไม่ถูก LIMIT ตัดขาด — ไม่เช่นนั้นต้อง fallback ไป SQL เต็ม
  const complete = publicList.length < PUBLIC_CATALOG_MAX && delta.complete;

  if (!delta.items.length && order === "popular") {
    return { items: publicList, complete };
  }

  const byId = new Map<string, ProjectView>();
  for (const p of publicList) byId.set(p.id, p);
  for (const p of delta.items) byId.set(p.id, p);
  const merged = Array.from(byId.values());
  merged.sort(order === "new" ? compareNewest : comparePopular);
  return { items: merged, complete };
}

export async function getProject(slug: string, viewerId?: string | null): Promise<ProjectView | null> {
  const row = await db.prepare(`${SINGLE_PROJECT_SELECT} WHERE p.slug = ?`).get<ProjectRow>(viewerId ?? null, slug);
  return row ? toProject(row, viewerId) : null;
}

/** หลายโปรเจคในคิวรีเดียว (เฉพาะที่คนนี้มีสิทธิ์เห็น) */

export async function getProjectsBySlugs(slugs: string[], viewerId?: string | null): Promise<ProjectView[]> {
  const unique = [...new Set(slugs)];
  if (!unique.length) return [];
  const rows = await db.prepare(`${SINGLE_PROJECT_SELECT} WHERE p.slug = ANY(?)`).all<ProjectRow>(viewerId ?? null, unique);
  return toProjects(rows, viewerId);
}

export async function getProjectById(id: string, viewerId?: string | null): Promise<ProjectView | null> {
  const row = await db.prepare(`${SINGLE_PROJECT_SELECT} WHERE p.id = ?`).get<ProjectRow>(viewerId ?? null, id);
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

  if (limit <= 250) {
    const { items: catalog, complete } = await getCatalogForViewer(viewerId, order);
    // ใช้แคชเมื่อชุดข้อมูลสาธารณะและ delta ไม่ถูก LIMIT ตัดขาดทั้งคู่ → ผลเรียง/slice ตรง SQL จริง
    if (complete) {
      const selected =
        !maxPerAuthor && !qualityGate
          ? catalog.slice(0, limit)
          : selectWithTieredAuthorCap(catalog, {
              limit,
              maxPerAuthor: maxPerAuthor ?? limit,
              mode: qualityGate ?? "shelf",
            });
      return overlayViewerState(selected, viewerId);
    }
  }

  const orderBy =
    order === "new"
      ? "p.pinned DESC, p.published_at DESC"
      : `p.pinned DESC, ${POPULARITY} DESC, p.published_at DESC`;
  const fetchLimit = maxPerAuthor || qualityGate ? Math.max(limit * 6, 40) : limit;
  // popular ใช้ aggregate join เพื่อ ORDER BY lc/cc; order="new" ใช้ subquery เฉพาะแถวผลลัพธ์ (ไม่สแกน GROUP BY ทั้งตาราง)
  const selectSql = order === "popular" ? PROJECT_SELECT : SINGLE_PROJECT_SELECT;
  const rows = await db
    .prepare(`${selectSql} ORDER BY ${orderBy} LIMIT ?`)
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
    .prepare(`${SINGLE_PROJECT_SELECT} WHERE p.author_id = ? ORDER BY p.pinned DESC, p.published_at DESC`)
    .all<ProjectRow>(viewerId ?? null, username);
  return toProjects(rows, viewerId);
}

type SearchRow = SearchDoc & { likes: number; link_status: string | null };

/** เฉพาะข้อความที่ใช้ค้น ของทุกโปรเจคที่คนนี้มีสิทธิ์เห็น (ไม่รวมบัญชีที่ถูกระงับ) */

async function searchIndex(viewerId?: string | null): Promise<SearchRow[]> {
  return db
    .prepare(
      `SELECT p.id, p.title, p.tagline, coalesce(p.problem, '') AS problem, p.category,
         coalesce(p.tech, '') AS tech, coalesce(p.description, '') AS description, p.link_status,
         (SELECT COUNT(*) FROM likes l WHERE l.project_id = p.id) AS likes
       FROM ${visibleProjects} p JOIN users a ON a.id = p.author_id
       WHERE coalesce(a.banned, 0) = 0
       ORDER BY p.published_at DESC
       LIMIT 3000`,
    )
    .all<SearchRow>(viewerId ?? null);
}

/**
 * ค้นโปรเจคด้วยคำถามหรือปัญหา (จัดอันดับโดย rankProjects ใน search.ts)
 * คะแนนใกล้กันจะดันตัวที่คนถูกใจมากกว่าขึ้นเล็กน้อย และดันลิงก์ที่ตายแล้วลงท้าย
 */

export async function searchProjects(
  query: string,
  viewerId?: string | null,
  /** minShare: ตัดผลที่คะแนนต่ำกว่าสัดส่วนนี้ของอันดับ 1 (แชทบอทตอบไม่กี่รายการ จึงต้องแม่นกว่าหน้าค้นหา) */
  { limit = 60, minCoverage, minShare = 0 }: { limit?: number; minCoverage?: number; minShare?: number } = {},
): Promise<ProjectView[]> {
  if (!query.trim()) return [];
  const ranked = rankProjects(query, await searchIndex(viewerId), {
    minCoverage,
    boost: (doc) => Math.log10(1 + doc.likes) * 0.06,
  });
  const hits = ranked.filter((h) => h.score >= ranked[0].score * minShare);
  const alive = hits.filter((h) => h.doc.link_status !== "dead");
  const dead = hits.filter((h) => h.doc.link_status === "dead");
  const ids = [...alive, ...dead].slice(0, limit).map((h) => h.doc.id);
  if (!ids.length) return [];

  const rows = await db
    .prepare(`${SINGLE_PROJECT_SELECT} WHERE p.id = ANY(?)`)
    .all<ProjectRow>(viewerId ?? null, ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return toProjects(
    ids.map((id) => byId.get(id)).filter((r): r is ProjectRow => Boolean(r)),
    viewerId,
  );
}

/**
 * คำนวณชิปคำค้นยอดนิยมที่มีผลลัพธ์จริงด้วย 1 Query เบา ๆ และ Cache ไว้ 5 นาที
 * (แทนการยิง searchProjects() เต็มรูปแบบ 8–10 ครั้งทุกครั้งที่มีคนเปิดหน้าแรก)
 */

export const loadCachedPopularChips = unstable_cache(
  async (): Promise<{ label: string; q: string }[]> => {
    const docs = await searchIndex(null);
    return POPULAR_QUERIES.filter((chip) => rankProjects(chip.q, docs, { minCoverage: 0.5 }).length > 0).slice(0, 6);
  },
  ["home-popular-chips-v2"],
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
      .prepare(`${SINGLE_PROJECT_SELECT} ORDER BY p.pinned DESC, p.published_at DESC LIMIT 200`)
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
    .prepare(`${SINGLE_PROJECT_SELECT} WHERE p.category = ? ORDER BY p.published_at DESC`)
    .all<ProjectRow>(viewerId ?? null, category);
  return toProjects(rows, viewerId);
}

export async function listForkedProjects(
  userId: string,
  viewerId?: string | null,
): Promise<ProjectView[]> {
  const rows = await db
    .prepare(
      `${SINGLE_PROJECT_SELECT}
       JOIN forks f2 ON f2.project_id = p.id AND f2.user_id = ?
       ORDER BY f2.created_at DESC`,
    )
    .all<ProjectRow>(viewerId ?? null, userId);
  return toProjects(rows, viewerId);
}

export async function savedProjects(userId: string): Promise<ProjectView[]> {
  const rows = await db
    .prepare(
      `${SINGLE_PROJECT_SELECT}
       JOIN likes l2 ON l2.project_id = p.id AND l2.user_id = ?
       ORDER BY l2.created_at DESC`,
    )
    .all<ProjectRow>(userId, userId);
  return toProjects(rows, userId);
}

/** แนะนำโปรเจคตามหมวดที่ตรงกับความสนใจ (ใช้แคช catalog ร่วมกันแล้วทับสถานะ liked/forked ของผู้ชม) */

export async function recommendedProjects(
  categories: string[],
  viewerId?: string | null,
  limit = 6,
): Promise<ProjectView[]> {
  if (!categories.length) return [];
  const catSet = new Set(categories);
  const { items: catalog, complete } = await getCatalogForViewer(viewerId, "popular");
  if (complete) {
    const filtered = catalog.filter((p) => catSet.has(p.category));
    const selected = selectWithTieredAuthorCap(filtered, {
      limit,
      maxPerAuthor: 2,
      mode: "shelf",
    });
    return overlayViewerState(selected, viewerId);
  }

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
