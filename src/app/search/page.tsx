import Link from "next/link";
import Avatar from "@/components/Avatar";
import ProjectCard from "@/components/ProjectCard";
import { listProjects, searchProjects, searchUsers } from "@/lib/queries";
import { expandQuery, POPULAR_QUERIES } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string }>;
}) {
  const { q = "", sort = "" } = await searchParams;
  const me = await getCurrentUser();
  const viewerId = me?.id ?? null;

  const results = q.trim()
    ? await searchProjects(expandQuery(q), viewerId)
    : await listProjects({
        order: sort === "new" ? "new" : "popular",
        limit: 60,
        viewerId,
      });

  // ค้นหาผู้ใช้ด้วยคำเดียวกัน (เฉพาะเมื่อมีคำค้น) — แสดงแยกจากโปรเจค
  const userHits = q.trim() ? await searchUsers(q) : [];

  // ชิปค้นหา: แสดงเฉพาะคำที่ค้นแล้วเจอผลจริง (สูงสุด 6) — ค้นทุกคำพร้อมกัน
  const chipHits = await Promise.all(
    POPULAR_QUERIES.map((c) => searchProjects(expandQuery(c.q), viewerId)),
  );
  const chips = POPULAR_QUERIES.filter((_c, i) => chipHits[i].length > 0).slice(0, 6);

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">
        {q.trim() ? `ผลการค้นหา “${q.trim()}”` : "โปรเจคทั้งหมด"}
      </h1>
      <p className="page-sub">
        {results.length} โปรเจค
        {userHits.length > 0 ? ` · ${userHits.length} ผู้ใช้` : ""} · ค้นด้วยปัญหาที่คุณมี ไม่ใช่ชื่อโปรเจค
      </p>

      <form className="hero-search" action="/search" method="get" style={{ marginBottom: 26 }}>
        <span className="ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4 4" />
          </svg>
        </span>
        <input name="q" defaultValue={q} placeholder="วันนี้มีปัญหาอะไร?" autoComplete="off" />
        <button className="btn primary" type="submit">
          ค้นหา
        </button>
      </form>

      <p className="page-sub" style={{ marginTop: -14 }}>
        หาไม่เจอ? <Link href="/ai">ลองถามแชทบอทดู</Link>
      </p>

      <div className="chip-row">
        {chips.map((c) => (
          <Link key={c.q} className="q-chip" href={`/search?q=${encodeURIComponent(c.q)}`}>
            {c.label}
          </Link>
        ))}
      </div>

      <div className="sort-row">
        <Link className={sort !== "new" ? "sort-chip on" : "sort-chip"} href={`/search?q=${encodeURIComponent(q)}`}>
          ยอดนิยม
        </Link>
        <Link className={sort === "new" ? "sort-chip on" : "sort-chip"} href={`/search?q=${encodeURIComponent(q)}&sort=new`}>
          มาใหม่
        </Link>
      </div>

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
          <p className="empty">
            ยังไม่เจอโปรเจคที่ตรงกับ “{q}” — ลองใช้คำที่กว้างขึ้น เช่น ติวสอบ / บัญชี / จองคิว
          </p>
        )
      ) : (
        <div className="grid">
          {results.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </div>
      )}
    </main>
  );
}
