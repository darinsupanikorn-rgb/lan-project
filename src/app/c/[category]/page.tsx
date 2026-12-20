import Link from "next/link";
import ProjectCard from "@/components/ProjectCard";
import { listProjectsByCategory } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const name = decodeURIComponent(category);
  const me = await getCurrentUser();
  const projects = await listProjectsByCategory(name, me?.id ?? null);

  return (
    <main className="narrow narrow-wide">
      <nav className="crumbs">
        <Link href="/">หน้าแรก</Link>
        <span className="sep">›</span>
        <span className="cur">{name}</span>
      </nav>

      <h1 className="page-title">{name}</h1>
      <p className="page-sub">{projects.length} โปรเจคในหมวดนี้</p>

      {projects.length === 0 ? (
        <p className="empty">ยังไม่มีโปรเจคในหมวดนี้</p>
      ) : (
        <div className="grid">
          {projects.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </div>
      )}
    </main>
  );
}
