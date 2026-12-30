import GuestGate from "@/components/GuestGate";
import ProjectCard from "@/components/ProjectCard";
import { savedProjects } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { localizeProjects } from "@/lib/translate";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  const me = await getCurrentUser();
  if (!me) return <GuestGate title="บันทึกไว้" text="เข้าสู่ระบบแล้วกดหัวใจที่แอปไหน แอปนั้นจะมาอยู่ที่นี่" next="/saved" />;

  const projects = await localizeProjects(await savedProjects(me.id));

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">บันทึกไว้</h1>
      <p className="page-sub">โปรเจคที่คุณกดถูกใจ — {projects.length} รายการ</p>

      {projects.length === 0 ? (
        <p className="empty">
          ยังไม่มีรายการ — กด <span style={{ color: "var(--red)" }}>♡</span> ที่หน้าโปรเจคเพื่อเก็บไว้
        </p>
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
