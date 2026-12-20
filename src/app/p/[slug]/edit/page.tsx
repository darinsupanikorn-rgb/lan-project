import { notFound, redirect } from "next/navigation";
import ProjectForm from "@/components/ProjectForm";
import { db } from "@/lib/db";
import { getProject } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/p/${slug}/edit`);

  const project = await getProject(slug, user.id);
  if (!project) notFound();
  if (project.author.id !== user.id) redirect(`/p/${slug}`);

  const catRows = await db
    .prepare(
      "SELECT category FROM projects WHERE coalesce(moderation_status, 'approved') = 'approved' GROUP BY category ORDER BY COUNT(*) DESC LIMIT 50",
    )
    .all<{ category: string }>();
  const categories = catRows.map((r) => r.category).filter(Boolean);
  if (!categories.includes(project.category)) categories.unshift(project.category);

  return (
    <main className="narrow">
      <h1 className="page-title">แก้ไขโปรเจค</h1>
      <p className="page-sub">ลิงก์ถาวรของโปรเจคจะไม่เปลี่ยน ({`/p/${slug}`})</p>

      <ProjectForm
        mode="edit"
        slug={slug}
        initial={{
          title: project.title,
          tagline: project.tagline,
          description: project.description,
          problem: project.problem,
          category: project.category,
          status: project.status,
          gradient: project.gradient || "g1",
          liveUrl: project.links.find((l) => l.kind === "live")?.href ?? "",
          repoUrl: project.links.find((l) => l.kind === "repo")?.href ?? "",
          videoUrl: project.videoUrl && !project.videoUrl.startsWith("/uploads/")
            ? project.videoUrl
            : "",
          tech: project.tech.join(", "),
        }}
        existingCoverUrl={project.coverUrl || ""}
        categories={categories}
        currentUser={{
          username: user.username,
          name: user.name,
          initial: user.initial,
          avatar: user.avatar,
        }}
      />
    </main>
  );
}
