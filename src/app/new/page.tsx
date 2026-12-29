import { redirect } from "next/navigation";
import ProjectForm from "@/components/ProjectForm";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function NewProjectPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/new");

  const catRows = await db
    .prepare(
      "SELECT category FROM projects WHERE coalesce(moderation_status, 'approved') = 'approved' GROUP BY category ORDER BY COUNT(*) DESC LIMIT 50",
    )
    .all<{ category: string }>();
  const categories = catRows.map((r) => r.category).filter(Boolean);
  if (!categories.includes("เครื่องมือ")) categories.unshift("เครื่องมือ");

  return (
    <main className="narrow pf-page">
      <h1 className="page-title">ลงโปรเจค</h1>

      <ProjectForm
        mode="create"
        initial={{
          title: "",
          tagline: "",
          description: "",
          problem: "",
          category: "เครื่องมือ",
          status: "live",
          gradient: "g1",
          liveUrl: "",
          repoUrl: "",
          videoUrl: "",
          tech: "",
        }}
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
