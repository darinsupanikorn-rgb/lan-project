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

  const stats: { label: string; value: number }[] = [
    { label: "โปรเจค", value: projects.length },
    { label: "เข้าชมรวม", value: total.views },
    { label: "ถูกใจรวม", value: total.likes },
    { label: "คอมเมนต์", value: total.comments },
    { label: "เล่น/ใช้งาน", value: total.plays },
    { label: "ผู้ติดตาม", value: user.followers },
  ];

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">แดชบอร์ด</h1>
      <p className="page-sub">สถิติโปรเจคของคุณ {user.name} (@{user.username})</p>

      <div className="dash-stats">
        {stats.map((s) => (
          <div className="dash-stat" key={s.label}>
            <b>{nf.format(s.value)}</b>
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>โปรเจคของฉัน ({projects.length})</h2>
          <p>จำนวนเข้าชม ถูกใจ คอมเมนต์ และการเล่นต่อโปรเจค</p>
        </div>
        {projects.length === 0 ? (
          <p className="page-sub">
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

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>คอมเมนต์ล่าสุด</h2>
          <p>ความคิดเห็นใหม่บนโปรเจคของคุณ</p>
        </div>
        {recentComments.length === 0 ? (
          <p className="page-sub">ยังไม่มีคอมเมนต์</p>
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
