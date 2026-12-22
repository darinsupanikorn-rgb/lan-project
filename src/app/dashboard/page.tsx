import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "แดชบอร์ด — Lan Project" };

type ProjectStat = {
  id: string;
  slug: string;
  title: string;
  views: number | null;
  plays: number | null;
  likes: number;
  comments: number;
  moderation_status: string | null;
  published_at: string;
};

type CommentRow = {
  id: string;
  body: string;
  created_at: string;
  project_title: string;
  slug: string;
  username: string;
  name: string;
};

const STATUS: Record<string, string> = {
  approved: "เผยแพร่",
  pending: "รอตรวจ",
  rejected: "ถูกปฏิเสธ",
  flagged: "รอแก้ไข",
};

const nf = new Intl.NumberFormat("th-TH");

function KpiIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard");

  const [projects, recentComments] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.slug, p.title, p.views, coalesce(p.plays, 0) AS plays,
                p.moderation_status, p.published_at,
                (SELECT COUNT(*) FROM likes l WHERE l.project_id = p.id) AS likes,
                (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) AS comments
         FROM projects p
         WHERE p.author_id = ?
         ORDER BY p.published_at DESC`,
      )
      .all<ProjectStat>(user.id),
    db
      .prepare(
        `SELECT c.id, c.body, c.created_at, p.title AS project_title, p.slug, u.username, u.name
         FROM comments c
         JOIN projects p ON p.id = c.project_id
         JOIN users u ON u.id = c.user_id
         WHERE p.author_id = ?
         ORDER BY c.created_at DESC
         LIMIT 6`,
      )
      .all<CommentRow>(user.id),
  ]);

  const total = projects.reduce(
    (acc, p) => ({
      views: acc.views + (p.views ?? 0),
      plays: acc.plays + (p.plays ?? 0),
      likes: acc.likes + Number(p.likes ?? 0),
      comments: acc.comments + Number(p.comments ?? 0),
    }),
    { views: 0, plays: 0, likes: 0, comments: 0 },
  );

  const statusCounts = Object.keys(STATUS).map((key) => ({
    key,
    label: STATUS[key],
    count: projects.filter((p) => (p.moderation_status ?? "approved") === key).length,
  }));
  const pendingCount = projects.filter((p) => (p.moderation_status ?? "approved") === "pending").length;

  const topViewed = [...projects]
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 5);
  const maxViewed = Math.max(1, ...topViewed.map((p) => p.views ?? 0));

  const kpis: { icon: React.ReactNode; tone: string; value: string; label: string; sub?: string }[] = [
    {
      icon: <KpiIcon><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M4 10h16" /></KpiIcon>,
      tone: "purple",
      value: nf.format(projects.length),
      label: "โปรเจคทั้งหมด",
    },
    {
      icon: <KpiIcon><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></KpiIcon>,
      tone: "blue",
      value: nf.format(total.views),
      label: "เข้าชมรวม",
    },
    {
      icon: <KpiIcon><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z" /></KpiIcon>,
      tone: "pink",
      value: nf.format(total.likes),
      label: "ถูกใจรวม",
    },
    {
      icon: <KpiIcon><path d="M4 6h16v10H9l-5 4z" /></KpiIcon>,
      tone: "violet",
      value: nf.format(total.comments),
      label: "คอมเมนต์",
    },
    {
      icon: <KpiIcon><path d="m8 4 12 8-12 8Z" /></KpiIcon>,
      tone: "cyan",
      value: nf.format(total.plays),
      label: "เล่น/ใช้งาน",
    },
    {
      icon: <KpiIcon><circle cx="9" cy="8" r="3" /><path d="M2.5 20c1-3 3.4-4.8 6.5-4.8s5.5 1.8 6.5 4.8" /><path d="M16 8h5M18.5 5.5v5" /></KpiIcon>,
      tone: "amber",
      value: nf.format(user.followers),
      label: "ผู้ติดตาม",
    },
    {
      icon: <KpiIcon><circle cx="15" cy="8" r="3" /><path d="M8 20c1-3 3.4-4.8 6.5-4.8 3.1 0 5.5 1.8 6.5 4.8" /><path d="M3 8h5M5.5 5.5v5" /></KpiIcon>,
      tone: "green",
      value: nf.format(user.following),
      label: "กำลังติดตาม",
    },
    {
      icon: <KpiIcon><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></KpiIcon>,
      tone: pendingCount > 0 ? "yellow" : "red",
      value: nf.format(pendingCount),
      label: "รอตรวจสอบ",
    },
  ];

  return (
    <main className="narrow narrow-wide adm-page">
      <div className="adm-head">
        <div>
          <h1 className="page-title">แดชบอร์ด</h1>
          <p className="page-sub">สถิติโปรเจคของคุณ {user.name} (@{user.username})</p>
        </div>
        <div className="adm-head-actions">
          <Link className="btn ghost" href={`/u/${user.username}`}>โปรไฟล์ของฉัน ›</Link>
          <Link className="btn primary" href="/new">＋ ลงโปรเจค</Link>
        </div>
      </div>

      <div className="adm-sec-head">
        <h2>📊 ตัวชี้วัดของคุณ</h2>
        <span className="adm-status"><i aria-hidden="true" /> ข้อมูลล่าสุด</span>
      </div>

      <div className="adm-kpis">
        {kpis.map((k) => (
          <div className="adm-kpi" key={k.label}>
            <span className={`adm-kpi-ico tone-${k.tone}`}>{k.icon}</span>
            <span className="adm-kpi-text">
              <b>{k.value}</b>
              <span>{k.label}</span>
            </span>
          </div>
        ))}
      </div>

      <div className="adm-charts">
        <section className="adm-card">
          <div className="adm-card-head">
            <h3>โปรเจคที่ถูกดูมากที่สุด</h3>
            <span>5 อันดับ</span>
          </div>
          {topViewed.length === 0 ? (
            <p className="page-sub adm-note">ยังไม่มีข้อมูลการเข้าชม</p>
          ) : (
            <ul className="dash-list">
              {topViewed.map((p) => (
                <li className="dash-row" key={p.id}>
                  <div className="dash-row-main admin-bar-row">
                    <b className="admin-bar-label">{p.title}</b>
                    <span className="admin-bar">
                      <span style={{ width: `${Math.round(((p.views ?? 0) / maxViewed) * 100)}%` }} />
                    </span>
                  </div>
                  <div className="dash-row-stats">
                    <span>{nf.format(p.views ?? 0)} ครั้ง</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="adm-card">
          <div className="adm-card-head"><h3>สถานะโปรเจค</h3></div>
          <ul className="dash-list">
            {statusCounts.map((st) => (
              <li className="dash-row" key={st.key}>
                <div className="dash-row-main">
                  <span className={`badge ${st.key === "approved" ? "" : "modpending"}`}>{st.label}</span>
                </div>
                <div className="dash-row-stats">
                  <span>{nf.format(st.count)} โปรเจค</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="page-sub adm-note">
            เล่น/ใช้งานรวม {nf.format(total.plays)} ครั้ง · จาก {projects.length} โปรเจค
          </p>
        </section>
      </div>

      <section className="adm-card">
        <div className="adm-card-head">
          <h3>โปรเจคของฉัน ({projects.length})</h3>
          <Link className="more" href="/new">＋ เพิ่มผลงาน ›</Link>
        </div>
        {projects.length === 0 ? (
          <p className="page-sub adm-note">
            ยังไม่มีโปรเจค — <Link href="/new">ลงโปรเจคแรก</Link>
          </p>
        ) : (
          <ul className="dash-list">
            {projects.map((p) => {
              const status = p.moderation_status ?? "approved";
              return (
                <li className="dash-row" key={p.id}>
                  <div className="dash-row-main">
                    <Link href={`/p/${p.slug}`}>
                      <b>{p.title}</b>
                    </Link>
                    <span className={`badge ${status === "approved" ? "" : "modpending"}`}>
                      {STATUS[status] ?? status}
                    </span>
                  </div>
                  <div className="dash-row-stats">
                    <span title="เข้าชม">ดู {nf.format(p.views ?? 0)}</span>
                    <span title="ถูกใจ">ถูกใจ {nf.format(Number(p.likes ?? 0))}</span>
                    <span title="คอมเมนต์">คอมเมนต์ {nf.format(Number(p.comments ?? 0))}</span>
                    <span title="เล่น/ใช้งาน">เล่น {nf.format(p.plays ?? 0)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="adm-card">
        <div className="adm-card-head"><h3>คอมเมนต์ล่าสุด</h3></div>
        {recentComments.length === 0 ? (
          <p className="page-sub adm-note">ยังไม่มีคอมเมนต์</p>
        ) : (
          <ul className="mod-list">
            {recentComments.map((c) => (
              <li className="mod-row" key={c.id}>
                <div>
                  <Link href={`/u/${c.username}`}>
                    <b>@{c.username}</b>
                  </Link>{" "}
                  <span className="page-sub" style={{ display: "inline", margin: 0 }}>
                    บน <Link href={`/p/${c.slug}`}>{c.project_title}</Link>
                  </span>
                  <p style={{ margin: "4px 0 0" }}>{c.body}</p>
                </div>
                <span className="page-sub" style={{ margin: 0 }}>
                  {c.created_at ? new Date(c.created_at).toLocaleDateString("th-TH") : "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
