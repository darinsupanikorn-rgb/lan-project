import Link from "@/components/Link";
import { notFound } from "next/navigation";
import {
  adminResolveProjectReportAction,
  adminResolveUserReportAction,
  adminSetModerationAction,
} from "@/app/actions";
import PendingSubmit from "@/components/PendingSubmit";
import { isAdminSessionUser } from "@/lib/admin";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { hasIllegalGuaranteeClaim, sanitizeExternalHref } from "@/lib/links";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "คิวตรวจสอบ — Lan Project" };

type Row = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string | null;
  problem: string | null;
  category: string | null;
  gradient: string | null;
  cover_url: string | null;
  live_url: string | null;
  moderation_status: string | null;
  author_name: string;
  author_username: string;
  created_at: string;
};

type ReportRow = {
  target_id: string;
  target_type: "user" | "project";
  slug: string;
  name: string;
  conduct: number | null;
  reports: number;
  reasons: string;
  details: string | null;
  last_at: string;
};

type BannedRow = { id: string; username: string; name: string; conduct: number | null };

type FormAction = (formData: FormData) => Promise<void>;

/** ปุ่มตัดสิน 1 ปุ่ม = 1 ฟอร์ม (ใช้ได้แม้ JS ยังไม่โหลด) */
function Decide({
  action,
  fields,
  label,
  tone = "soft",
}: {
  action: FormAction;
  fields: Record<string, string>;
  label: string;
  tone?: "primary" | "danger" | "soft";
}) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <PendingSubmit className={`btn ${tone}`} pendingLabel="กำลังบันทึก…">{label}</PendingSubmit>
    </form>
  );
}

function ProjectItem({ p, children }: { p: Row; children: React.ReactNode }) {
  const live = sanitizeExternalHref(p.live_url);
  return (
    <li className="mq-item">
      {/* หน้า /p ของโปรเจคที่ยังไม่อนุมัติเปิดได้เฉพาะเจ้าของ รูปจึงเปิดภาพเต็มแทน */}
      <a className={`mq-cover ${p.gradient ?? "g1"}`} href={p.cover_url || undefined} target="_blank" rel="noopener noreferrer" aria-label={p.cover_url ? `ดูรูป ${p.title}` : undefined}>
        {p.cover_url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={p.cover_url} alt="" loading="lazy" />
        ) : (
          <span>ไม่ได้ใส่รูป</span>
        )}
      </a>
      <div className="mq-body">
        <h2>{(p.moderation_status ?? "approved") === "approved" ? <Link href={`/p/${p.slug}`}>{p.title}</Link> : p.title}</h2>
        <p className="mq-meta">
          <Link href={`/u/${p.author_username}`}>@{p.author_username}</Link>
          {p.category && ` · ${p.category}`} · {timeAgo(p.created_at)}
          {p.moderation_status === "flagged" && " · รอเจ้าของแก้"}
          {p.moderation_status === "rejected" && " · ถูกปฏิเสธ"}
        </p>
        <p className="mq-lead">{p.tagline}</p>
        {(p.problem?.trim() || p.description?.trim()) && (
          <details className="mq-more">
            <summary>อ่านรายละเอียด</summary>
            {p.problem?.trim() && <p><b>ปัญหา</b> {p.problem}</p>}
            {p.description?.trim() && <p>{p.description}</p>}
          </details>
        )}
        {live && (
          <a className="mq-link" href={live} target="_blank" rel="noopener noreferrer nofollow">{live}</a>
        )}
      </div>
      <div className="mq-actions">{children}</div>
    </li>
  );
}

const TABS = ["pending", "reports", "claims", "hidden", "banned"] as const;
type Tab = (typeof TABS)[number];

const TAB_TEXT: Record<Tab, { label: string; hint: string; empty: string }> = {
  pending: {
    label: "รอตรวจ",
    hint: "โปรเจคส่งใหม่ จะแสดงต่อสาธารณะเมื่อกดอนุมัติ",
    empty: "ตรวจครบแล้ว ไม่มีโปรเจครออยู่",
  },
  reports: {
    label: "รายงาน",
    hint: "ผู้ใช้: ยืนยันแล้วหัก 10 คะแนน ต่ำกว่า 50 จะถูกระงับ (แอดมินไม่ถูกหัก)",
    empty: "ไม่มีรายงานค้างอยู่",
  },
  claims: {
    label: "ข้อความเสี่ยง",
    hint: "เผยแพร่อยู่ แต่มีข้อความรับประกันทางกฎหมาย เช่น “ถูกกฎหมาย 100%”",
    empty: "ไม่พบโปรเจคที่มีข้อความเสี่ยง",
  },
  hidden: {
    label: "ซ่อนอยู่",
    hint: "ถูกปฏิเสธหรือรอเจ้าของแก้ อนุมัติกลับได้",
    empty: "ไม่มีโปรเจคที่ถูกซ่อน",
  },
  banned: {
    label: "ถูกระงับ",
    hint: "ปลดระงับแล้วคะแนนความประพฤติจะกลับเป็นอย่างน้อย 50",
    empty: "ไม่มีบัญชีที่ถูกระงับ",
  },
};

export default async function ModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) notFound();
  const { tab } = await searchParams;

  const [rows, reports, banned] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.slug, p.title, p.tagline, p.description, p.problem, p.category, p.gradient, p.cover_url,
                (SELECT l.href FROM project_links l WHERE l.project_id = p.id AND l.kind = 'live' LIMIT 1) AS live_url,
                p.moderation_status, p.published_at AS created_at,
                u.name AS author_name, u.username AS author_username
         FROM projects p JOIN users u ON u.id = p.author_id
         ORDER BY p.published_at DESC`,
      )
      .all<Row>(),
    db
      .prepare(
        `SELECT r.target_type, r.target_id,
                coalesce(u.username, p.slug) AS slug, coalesce(u.name, p.title) AS name, u.conduct,
                COUNT(*) AS reports,
                string_agg(DISTINCT r.reason, ', ') AS reasons,
                string_agg(DISTINCT nullif(r.detail, ''), ' / ') AS details,
                MAX(r.created_at) AS last_at
         FROM reports r
         LEFT JOIN users u ON r.target_type = 'user' AND u.id = r.target_id
         LEFT JOIN projects p ON r.target_type = 'project' AND p.id = r.target_id
         WHERE r.status = 'open' AND (u.id IS NOT NULL OR p.id IS NOT NULL)
         GROUP BY r.target_type, r.target_id, u.username, u.name, u.conduct, p.slug, p.title
         ORDER BY COUNT(*) DESC, MAX(r.created_at) DESC`,
      )
      .all<ReportRow>(),
    db
      .prepare("SELECT id, username, name, conduct FROM users WHERE coalesce(banned, 0) = 1 ORDER BY username")
      .all<BannedRow>(),
  ]);

  // รอนานสุดขึ้นก่อน — ตรวจจากบนลงล่างได้เลย
  const pending = rows.filter((p) => p.moderation_status === "pending").reverse();
  const hidden = rows.filter((p) => p.moderation_status === "rejected" || p.moderation_status === "flagged");
  const claims = rows.filter(
    (p) =>
      (p.moderation_status ?? "approved") === "approved" &&
      hasIllegalGuaranteeClaim(p.title, p.tagline, p.description ?? "", p.problem ?? ""),
  );

  const counts: Record<Tab, number> = {
    pending: pending.length,
    reports: reports.length,
    claims: claims.length,
    hidden: hidden.length,
    banned: banned.length,
  };
  // ไม่ได้เลือกแท็บ → เปิดแท็บแรกที่มีงานให้ทำ
  const active: Tab =
    TABS.find((t) => t === tab) ??
    (["pending", "reports", "claims"] as const).find((t) => counts[t] > 0) ??
    "pending";

  return (
    <main className="narrow desk mq">
      <header className="dk-head">
        <h1>คิวตรวจสอบ</h1>
        <Link className="btn soft" href="/admin">ภาพรวมระบบ</Link>
      </header>

      <nav className="mq-tabs" aria-label="ประเภทงานตรวจสอบ">
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/admin/moderation?tab=${t}`}
            className={t === active ? "on" : undefined}
            aria-current={t === active ? "page" : undefined}
          >
            {TAB_TEXT[t].label}
            {counts[t] > 0 && <b className={t === "hidden" || t === "banned" ? "quiet" : undefined}>{counts[t]}</b>}
          </Link>
        ))}
      </nav>

      <p className="mq-hint">{TAB_TEXT[active].hint}</p>

      {counts[active] === 0 && <p className="mq-empty">{TAB_TEXT[active].empty}</p>}

      <ul className="mq-list">
        {active === "pending" &&
          pending.map((p) => (
            <ProjectItem key={p.id} p={p}>
              <Decide action={adminSetModerationAction} fields={{ projectId: p.id, status: "rejected" }} label="ปฏิเสธ" tone="danger" />
              <Decide action={adminSetModerationAction} fields={{ projectId: p.id, status: "approved" }} label="อนุมัติ" tone="primary" />
            </ProjectItem>
          ))}

        {active === "claims" &&
          claims.map((p) => (
            <ProjectItem key={p.id} p={p}>
              <Decide action={adminSetModerationAction} fields={{ projectId: p.id, status: "flagged" }} label="ส่งกลับให้เจ้าของแก้" tone="danger" />
            </ProjectItem>
          ))}

        {active === "hidden" &&
          hidden.map((p) => (
            <ProjectItem key={p.id} p={p}>
              <Decide action={adminSetModerationAction} fields={{ projectId: p.id, status: "approved" }} label="อนุมัติ" tone="primary" />
            </ProjectItem>
          ))}

        {active === "reports" &&
          reports.map((r) => {
            const isUser = r.target_type === "user";
            return (
              <li className="mq-item no-cover" key={`${r.target_type}:${r.target_id}`}>
                <div className="mq-body">
                  <h2><Link href={isUser ? `/u/${r.slug}` : `/p/${r.slug}`}>{r.name}</Link></h2>
                  <p className="mq-meta">
                    {isUser ? `ผู้ใช้ @${r.slug} · คะแนน ${r.conduct ?? 100}/100` : "โปรเจค"} · ถูกรายงาน{" "}
                    {Number(r.reports)} ครั้ง · {timeAgo(r.last_at)}
                  </p>
                  <p className="mq-lead">{r.reasons}</p>
                  {r.details && <p className="mq-detail">{r.details}</p>}
                </div>
                <div className="mq-actions">
                  {isUser ? (
                    <>
                      <Decide action={adminResolveUserReportAction} fields={{ targetId: r.target_id, decision: "dismiss" }} label="ยกเลิกรายงาน" />
                      <Decide action={adminResolveUserReportAction} fields={{ targetId: r.target_id, decision: "confirm" }} label="ยืนยัน หัก 10" tone="danger" />
                    </>
                  ) : (
                    <>
                      <Decide action={adminResolveProjectReportAction} fields={{ projectId: r.target_id, decision: "dismiss" }} label="ยกเลิกรายงาน" />
                      <Decide action={adminResolveProjectReportAction} fields={{ projectId: r.target_id, decision: "flag" }} label="ซ่อนและให้แก้" tone="danger" />
                    </>
                  )}
                </div>
              </li>
            );
          })}

        {active === "banned" &&
          banned.map((u) => (
            <li className="mq-item no-cover" key={u.id}>
              <div className="mq-body">
                <h2>{u.name}</h2>
                <p className="mq-meta">@{u.username} · คะแนน {u.conduct ?? 0}/100</p>
              </div>
              <div className="mq-actions">
                <Decide action={adminResolveUserReportAction} fields={{ targetId: u.id, decision: "unban" }} label="ปลดระงับ" tone="primary" />
              </div>
            </li>
          ))}
      </ul>
    </main>
  );
}
