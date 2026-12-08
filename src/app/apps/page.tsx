import Link from "next/link";
import EmptyProjects from "@/components/EmptyProjects";
import ProjectCard from "@/components/ProjectCard";
import { listProjects } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "แอปทั้งหมด — Lan Project" };

export default async function AppsPage() {
  const me = await getCurrentUser();
  const projects = await listProjects({ order: "new", limit: 200, viewerId: me?.id ?? null });

  const groups = new Map<string, typeof projects>();
  for (const p of projects) {
    const list = groups.get(p.category) ?? [];
    list.push(p);
    groups.set(p.category, list);
  }
  const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">แอปทั้งหมด</h1>
      <p className="page-sub">{projects.length} โปรเจคในระบบ</p>

      {projects.length === 0 && <EmptyProjects canCreate={Boolean(me)} />}

      {ordered.map(([category, list], gi) => (
        <section className="sec" key={category}>
          <div className="sec-head">
            <h2>
              <span className="idx">{String(gi + 2).padStart(2, "0")}</span>
              {category} ({list.length})
            </h2>
            <Link className="more" href={`/c/${encodeURIComponent(category)}`}>
              หมวดนี้ทั้งหมด ›
            </Link>
          </div>
          <div className="grid">
            {list.map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
