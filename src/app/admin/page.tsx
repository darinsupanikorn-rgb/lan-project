import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { isAdminSessionUser } from "@/lib/admin";
import { adminSetFeedbackAction } from "@/app/actions";
import Avatar from "@/components/Avatar";
import PendingSubmit from "@/components/PendingSubmit";
import AutoText from "@/components/AutoText";
import { countAdminTodo, getAudience, getFeedback, getNewestUsers, getSignups, getTotals } from "@/lib/admin-stats";
import { timeAgo } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { currentLang, translateTexts } from "@/lib/translate";

export const dynamic = "force-dynamic";

export const metadata: { title: string } = { title: "ภาพรวมระบบ — Lan Project" };

const nf = new Intl.NumberFormat("th-TH");

const FEEDBACK_KINDS: Record<string, string> = {
  bug: "ปัญหาการใช้งาน",
  idea: "ข้อเสนอแนะ",
  other: "อื่น ๆ",
};
const dateFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** ผู้สมัครรายวัน 30 วัน: สีเข้ม = 7 วันล่าสุด · แตะ/ชี้แต่ละแท่งเพื่อดูวันและจำนวน */
function SignupChart({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(1, ...values);
  const peak = values.indexOf(max);
  return (
    <figure className="dk-chart">
      <ol className="dk-cols">
        {values.map((v, i) => (
          <li
            key={i}
            tabIndex={0}
            className={i >= values.length - 7 ? "recent" : undefined}
            aria-label={`${labels[i]} สมัคร ${nf.format(v)} คน`}
          >
            <i style={{ height: `${(v / max) * 100}%` }}>
              {i === peak && v > 0 && <b aria-hidden="true">{nf.format(v)}</b>}
            </i>
            <span className="dk-tip" aria-hidden="true">{labels[i]} · {nf.format(v)} คน</span>
          </li>
        ))}
      </ol>
      <div className="dk-axis" aria-hidden="true">
        <span>{labels[0]}</span>
        <span>{labels[Math.floor(labels.length / 2)]}</span>
        <span>วันนี้</span>
      </div>
    </figure>
  );
}

function Bars({ rows }: { rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="dk-bars">
      {rows.map((r) => (
        <li key={r.label}>
          <span>{r.label}</span>
          <span className="dk-meter" aria-hidden="true">
            <i style={{ width: `${(r.count / max) * 100}%` }} />
          </span>
          <b>{nf.format(r.count)}</b>
        </li>
      ))}
    </ul>
  );
}

const SECTIONS = [
  { key: "feedback", label: "ความคิดเห็น" },
  { key: "growth", label: "ผู้สมัครใหม่" },
  { key: "totals", label: "ตัวเลขรวม" },
  { key: "people", label: "สมัครล่าสุด" },
  { key: "audience", label: "ผู้ใช้เป็นใคร" },
] as const;
type SectionKey = (typeof SECTIONS)[number]["key"];

async function Feedback({ myUsername }: { myUsername: string }) {
  const items = await getFeedback();
  if (!items.length) return <p className="dk-none">ยังไม่มีความคิดเห็น</p>;
  const t = await translateTexts(items.map((f) => ({ text: f.body })), await currentLang());
  return (
    <ul className="fb-list">
      {items.map((f) => {
        const email = /^[^\s@,;?&]+@[^\s@,;?&]+\.[^\s@,;?&]+$/.test(f.contact) ? f.contact : "";
        return (
          <li key={f.id} className={f.done ? "done" : undefined}>
            {f.user ? (
              <Link className="fb-who" href={`/u/${f.user.username}`}>
                <Avatar user={f.user} />
                <span><b>{f.user.name}</b><small>@{f.user.username}</small></span>
              </Link>
            ) : (
              <span className="fb-who">
                <span className="av fb-guest" aria-hidden="true">?</span>
                <span><b>ผู้เยี่ยมชม</b><small>{f.contact || "ไม่ได้ทิ้งช่องทางติดต่อ"}</small></span>
              </span>
            )}
            <AutoText text={f.body} translated={t(f.body)} />
            <small className="fb-meta">
              {FEEDBACK_KINDS[f.kind] ?? "อื่น ๆ"} · {timeAgo(f.createdAt)}
              {f.user && f.contact && ` · ${f.contact}`}
              {f.pagePath && ` · ${f.pagePath}`}
            </small>
            <div className="fb-actions">
              {f.user && f.user.username !== myUsername && (
                <Link className="btn primary" href={`/chat/${f.user.username}`}>แชท</Link>
              )}
              {!f.user && email && <a className="btn primary" href={`mailto:${email}`}>ตอบทางอีเมล</a>}
              <form action={adminSetFeedbackAction}>
                <input type="hidden" name="id" value={f.id} />
                <input type="hidden" name="status" value={f.done ? "open" : "done"} />
                <PendingSubmit className="btn soft" pendingLabel="กำลังบันทึก…">
                  {f.done ? "ยังไม่อ่าน" : "อ่านแล้ว"}
                </PendingSubmit>
              </form>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

async function Growth() {
  const s = await getSignups();
  const g = s.growthPct;
  return (
    <div className="dk-growth">
      <div className="dk-growth-text">
        <p className="dk-hero"><b>{nf.format(s.users)}</b><span>ผู้ใช้ทั้งหมด</span></p>
        <p className="dk-delta">
          7 วันล่าสุดสมัครใหม่ {nf.format(s.last7)} คน
          {g !== null &&
            (g === 0
              ? " เท่ากับ 7 วันก่อนหน้า"
              : ` ${g > 0 ? "เพิ่มขึ้น" : "ลดลง"} ${nf.format(Math.abs(g))}% จาก 7 วันก่อนหน้า`)}
        </p>
      </div>
      <SignupChart values={s.daily} labels={s.dayLabels} />
    </div>
  );
}

async function Totals() {
  const rows = await getTotals();
  return (
    <dl className="dk-figs dk-figs-wide">
      {rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{nf.format(r.count)}</dd></div>)}
    </dl>
  );
}

async function People() {
  const users = await getNewestUsers();
  return (
    <ul className="dk-people">
      {users.map((u) => (
        <li key={u.username}>
          <Link className="fb-who" href={`/u/${u.username}`}>
            <Avatar user={u} />
            <span><b>{u.name}</b><small>@{u.username}</small></span>
          </Link>
          <span>{dateFmt.format(new Date(u.createdAt))}</span>
        </li>
      ))}
    </ul>
  );
}

async function Audience() {
  const a = await getAudience();
  return (
    <div className="dk-cols2">
      <section className="dk-sec">
        <h2>ช่วงอายุ</h2>
        <Bars rows={a.ages} />
        {a.averageAge !== null && <p className="dk-none">เฉลี่ย {a.averageAge} ปี นับเฉพาะคนที่ระบุอายุ</p>}
      </section>
      <section className="dk-sec"><h2>กลุ่มผู้ใช้</h2><Bars rows={a.groups} /></section>
      {a.interests.length > 0 && (
        <section className="dk-sec"><h2>สิ่งที่คนสนใจ</h2><Bars rows={a.interests} /></section>
      )}
    </div>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) notFound();

  const { s } = await searchParams;
  const open: SectionKey | undefined = SECTIONS.find((x) => x.key === s)?.key;
  const todo = await countAdminTodo();
  const queue = todo.pending + todo.openReports;

  return (
    <main className="narrow narrow-wide desk">
      <header className="dk-head">
        <h1>ภาพรวมระบบ</h1>
        <Link className="btn soft" href="/admin/users">ผู้ใช้ทั้งหมด</Link>
      </header>

      <Link className={`dk-todo ${queue > 0 ? "has-work" : ""}`} href="/admin/moderation">
        <span>
          {queue > 0 ? (
            <>
              <b>มี {nf.format(queue)} เรื่องรอคุณตัดสิน</b>
              <small>
                โปรเจครอตรวจ {nf.format(todo.pending)} · รายงาน {nf.format(todo.openReports)}
              </small>
            </>
          ) : (
            <>
              <b>ไม่มีงานค้าง</b>
              <small>โปรเจคและรายงานถูกตรวจครบแล้ว</small>
            </>
          )}
        </span>
        <span className="dk-todo-go">{queue > 0 ? "ไปตรวจ" : "เปิดคิว"}</span>
      </Link>

      {/* กดหัวข้อไหนเปิดเฉพาะหัวข้อนั้น กดซ้ำเพื่อปิด — ส่วนที่ไม่ได้เปิดไม่ถูกดึงข้อมูล */}
      <div className="dk-menu">
        {SECTIONS.map((x) => (
          <div key={x.key} className={open === x.key ? "open" : undefined}>
            <Link href={open === x.key ? "/admin" : `/admin?s=${x.key}`} scroll={false} aria-expanded={open === x.key}>
              <span>{x.label}</span>
              {x.key === "feedback" && todo.openFeedback > 0 && <b>{nf.format(todo.openFeedback)} ใหม่</b>}
              <i aria-hidden="true" />
            </Link>
            {open === x.key && (
              <section className="dk-panel" aria-label={x.label}>
                {x.key === "feedback" && <Feedback myUsername={me.username} />}
                {x.key === "growth" && <Growth />}
                {x.key === "totals" && <Totals />}
                {x.key === "people" && <People />}
                {x.key === "audience" && <Audience />}
              </section>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
