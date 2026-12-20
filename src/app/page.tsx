import Link from "next/link";
import { redirect } from "next/navigation";
import CategoryRail, { type CatItem } from "@/components/CategoryRail";
import EmptyProjects from "@/components/EmptyProjects";
import HeroCarousel from "@/components/HeroCarousel";
import NewsBar from "@/components/NewsBar";
import Shelf from "@/components/Shelf";
import ProjectCard from "@/components/ProjectCard";
import TourGuide, { type TourStep } from "@/components/TourGuide";
import {
  categoryCounts,
  currentGame,
  listProjects,
  recommendedProjects,
  searchProjects,
  weeklyNews,
} from "@/lib/queries";
import { categoriesFor } from "@/lib/interests";
import { expandQuery, POPULAR_QUERIES } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";
import { weekId } from "@/lib/week";

const CLASSES = ["cs1", "cs2", "cs3", "cs4", "cs5", "cs6", "cs7", "cs8"];

export default async function HomePage() {
  const user = await getCurrentUser();

  // ยังไม่เคยตอบแบบสอบถามตอนเข้าแอป → พาไปก่อน
  if (user && !user.onboarded) redirect("/welcome");

  const viewerId = user?.id ?? null;
  const recCats = user ? categoriesFor(user.interests) : [];

  // ทุกคิวรีเป็นอิสระต่อกัน → ยิงพร้อมกันทั้งหมด (เดิมชิปค้นหาวิ่งทีละคำแบบเรียงคิว)
  const [popular, newestRaw, cats, game, newsThisWeek, newsLatest, recs, chipHits] =
    await Promise.all([
      listProjects({ order: "popular", limit: 6, viewerId }),
      listProjects({ order: "new", limit: 10, viewerId }),
      categoryCounts(viewerId),
      currentGame(viewerId),
      weeklyNews(weekId()),
      weeklyNews(undefined, 5),
      recCats.length ? recommendedProjects(recCats, viewerId, 6) : Promise.resolve([]),
      Promise.all(POPULAR_QUERIES.map((c) => searchProjects(expandQuery(c.q), viewerId))),
    ]);
  const featured = popular.slice(0, 5);

  // "มาใหม่" ไม่ซ้ำกับ "ยอดนิยมตอนนี้"
  const popularSlugs = new Set(popular.map((p) => p.slug));
  const newest = newestRaw.filter((p) => !popularSlugs.has(p.slug)).slice(0, 4);

  // ชิปค้นหา: แสดงเฉพาะคำที่ค้นแล้วเจอผลจริง (สูงสุด 6)
  const chips = POPULAR_QUERIES.filter((_c, i) => chipHits[i].length > 0).slice(0, 6);

  // ถ้าสัปดาห์นี้ยังไม่มีข่าว ให้ขึ้นข่าวล่าสุดแทน (ไม่ให้แถบข่าวหาย)
  const news = newsThisWeek.length ? newsThisWeek : newsLatest;

  const items: CatItem[] = cats.map((c, i) => ({
    label: c.category,
    count: c.count,
    cls: CLASSES[i % CLASSES.length],
    href: `/c/${encodeURIComponent(c.category)}`,
  }));

  // ทัวร์นำทางด้วยมาสคอต (ขั้นที่ไม่มี element จริงจะถูกข้ามเอง)
  const tourSteps: TourStep[] = [
    {
      target: "hero",
      kind: "girl",
      title: "สวัสดี! เราจะพาดูเอง",
      body: "นี่คือ Lan Project — รวมแอปและโปรเจคที่คนไทยสร้างกัน ลองใช้ได้ทันที ไม่ต้องติดตั้ง",
    },
    {
      target: "search",
      kind: "boy",
      title: "ค้นด้วย “ปัญหา” ที่เจอ",
      body: "ไม่ต้องรู้ชื่อแอป พิมพ์ว่า “ต้องติวสอบ” หรือ “จดบัญชี” ก็เจอสิ่งที่ช่วยได้",
    },
    {
      target: "categories",
      kind: "girl",
      title: "หรือเลือกตามหมวด",
      body: "เกม การศึกษา เครื่องมือ ฯลฯ — เลือกหมวดที่สนใจแล้วดูของทั้งหมดในหมวดนั้น",
    },
    {
      target: "game",
      kind: "boy",
      title: "มีมินิเกมให้เล่น",
      body: "มินิเกมประจำสัปดาห์ เล่นฟรีไม่ต้องเข้าสู่ระบบ และบันทึกผลได้",
    },
    {
      target: "popular",
      kind: "girl",
      title: "โปรเจคยอดนิยม",
      body: "กดการ์ดเพื่อเปิดดูรายละเอียด ลองเล่น หรือบันทึกไว้ก่อนก็ได้",
    },
    user
      ? {
          target: "profile",
          kind: "boy",
          title: "นี่คือโปรไฟล์ของคุณ",
          body: "จากตรงนี้ลงโปรเจคใหม่ แก้ไขของเดิม หรือดูสถิติของคุณได้เลย",
        }
      : {
          target: "login",
          kind: "boy",
          title: "พร้อมแล้ว? เข้าสู่ระบบ",
          body: "ใช้อีเมลหรือ Google ก็ได้ เพื่อกดถูกใจ บันทึก แชท และลงโปรเจคของคุณเอง",
        },
  ];


  return (
    <main className="home">
      {/* ---------- ข่าวประจำสัปดาห์ (สไลด์บาร์ด้านบน) ---------- */}
      <NewsBar items={news} />

      {/* ---------- Hero (carousel) ---------- */}
      <div data-tour="hero">
        <HeroCarousel items={featured} />
      </div>

      {/* ---------- Search ---------- */}
      <section className="search-sec" data-tour="search">
        <form className="hero-search" action="/search" method="get">
          <span className="ico" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="17"
              height="17"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4 4" />
            </svg>
          </span>
          <input
            name="q"
            placeholder="ค้นหาโปรเจค ผู้ใช้ หรือเครื่องมือ"
            aria-label="ค้นหาโปรเจค"
            autoComplete="off"
          />
          <button className="btn primary" type="submit">
            ค้นหา
          </button>
        </form>

        <div className="chip-row">
          <span className="chip-label">ลองค้น:</span>
          {chips.map((c) => (
            <Link key={c.q} className="q-chip" href={`/search?q=${encodeURIComponent(c.q)}`}>
              {c.label}
            </Link>
          ))}
        </div>
      </section>

      {user && !user.onboarded && (
        <section className="onboard-banner">
          <span>👋 บอกอายุ อาชีพ และสิ่งที่สนใจเพิ่มหน่อยไหม? เพื่อให้ฟีดตรงกับคุณ</span>
          <Link className="btn soft" href="/welcome">
            ตอบ 3 ข้อ
          </Link>
        </section>
      )}

      {/* ---------- แนะนำสำหรับคุณ ---------- */}
      {recs.length > 0 && (
        <section className="sec" data-reveal suppressHydrationWarning>
          <div className="sec-head">
            <h2>
              แนะนำสำหรับคุณ
            </h2>
            <Link className="more" href="/apps">
              ดูทั้งหมด ›
            </Link>
          </div>
          <Shelf>
            {recs.map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </Shelf>
        </section>
      )}

      {/* ---------- Categories ---------- */}
      {items.length > 0 && <CategoryRail items={items} />}

      {/* ---------- Mini-game announcement ---------- */}
      {game.featured && (
      <section className="game-strip" aria-label="มินิเกมประจำสัปดาห์" data-tour="game">
        <span className="gs-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M7 7h10c2 0 3 2 3.5 4l1 6c.4 3-2 4-4 2l-3-3h-5l-3 3c-2 2-4.4 1-4-2l1-6C4 9 5 7 7 7Z" /><path d="M6 11h4m-2-2v4m8-2h.01m2 2h.01" /></svg>
        </span>
        <div className="gs-main">
          <b>มินิเกมประจำสัปดาห์</b>
          <span>
            สัปดาห์นี้สุ่มได้: {game.featured?.title ?? "โปรเจคเกม"} ·{" "}
            {game.leader
              ? `ผู้นำ: ${game.leader.user.name} (ชนะ ${game.leader.wins})`
              : "ยังไม่มีผู้เล่น"}
            {" "}· เข้าไปเล่นแล้วบันทึกผลได้
          </span>
        </div>
        <Link className="btn primary" href="/game">
          ดูมินิเกม
        </Link>
      </section>
      )}

      {popular.length === 0 && newest.length === 0 && (
        <EmptyProjects canCreate={Boolean(user)} />
      )}

      {/* ---------- Popular ---------- */}
      {popular.length > 0 && (
      <section className="sec" data-reveal suppressHydrationWarning data-tour="popular">
        <div className="sec-head">
          <h2>
            ยอดนิยมตอนนี้
          </h2>
          <Link className="more" href="/search?sort=popular">
            ดูทั้งหมด ›
          </Link>
        </div>
        <Shelf>
          {popular.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </Shelf>
      </section>
      )}

      {/* ---------- New ---------- */}
      {newest.length > 0 && (
      <section className="sec" data-reveal suppressHydrationWarning>
        <div className="sec-head">
          <h2>
            มาใหม่
          </h2>
          <Link className="more" href="/search?sort=new">
            ดูทั้งหมด ›
          </Link>
        </div>
        <div className="grid">
          {newest.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </div>
      </section>
      )}

      <TourGuide steps={tourSteps} />
    </main>
  );
}
