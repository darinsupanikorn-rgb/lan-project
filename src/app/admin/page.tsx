import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdminSessionUser } from "@/lib/admin";
import { getAdminStats } from "@/lib/admin-stats";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "แดชบอร์ดแอดมิน — Lan Project" };

const nf = new Intl.NumberFormat("th-TH");
const dateFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});


function Sparkline({ values }: { values: number[] }) {
  const w = 240;
  const h = 64;
  const pad = 4;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [pad + i * step, h - pad - (v / max) * (h - pad * 2)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${pad},${h - pad} ${line} ${w - pad},${h - pad}`;
  return (
    <svg className="admin-bento-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={area} fill="rgba(26, 110, 245, 0.12)" />
      <polyline
        points={line}
        fill="none"
        stroke="var(--blue)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Bars({ rows }: { rows: { label: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="dash-list">
      {rows.map((r) => (
        <li className="dash-row" key={r.label}>
          <div className="dash-row-main admin-bar-row">
            <b className="admin-bar-label">{r.label}</b>
            <span className="admin-bar">
              <span style={{ width: `${Math.round((r.count / max) * 100)}%` }} />
            </span>
          </div>
          <div className="dash-row-stats">
            <span>{nf.format(r.count)} คน</span>
          </div>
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

  return (
    <main className="narrow">
      <div className="admin-head">
        <h1 className="page-title">แดชบอร์ดแอดมิน</h1>
        <Link className="btn ghost" href="/admin/moderation">คิวตรวจสอบ ›</Link>
      </div>
      <p className="page-sub">ภาพรวมผู้ใช้งาน · ข้อมูล ณ {updated} น.</p>

      <div className="admin-bento">
        <div className="admin-bento-tile admin-bento-big">
          <span className="admin-bento-label">ผู้ใช้ทั้งหมด</span>
          <b className="admin-bento-value">{nf.format(s.totals.users)}</b>
          <Sparkline values={s.signups.daily} />
          <div className="admin-bento-foot">
            <span className="admin-bento-avatars" aria-hidden="true">
              {s.recent.slice(0, 3).map((u, i) => (
                <span className={`admin-bento-ava tone-${i}`} key={u.username}>
                  {u.name.charAt(0).toUpperCase()}
                </span>
              ))}
            </span>
            <span>+{nf.format(s.totals.new7d)} สมัครใน 7 วัน</span>
          </div>
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">สมาชิกใหม่วันนี้</span>
          <b className="admin-bento-value">{nf.format(s.totals.newToday)}</b>
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">ใหม่ใน 7 วัน</span>
          <b className="admin-bento-value">{nf.format(s.totals.new7d)}</b>
          {s.signups.growthPct !== null && (
            <span className={`admin-bento-chip ${s.signups.growthPct >= 0 ? "up" : "down"}`}>
              {s.signups.growthPct >= 0 ? "↑" : "↓"} {Math.abs(s.signups.growthPct)}%
            </span>
          )}
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">ใหม่ใน 30 วัน</span>
          <b className="admin-bento-value">{nf.format(s.totals.new30d)}</b>
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">เข้าสู่ระบบด้วย Google</span>
          <b className="admin-bento-value">{nf.format(s.totals.google)}</b>
          <span className="admin-bento-sub">มีอีเมล {nf.format(s.totals.withEmail)} บัญชี</span>
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">ออนไลน์อยู่</span>
          <b className="admin-bento-value">{nf.format(s.content.activeUsers)}</b>
          <span className="admin-bento-sub">{nf.format(s.content.activeSessions)} เซสชัน</span>
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">โปรเจคทั้งหมด</span>
          <b className="admin-bento-value">{nf.format(s.content.projects)}</b>
          {s.content.pending > 0 && <span className="admin-bento-sub">รอตรวจ {nf.format(s.content.pending)}</span>}
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">คอมเมนต์</span>
          <b className="admin-bento-value">{nf.format(s.content.comments)}</b>
          <span className="admin-bento-sub">ถูกใจ {nf.format(s.content.likes)}</span>
        </div>
        <div className="admin-bento-tile">
          <span className="admin-bento-label">ผู้เล่นมินิเกม</span>
          <b className="admin-bento-value">{nf.format(s.content.gamePlayers)}</b>
        </div>
      </div>

      <section className="admin-sec">
        <h2>ช่วงอายุผู้ใช้</h2>
        <Bars rows={s.ageBuckets} />
        <p className="page-sub">
          {s.averageAge !== null ? `อายุเฉลี่ย ${s.averageAge} ปี (เฉพาะที่ระบุ)` : "ยังไม่มีผู้ระบุอายุ"}
        </p>
      </section>

      <section className="admin-sec">
        <h2>กลุ่มผู้ใช้</h2>
        <Bars rows={s.audience} />
      </section>

      {s.interests.length > 0 && (
        <section className="admin-sec">
          <h2>ความสนใจยอดนิยม</h2>
          <div className="admin-tags">
            {s.interests.map((i) => (
              <span className="admin-tag" key={i.label}>
                {i.label} <b>{nf.format(i.count)}</b>
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="admin-sec">
        <h2>สมัครล่าสุด</h2>
        <ul className="dash-list">
          {s.recent.map((u) => (
            <li className="dash-row" key={u.username}>
              <div className="dash-row-main">
                <b>@{u.username}</b>
                <span className="admin-muted">{u.name}</span>
              </div>
              <div className="dash-row-stats">
                <span>{u.google ? "Google" : "อีเมล"}</span>
                <span>{dateFmt.format(new Date(u.createdAt))}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
