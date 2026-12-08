import Link from "next/link";
import ProjectCard from "@/components/ProjectCard";
import { listProjects, searchProjects } from "@/lib/queries";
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

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">
        {q.trim() ? `ผลการค้นหา “${q.trim()}”` : "โปรเจคทั้งหมด"}
      </h1>
      <p className="page-sub">
        {results.length} โปรเจค · ค้นด้วยปัญหาที่คุณมี ไม่ใช่ชื่อโปรเจค
      </p>

      <form className="hero-search" action="/search" method="get" style={{ marginBottom: 26 }}>
        <span className="ico" aria-hidden="true">
          ⌕
        </span>
        <input name="q" defaultValue={q} placeholder="วันนี้มีปัญหาอะไร?" autoComplete="off" />
        <button className="btn primary" type="submit">
          ค้นหา
        </button>
      </form>

      <div className="chip-row">
        {POPULAR_QUERIES.map((c) => (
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

      {results.length === 0 ? (
        <p className="empty">
          ยังไม่เจอโปรเจคที่ตรงกับ “{q}” — ลองใช้คำที่กว้างขึ้น เช่น ติวสอบ / บัญชี / จองคิว
        </p>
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
