import GuestGate from "@/components/GuestGate";
import Link from "@/components/Link";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { currentLang, translateFields } from "@/lib/translate";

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
};

type CommentRow = {
  id: string;
  body: string;
  created_at: string;
  project_title: string;
  slug: string;
  username: string;
};

const STATUS: Record<string, string> = {
  approved: "เผยแพร่แล้ว",
  pending: "รอตรวจ",
  rejected: "ไม่ผ่านการตรวจ",
  flagged: "รอคุณแก้ไข",
};

const nf = new Intl.NumberFormat("th-TH");

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) return <GuestGate title="แดชบอร์ด" text="ดูยอดเข้าชมและคอมเมนต์ของแอปที่คุณลงไว้" next="/dashboard" />;

  const [ownProjects, latest] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.slug, p.title, p.views, coalesce(p.plays, 0) AS plays, p.moderation_status,
                (SELECT COUNT(*) FROM likes l WHERE l.project_id = p.id) AS likes,
                (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) AS comments
         FROM projects p
         WHERE p.author_id = ?
         ORDER BY coalesce(p.views, 0) DESC, p.published_at DESC`,
      )
      .all<ProjectStat>(user.id),
    db
      .prepare(
        `SELECT c.id, c.body, c.created_at, p.title AS project_title, p.slug, u.username
         FROM comments c
         JOIN projects p ON p.id = c.project_id
         JOIN users u ON u.id = c.user_id
         WHERE p.author_id = ?
         ORDER BY c.created_at DESC
         LIMIT 6`,
      )
      .all<CommentRow>(user.id),
  ]);
  const isPublic = user.visibility === "public";
  const lang = await currentLang();
  const [projects, recentComments] = await Promise.all([
    translateFields(ownProjects, lang === "en" ? ["title"] : [], { to: lang, send: (p) => isPublic && p.moderation_status === "approved" }),
    translateFields(latest, lang === "en" ? ["body", "project_title"] : ["body"], { to: lang, send: () => isPublic }),
  ]);

  const sum = (pick: (p: ProjectStat) => number | null) =>
    projects.reduce((n, p) => n + Number(pick(p) ?? 0), 0);
  const views = sum((p) => p.views);
  const maxViews = Math.max(1, ...projects.map((p) => p.views ?? 0));
  const pending = projects.filter((p) => p.moderation_status === "pending").length;
  const flagged = projects.filter((p) => p.moderation_status === "flagged").length;

  return (
    <main className="narrow desk">
      <header className="dk-head">
        <h1>แดชบอร์ด</h1>
        {projects.length > 0 && <Link className="btn primary" href="/new">ลงโปรเจค</Link>}
      </header>

      {projects.length === 0 ? (
        <section className="dk-start">
          <h2>ยังไม่มีผลงานให้นับ</h2>
          <p>ลงโปรเจคชิ้นแรก แล้วหน้านี้จะบอกว่ามีคนเข้ามาดู ถูกใจ และลองใช้กี่คน</p>
          <Link className="btn primary" href="/new">ลงโปรเจคแรก</Link>
          {user.followers > 0 && (
            <p className="dk-start-note">ตอนนี้มีคนติดตามคุณ {nf.format(user.followers)} คน</p>
          )}
        </section>
      ) : (
        <>
          <section className="dk-total" aria-label="ยอดรวมทุกโปรเจค">
            <p className="dk-hero">
              <b>{nf.format(views)}</b>
              <span>ครั้งที่มีคนเข้ามาดูผลงานคุณ</span>
            </p>
            <dl className="dk-figs">
              <div><dt>ถูกใจ</dt><dd>{nf.format(sum((p) => p.likes))}</dd></div>
              <div><dt>คอมเมนต์</dt><dd>{nf.format(sum((p) => p.comments))}</dd></div>
              <div><dt>เข้าใช้งาน</dt><dd>{nf.format(sum((p) => p.plays))}</dd></div>
              <div><dt>ผู้ติดตาม</dt><dd>{nf.format(user.followers)}</dd></div>
            </dl>
          </section>

          {(pending > 0 || flagged > 0) && (
            <p className="dk-notice">
              {flagged > 0 && <span>มี {nf.format(flagged)} โปรเจคที่ต้องแก้ไขก่อนเผยแพร่</span>}
              {pending > 0 && <span>{nf.format(pending)} โปรเจคกำลังรอทีมงานตรวจ ยังไม่แสดงต่อสาธารณะ</span>}
            </p>
          )}

          <section className="dk-sec">
            <h2>ผลงานของคุณ</h2>
            <ul className="dk-projects">
              {projects.map((p) => {
                const status = p.moderation_status ?? "approved";
                return (
                  <li key={p.id}>
                    <Link href={status === "flagged" ? `/p/${p.slug}/edit` : `/p/${p.slug}`}>
                      <span className="dk-p-main">
                        <b>{p.title}</b>
                        <span className="dk-p-sub">
                          {status !== "approved" && (
                            <em className={`dk-state is-${status}`}>{STATUS[status] ?? status}</em>
                          )}
                          <span>ถูกใจ {nf.format(Number(p.likes))}</span>
                          <span>คอมเมนต์ {nf.format(Number(p.comments))}</span>
                          <span>เข้าใช้งาน {nf.format(p.plays ?? 0)}</span>
                        </span>
                      </span>
                      <span className="dk-p-views">
                        <b>{nf.format(p.views ?? 0)}</b> เข้าชม
                      </span>
                      <span className="dk-meter" aria-hidden="true">
                        <i style={{ width: `${((p.views ?? 0) / maxViews) * 100}%` }} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="dk-sec">
            <h2>คอมเมนต์ล่าสุด</h2>
            {recentComments.length === 0 ? (
              <p className="dk-none">ยังไม่มีใครคอมเมนต์ ลองแชร์ลิงก์ผลงานให้เพื่อนดู</p>
            ) : (
              <ul className="dk-comments">
                {recentComments.map((c) => (
                  <li key={c.id}>
                    <p>{c.body}</p>
                    <span>
                      <Link href={`/u/${c.username}`}>@{c.username}</Link> ใน{" "}
                      <Link href={`/p/${c.slug}`}>{c.project_title}</Link> · {timeAgo(c.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
