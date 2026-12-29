import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdminSessionUser } from "@/lib/admin";
import { getAdminStats } from "@/lib/admin-stats";
import { getCurrentUser } from "@/lib/session";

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

export default async function AdminPage() {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) notFound();

  const s = await getAdminStats();
  const updated = dateFmt.format(new Date());

  const todo = s.content.pending + s.content.openReports;
  const growth = s.signups.growthPct;

  return (
    <main className="narrow narrow-wide desk">
      <header className="dk-head">
        <div>
          <h1>ภาพรวมระบบ</h1>
          <p>ข้อมูล ณ {updated} น.</p>
        </div>
        <Link className="btn soft" href="/admin/users">ผู้ใช้ทั้งหมด</Link>
      </header>

      <Link className={`dk-todo ${todo > 0 ? "has-work" : ""}`} href="/admin/moderation">
        <span>
          {todo > 0 ? (
            <>
              <b>มี {nf.format(todo)} เรื่องรอคุณตัดสิน</b>
              <small>
                โปรเจครอตรวจ {nf.format(s.content.pending)} · รายงาน {nf.format(s.content.openReports)}
              </small>
            </>
          ) : (
            <>
              <b>ไม่มีงานค้าง</b>
              <small>โปรเจคและรายงานถูกตรวจครบแล้ว</small>
            </>
          )}
        </span>
        <span className="dk-todo-go">{todo > 0 ? "ไปตรวจ" : "เปิดคิว"}</span>
      </Link>

      <section className="dk-growth">
        <div className="dk-growth-text">
          <p className="dk-hero">
            <b>{nf.format(s.totals.users)}</b>
            <span>ผู้ใช้ทั้งหมด</span>
          </p>
          <p className="dk-delta">
            7 วันล่าสุดสมัครใหม่ {nf.format(s.signups.daily.slice(-7).reduce((a, b) => a + b, 0))} คน
            {growth !== null &&
              (growth === 0
                ? " เท่ากับ 7 วันก่อนหน้า"
                : ` ${growth > 0 ? "เพิ่มขึ้น" : "ลดลง"} ${nf.format(Math.abs(growth))}% จาก 7 วันก่อนหน้า`)}
          </p>
        </div>
        <SignupChart values={s.signups.daily} labels={s.signups.dayLabels} />
      </section>

      <dl className="dk-figs dk-figs-wide">
        <div><dt>โปรเจค</dt><dd>{nf.format(s.content.projects)}</dd></div>
        <div><dt>คอมเมนต์</dt><dd>{nf.format(s.content.comments)}</dd></div>
        <div><dt>ถูกใจ</dt><dd>{nf.format(s.content.likes)}</dd></div>
        <div><dt>เล่นมินิเกม</dt><dd>{nf.format(s.content.gamePlayers)}</dd></div>
        <div><dt>ล็อกอินอยู่</dt><dd>{nf.format(s.content.activeUsers)}</dd></div>
        <div><dt>ใช้ Google</dt><dd>{nf.format(s.totals.google)}</dd></div>
        <div><dt>มีอีเมล</dt><dd>{nf.format(s.totals.withEmail)}</dd></div>
        <div><dt>ถูกระงับ</dt><dd>{nf.format(s.totals.banned)}</dd></div>
      </dl>

      <div className="dk-cols2">
        <section className="dk-sec">
          <h2>ความคิดเห็นล่าสุด</h2>
          {s.feedback.recent.length === 0 ? (
            <p className="dk-none">ยังไม่มีความคิดเห็น</p>
          ) : (
            <ul className="dk-comments">
              {s.feedback.recent.map((f) => (
                <li key={f.id}>
                  <p>{f.body}</p>
                  <span>
                    {FEEDBACK_KINDS[f.kind] ?? "อื่น ๆ"} ·{" "}
                    {f.username ? <Link href={`/u/${f.username}`}>@{f.username}</Link> : "ผู้เยี่ยมชม"} ·{" "}
                    {dateFmt.format(new Date(f.createdAt))}
                    {f.contact && ` · ติดต่อ ${f.contact}`}
                    {f.pagePath && ` · หน้า ${f.pagePath}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="dk-sec">
          <h2>สมัครล่าสุด</h2>
          <ul className="dk-people">
            {s.recent.map((u) => (
              <li key={u.username}>
                <Link href={`/u/${u.username}`}>
                  <b>{u.name}</b>
                  <span>@{u.username}</span>
                </Link>
                <span>{dateFmt.format(new Date(u.createdAt))}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="dk-sec">
          <h2>ช่วงอายุ</h2>
          <Bars rows={s.ageBuckets} />
          {s.averageAge !== null && <p className="dk-none">เฉลี่ย {s.averageAge} ปี นับเฉพาะคนที่ระบุอายุ</p>}
        </section>

        <section className="dk-sec">
          <h2>กลุ่มผู้ใช้</h2>
          <Bars rows={s.audience} />
        </section>

        {s.interests.length > 0 && (
          <section className="dk-sec">
            <h2>สิ่งที่คนสนใจ</h2>
            <Bars rows={s.interests} />
          </section>
        )}
      </div>
    </main>
  );
}
