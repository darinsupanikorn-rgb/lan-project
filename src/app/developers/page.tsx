import { PageBanner } from "@/components/Brand";
import Link from "@/components/Link";
import Avatar from "@/components/Avatar";
import { listUsers } from "@/lib/queries";
import { SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata = {
  title: `นักพัฒนา — ${SITE_NAME}`,
  description: "ค้นหาและติดตามนักพัฒนาบน Lan Project ดูผลงานและโปรเจคที่เปิดให้ลองใช้จริง",
  alternates: { canonical: "/developers" },
  openGraph: {
    title: `นักพัฒนา — ${SITE_NAME}`,
    description: "ค้นหาและติดตามนักพัฒนาบน Lan Project",
    url: "/developers",
  },
};

const ROLE_LABEL = {
  viewer: "ผู้เข้าชม",
  developer: "นักพัฒนา",
  both: "นักพัฒนา · ผู้เข้าชม",
} as const;

export default async function DevelopersPage() {
  const users = await listUsers(100);

  return (
    <>
      <PageBanner kicker="คนทำของบนลาน" title="นักพัฒนา" sub={`ทุกคนบนลาน (${users.length} คน) — กดเพื่อดูโปรไฟล์`} />
    <main className="narrow narrow-wide">
      <div className="dev-grid">
        {users.map((u) => (
          <Link className="dev-card" href={`/u/${u.username}`} key={u.id}>
            <Avatar user={u} className="av dev-av" />
            <span className="dev-main">
              <b>{u.name}</b>
              <em>
                @{u.username} · {u.projects} ผลงาน · {u.followers} ผู้ติดตาม
              </em>
            </span>
            <span className={`role-badge role-${u.role}`}>{ROLE_LABEL[u.role]}</span>
          </Link>
        ))}
      </div>
    </main>
    </>
  );
}
