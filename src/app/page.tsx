import Link from "@/components/Link";
import { redirect } from "next/navigation";
import CategoryRail, { type CatItem } from "@/components/CategoryRail";
import EmptyProjects from "@/components/EmptyProjects";
import { BrandHead, BrandSeal, BrandTicker, Manifesto, Motif, ProblemFix, pickProblemFix, thaiNum } from "@/components/Brand";
import NewsBar from "@/components/NewsBar";
import Shelf from "@/components/Shelf";
import ProjectCard from "@/components/ProjectCard";
import TourGuide, { type TourStep } from "@/components/TourGuide";
import { getHomeFeed } from "@/lib/queries";
import { categoriesFor } from "@/lib/interests";
import { getCurrentUser } from "@/lib/session";
import { localizeProjects, translateFields } from "@/lib/translate";

const GREETINGS = [
  "วันนี้อยากลองแอปอะไร?",
  "ปัญหาเล็กๆ ก็มีแอปช่วยได้",
  "ลองของใหม่จากคนไทยกันเถอะ",
  "ไอเดียดีๆ เริ่มจากโปรเจคเล็กๆ",
];

const CLASSES = ["cs1", "cs2", "cs3", "cs4", "cs5", "cs6", "cs7", "cs8"];

export default async function HomePage() {
  const user = await getCurrentUser();

  // ยังไม่เคยตอบแบบสอบถามตอนเข้าแอป → พาไปก่อน
  if (user && !user.onboarded) redirect("/welcome");

  const viewerId = user?.id ?? null;
  const recCats = user ? categoriesFor(user.interests) : [];

  // ดึงฟีดหน้าแรกที่ผ่าน Quality Gate + Author Cap และ Server Cache (ลดคอขวด DB ตอนคนเข้าพร้อมกัน)
  const feed = await getHomeFeed(viewerId, recCats);
  const { cats, chips } = feed;
  const [featured, popular, newest, recs, [weekly = null], news] = await Promise.all([
    localizeProjects(feed.featured),
    localizeProjects(feed.popular),
    localizeProjects(feed.newest),
    localizeProjects(feed.recs),
    localizeProjects(feed.game.featured ? [feed.game.featured] : []),
    translateFields(feed.news, ["title", "body"]),
  ]);
  const game = { ...feed.game, featured: weekly };

  const items: CatItem[] = cats.map((c, i) => ({
    label: c.category,
    count: c.count,
    cls: CLASSES[i % CLASSES.length],
    href: `/c/${encodeURIComponent(c.category)}`,
  }));

  // "ปัญหา → ทางแก้" ใช้เฉพาะโปรเจคที่เจ้าของกรอกช่องปัญหาไว้
  const problemFix = pickProblemFix([featured, popular, newest]);

  // เลขลำดับหัวข้อ (๐๑, ๐๒, ...) นับตามส่วนที่แสดงจริง ไม่มีเลขข้าม
  let n = 0;
  const num = {
    recs: recs.length > 0 ? ++n : 0,
    featured: featured.length > 0 ? ++n : 0,
    category: items.length > 0 ? ++n : 0,
    problem: problemFix.length > 0 ? ++n : 0,
    popular: popular.length > 0 ? ++n : 0,
    newest: newest.length > 0 ? ++n : 0,
    game: game.featured ? ++n : 0,
    manifesto: ++n,
  };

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
      target: "popular",
      kind: "girl",
      title: "โปรเจคยอดนิยม",
      body: "กดการ์ดเพื่อเปิดดูรายละเอียด ลองเล่น หรือบันทึกไว้ก่อนก็ได้",
    },
    {
      target: "game",
      kind: "boy",
      title: "มีมินิเกมให้เล่น",
      body: "มินิเกมประจำสัปดาห์ เล่นฟรีไม่ต้องเข้าสู่ระบบ และบันทึกผลได้",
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
      <BrandTicker />

      {/* ---------- Hero: คำทักทายหมุน + ค้นด้วยปัญหา ---------- */}
      <section className="brand-hero" data-tour="hero">
        <div className="bh-seal">
          <BrandSeal id="hero" />
        </div>
        <div className="bhero-kicker">
          <span className="bhero-dot" aria-hidden="true" />
          ที่รวมโปรเจคคนไทย
        </div>
        <h1 className="greet">
          {GREETINGS.map((g, i) => (
            <span key={g} className={`greet-line greet-${i}`} aria-hidden={i > 0 ? true : undefined}>
              {g}
            </span>
          ))}
        </h1>
        <p className="bhero-sub">พิมพ์ปัญหาที่เจอ แล้วเจอแอปที่คนไทยทำมาแก้</p>

        <form className="hero-search" action="/search" method="get" data-tour="search">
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
            placeholder="พิมพ์ปัญหา เช่น อยากจดรายจ่าย"
            aria-label="ค้นหาด้วยปัญหาที่เจอ"
            autoComplete="off"
          />
          <button className="btn primary" type="submit">
            ค้นหา
          </button>
        </form>

        {chips.length > 0 && (
          <div className="chip-row">
            <span className="chip-label">ลองค้น</span>
            {chips.map((c) => (
              <Link key={c.q} className="q-chip" href={`/search?q=${encodeURIComponent(c.q)}`}>
                {c.label}
              </Link>
            ))}
          </div>
        )}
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
          <BrandHead num={num.recs} kicker="จากสิ่งที่คุณสนใจ" title="แนะนำสำหรับคุณ" href="/apps" />
          <Shelf>
            {recs.map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </Shelf>
        </section>
      )}

      {/* ---------- แนะนำสัปดาห์นี้ (เดิมอยู่ในสไลด์ด้านบน) ---------- */}
      {featured.length > 0 && (
        <section className="sec has-motif" data-reveal suppressHydrationWarning>
          <Motif name="rocket" size={120} rotate={28} className="m-head" />
          <BrandHead num={num.featured} kicker="คัดโดยทีมลาน" title="แนะนำสัปดาห์นี้" href="/apps" />
          <Shelf>
            {featured.map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </Shelf>
        </section>
      )}

      {/* ---------- Categories ---------- */}
      {items.length > 0 && <CategoryRail items={items} num={num.category} />}

      {popular.length === 0 && newest.length === 0 && (
        <EmptyProjects canCreate={Boolean(user)} />
      )}

      <ProblemFix items={problemFix} num={num.problem} />

      {/* ---------- Popular ---------- */}
      {popular.length > 0 && (
      <section className="sec has-motif" data-reveal suppressHydrationWarning data-tour="popular">
        <Motif name="elephant" size={150} className="m-head" />
        <BrandHead num={num.popular} kicker="คนลองเยอะสุดตอนนี้" title="ยอดนิยม" href="/search?sort=popular" />
        <Shelf>
          {popular.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </Shelf>
      </section>
      )}

      {/* ---------- New ---------- */}
      {newest.length > 0 && (
      <section className="sec has-motif" data-reveal suppressHydrationWarning>
        <Motif name="prasat" size={130} className="m-head" />
        <Motif name="phin" size={240} rotate={-24} className="m-body" />
        <BrandHead num={num.newest} kicker="เพิ่งขึ้นลาน" title="มาใหม่" href="/search?sort=new" />
        <div className="grid">
          {newest.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </div>
      </section>
      )}

      {/* ---------- ของเสริม: ย้ายมาไว้ท้ายหน้า ให้โปรเจคได้อยู่ด้านบน ---------- */}
      {game.featured && (
      <section className="week-game" aria-label="มินิเกมประจำสัปดาห์" data-tour="game">
        <BrandHead num={num.game} kicker="เล่นแข่งกันทั้งลาน" title="มินิเกมประจำสัปดาห์" href="/game" moreLabel="ดูมินิเกม ›" />
        <div className="wg-card">
          <Link className="wg-cover" href={`/p/${game.featured.slug}`} aria-label={`เปิดโปรเจค ${game.featured.title}`}>
            {game.featured.coverUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={game.featured.coverUrl} alt="" loading="lazy" />
            ) : (
              <span className={`wg-cover-fill ${game.featured.gradient}`}>{game.featured.title}</span>
            )}
            <span className="wg-badge">สุ่มได้สัปดาห์นี้</span>
          </Link>
          <div className="wg-body">
            <small>เกมของสัปดาห์</small>
            <h3>{game.featured.title}</h3>
            <p>{game.featured.problem?.trim() || game.featured.tagline}</p>
            <div className="wg-board">
              <b>อันดับตอนนี้</b>
              {game.players.length ? (
                <ol>
                  {game.players.slice(0, 3).map((pl, i) => (
                    <li key={pl.user.id}>
                      <span className="wg-rank">{thaiNum(i + 1, 1)}</span>
                      <span className="wg-name">{pl.user.name}</span>
                      <span className="wg-wins">ชนะ {pl.wins}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="wg-empty">ยังไม่มีใครเล่น — เป็นคนแรกของสัปดาห์เลย</p>
              )}
            </div>
            <div className="wg-actions">
              <Link className="btn primary" href="/game">เล่นเลย</Link>
              <Link className="btn ghost" href={`/p/${game.featured.slug}`}>ดูโปรเจค</Link>
            </div>
          </div>
        </div>
      </section>
      )}

      <Manifesto num={num.manifesto} />

      <NewsBar items={news} />

      <TourGuide steps={tourSteps} />
    </main>
  );
}
