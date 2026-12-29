/* ------------------------------------------------------------
   Home feed
   (แยกจาก src/lib/queries.ts — ย้ายโค้ดอย่างเดียว ไม่เปลี่ยนการทำงาน)
   ------------------------------------------------------------ */
import { unstable_cache } from "next/cache";
import { db } from "../db";
import { weekId } from "../week";
import { ProjectView, ProjectRow, SINGLE_PROJECT_SELECT, PROJECT_SELECT, POPULARITY } from "./shared";
import { toProjects, selectWithTieredAuthorCap, loadCachedPopularChips, recommendedProjects, categoryCounts } from "./projects-core";
import { NewsItem, weeklyNews, GameView, currentGame } from "./games-news";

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
        .prepare(`${SINGLE_PROJECT_SELECT} ORDER BY p.pinned DESC, p.published_at DESC LIMIT 60`)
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
