import Link from "next/link";
import { redirect } from "next/navigation";
import CategoryRail, { type CatItem } from "@/components/CategoryRail";
import EmptyProjects from "@/components/EmptyProjects";
import HeroCarousel from "@/components/HeroCarousel";
import NewsBar from "@/components/NewsBar";
import Shelf from "@/components/Shelf";
import Sketch from "@/components/Sketch";
import ProjectCard from "@/components/ProjectCard";
import {
  categoryCounts,
  currentGame,
  listProjects,
  recommendedProjects,
  weeklyNews,
} from "@/lib/queries";
import { categoriesFor } from "@/lib/interests";
import { POPULAR_QUERIES } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";
import { weekId } from "@/lib/week";

const CLASSES = ["cs1", "cs2", "cs3", "cs4", "cs5", "cs6", "cs7", "cs8"];

export default async function HomePage() {
  const user = await getCurrentUser();

  // ยังไม่เคยตอบแบบสอบถามตอนเข้าแอป → พาไปก่อน
  if (user && !user.onboarded) redirect("/welcome");

  const viewerId = user?.id ?? null;

  const [popular, newest, cats, game, newsThisWeek] = await Promise.all([
    listProjects({ order: "popular", limit: 6, viewerId }),
    listProjects({ order: "new", limit: 4, viewerId }),
    categoryCounts(),
    currentGame(viewerId),
    weeklyNews(weekId()),
  ]);
  const featured = popular.slice(0, 5);

  // แนะนำตามความสนใจที่ผู้ใช้บอกไว้ตอนเข้าแอป
  const recCats = user ? categoriesFor(user.interests) : [];
  const recs = recCats.length ? await recommendedProjects(recCats, viewerId, 6) : [];

  // ถ้าสัปดาห์นี้ยังไม่มีข่าว ให้ขึ้นข่าวล่าสุดแทน (ไม่ให้แถบข่าวหาย)
  const news = newsThisWeek.length ? newsThisWeek : await weeklyNews(undefined, 5);

  const items: CatItem[] = cats.map((c, i) => ({
    label: c.category,
    count: c.count,
    cls: CLASSES[i % CLASSES.length],
    href: `/c/${encodeURIComponent(c.category)}`,
  }));


  return (
    <main className="home">
      {/* ---------- ข่าวประจำสัปดาห์ (สไลด์บาร์ด้านบน) ---------- */}
      <NewsBar items={news} />

      {/* ---------- Hero (carousel) ---------- */}
      <HeroCarousel items={featured} />

      {/* ---------- Search ---------- */}
      <section className="search-sec">
        <form className="hero-search" action="/search" method="get">
          <span className="ico" aria-hidden="true">
            ⌕
          </span>
          <input
            name="q"
            placeholder="วันนี้มีปัญหาอะไร?"
            aria-label="ค้นหาโปรเจค"
            autoComplete="off"
          />
          <button className="btn primary" type="submit">
            ค้นหา
          </button>
        </form>

        <div className="chip-row">
          <span className="chip-label">ลองค้น:</span>
          {POPULAR_QUERIES.slice(0, 5).map((c) => (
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
        <section className="sec" data-reveal>
          <div className="sec-head">
            <h2>
              <span className="idx">★</span>แนะนำสำหรับคุณ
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
      <section className="game-strip" aria-label="มินิเกมประจำสัปดาห์">
        <span className="gs-ico" aria-hidden="true">
          🎮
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
      <section className="sec" data-reveal>
        <div className="sec-head">
          <h2>
            <span className="idx">02</span>ยอดนิยมตอนนี้
            <Sketch kind="underline" className="sk-head" />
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
      <section className="sec" data-reveal>
        <div className="sec-head">
          <h2>
            <span className="idx">03</span>มาใหม่
            <Sketch kind="underline" className="sk-head" />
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

    </main>
  );
}
