import Link from "next/link";
import EmptyProjects from "@/components/EmptyProjects";
import ProjectCard from "@/components/ProjectCard";
import { listAllProjectsForApps } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata = {
  title: `แอปทั้งหมด — ${SITE_NAME}`,
  description: "สำรวจแอปและโปรเจคทั้งหมดบน Lan Project แยกตามหมวดหมู่ ลองใช้งานจริงได้ทันที",
  alternates: { canonical: "/apps" },
  openGraph: {
    title: `แอปทั้งหมด — ${SITE_NAME}`,
    description: "สำรวจแอปและโปรเจคทั้งหมดบน Lan Project แยกตามหมวดหมู่",
    url: "/apps",
  },
};

export default async function AppsPage() {
  const me = await getCurrentUser();
  const projects = await listAllProjectsForApps(me?.id ?? null);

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

      {ordered.map(([category, list]) => (
        <section className="sec" key={category}>
          <div className="sec-head">
            <h2>
              {category} ({list.length})
            </h2>
            <Link className="more" href={`/c/${encodeURIComponent(category)}`}>
              หมวดนี้ทั้งหมด ›
            </Link>
          </div>
          {/* แต่ละหมวดโชว์แค่ 8 ใบแรก ที่เหลือกด "หมวดนี้ทั้งหมด" — หน้าไม่ยาวเป็นกิโล */}
          <div className="grid">
            {list.slice(0, 8).map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
