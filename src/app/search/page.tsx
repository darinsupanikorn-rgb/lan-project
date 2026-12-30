import { AiMark, PageBanner } from "@/components/Brand";
import Link from "@/components/Link";
import Avatar from "@/components/Avatar";
import ProjectCard from "@/components/ProjectCard";
import { listProjects, popularSearchChips, searchProjects, searchUsers } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { localizeProjects } from "@/lib/translate";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; n?: string }>;
}) {
  const { q: rawQ = "", sort = "", n = "" } = await searchParams;
  const q = String(rawQ); // ?q=a&q=b ส่งมาเป็น array

  // แสดงทีละ 24 ใบ — กด "ดูเพิ่ม" ค่อยโหลดเพิ่ม (หน้าเบาลง ไม่ต้องวาดการ์ด 60 ใบทีเดียว)
  const PAGE_SIZE = 24;
  const show = Math.min(Math.max(Number(n) || PAGE_SIZE, PAGE_SIZE), 240);
  const me = await getCurrentUser();
  const viewerId = me?.id ?? null;

  // ยิงพร้อมกันทั้ง 3 ชุด (ผลค้นหา/ผู้ใช้/ชิป) — เดิมทำเรียงคิว + ยิง searchProjects หลายครั้งทุกโหลด
  const qTrim = q.trim();
  const [found, userHits, chips] = await Promise.all([
    qTrim
      ? searchProjects(q, viewerId)
      : listProjects({
          order: sort === "new" ? "new" : "popular",
          limit: show + 1, // ขอเกินมา 1 ใบ เพื่อรู้ว่ายังมีต่อไหม
          viewerId,
        }),
    qTrim ? searchUsers(q) : Promise.resolve([]),
    popularSearchChips(),
  ]);

  const results = await localizeProjects(found);

  // ค้นไม่เจอ → อย่าปล่อยให้หน้าว่าง
  const popular =
    qTrim && !results.length && !userHits.length
      ? await localizeProjects(await listProjects({ limit: 4, viewerId, qualityGate: "shelf", maxPerAuthor: 2 }))
      : [];

  return (
    <>
      <PageBanner
        tone="blue"
        kicker="ค้นด้วยปัญหา"
        title={
          qTrim ? (
            <>
              ผลการค้นหา <span className="search-q">“{qTrim}”</span>
            </>
          ) : (
            "ค้นหาโปรเจค"
          )
        }
        sub={
          qTrim
            ? `${results.length} โปรเจค${userHits.length > 0 ? ` · ${userHits.length} ผู้ใช้` : ""}`
            : "พิมพ์ปัญหาที่เจอ ไม่ต้องรู้ชื่อโปรเจค"
        }
      >
        <form className="hero-search search-box" action="/search" method="get">
          <span className="ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4 4" />
            </svg>
          </span>
          <input name="q" defaultValue={q} placeholder="เช่น ติวสอบ, จดบัญชี, จองคิว" autoComplete="off" />
          <button className="btn primary" type="submit">
            ค้นหา
          </button>
        </form>
        {chips.length > 0 && (
          <div className="search-chips">
            <span className="chip-label">ลองค้น:</span>
            <div className="chip-row">
              {chips.map((c) => (
                <Link key={c.q} className="q-chip" href={`/search?q=${encodeURIComponent(c.q)}`}>
                  {c.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        <Link href="/ai" className="search-ai-btn">
          <AiMark size={22} /> หาไม่เจอ? ลองถามแชทบอทดู
        </Link>
      </PageBanner>

    <main className="narrow narrow-wide search-page">

      {!qTrim && <div className="search-results-head">
        <span className="search-count">
          {results.length > show ? "โปรเจกต์ทั้งหมด" : `${results.length} โปรเจกต์ทั้งหมด`}
        </span>
          <div className="seg-toggle" role="tablist" aria-label="เรียงลำดับ">
            <Link
              className={sort !== "new" ? "on" : ""}
              role="tab"
              aria-selected={sort !== "new"}
              href="/search"
            >
              ยอดนิยม
            </Link>
            <Link
              className={sort === "new" ? "on" : ""}
              role="tab"
              aria-selected={sort === "new"}
              href="/search?sort=new"
            >
              มาใหม่
            </Link>
          </div>
      </div>}

      {userHits.length > 0 && (
        <section className="sec" aria-label="ผู้ใช้ที่ค้นพบ">
          <div className="sec-head">
            <h2>ผู้ใช้</h2>
            <Link className="more" href="/developers">
              ดูทั้งหมด ›
            </Link>
          </div>
          <div className="dev-grid">
            {userHits.map((u) => (
              <Link className="dev-card" href={`/u/${u.username}`} key={u.id}>
                <Avatar user={u} className="av dev-av" />
                <span className="dev-main">
                  <b>{u.name}</b>
                  <em>
                    @{u.username} · {u.projects} ผลงาน · {u.followers} ผู้ติดตาม
                  </em>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {results.length === 0 ? (
        userHits.length === 0 && (
          <div className="se-none">
            <h2>ยังไม่มีใครทำแอปเรื่องนี้</h2>
            <p>ลองพิมพ์สั้นลงหรือใช้คำอื่น ถ้าคุณมีทางแก้อยู่แล้ว เอามาลงให้คนอื่นใช้ได้เลย</p>
            <Link className="btn primary" href="/new">
              ลงโปรเจค
            </Link>
            {popular.length > 0 && <h3>ที่คนชอบในลานตอนนี้</h3>}
            <div className="grid">
              {popular.map((p) => (
                <ProjectCard key={p.slug} project={p} />
              ))}
            </div>
          </div>
        )
      ) : (
        <>
          <div className="grid">
            {results.slice(0, show).map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </div>
          {results.length > show && (
            <div className="load-more">
              <Link
                className="btn soft"
                href={`/search?${new URLSearchParams({ q, sort, n: String(show + PAGE_SIZE) })}`}
                scroll={false}
              >
                ดูเพิ่ม
              </Link>
            </div>
          )}
        </>
      )}
    </main>
    </>
  );
}
