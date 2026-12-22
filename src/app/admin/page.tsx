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

/* ---------- charts (SVG/CSS ล้วน ไม่ใช้ lib) ---------- */

function LineChart({ values }: { values: number[] }) {
  const w = 560;
  const h = 170;
  const padX = 20;
  const padY = 16;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - padX * 2) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [padX + i * step, h - padY - (v / max) * (h - padY * 2)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${padX},${h - padY} ${line} ${w - padX},${h - padY}`;

  return (
    <svg className="adm-line" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="กราฟผู้สมัครใหม่ 30 วันล่าสุด">
      <defs>
        <linearGradient id="adm-line-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.26" />
          <stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <line
          key={f}
          x1={padX}
          x2={w - padX}
          y1={h - padY - (h - padY * 2) * f}
          y2={h - padY - (h - padY * 2) * f}
          stroke="var(--line)"
          strokeWidth="1"
        />
      ))}
      <polygon points={area} fill="url(#adm-line-fill)" />
      <polyline
        points={line}
        fill="none"
        stroke="var(--blue)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {pts.map(([x, y], i) =>
        values[i] > 0 ? <circle key={i} cx={x} cy={y} r="2.4" fill="var(--blue)" /> : null,
      )}
    </svg>
  );
}

function BarChart({ values, labels }: { values: number[]; labels: string[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="adm-bars" role="img" aria-label="กราฟผู้สมัครใหม่ 7 วันล่าสุด">
      {values.map((v, i) => (
        <div className="adm-bar-col" key={i}>
          <span className="adm-bar-val">{v > 0 ? nf.format(v) : ""}</span>
          <span className="adm-bar-track">
            <span
              className={`adm-bar-fill${i === values.length - 1 ? " today" : ""}`}
              style={{ height: `${v > 0 ? Math.max(8, Math.round((v / max) * 100)) : 0}%` }}
            />
          </span>
          <span className="adm-bar-lbl">{labels[i]}</span>
        </div>
      ))}
    </div>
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

/* ---------- KPI card ---------- */

type Kpi = { icon: React.ReactNode; tone: string; value: string; label: string; sub?: string };

function KpiIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export default async function AdminPage() {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) notFound();

  const s = await getAdminStats();
  const updated = dateFmt.format(new Date());

  // 7 วันล่าสุดสำหรับ bar chart (label มาจาก server stats แล้ว — ไม่คำนวณเวลาระหว่าง render)
  const last7 = s.signups.daily.slice(-7);
  const last7Labels = s.signups.dayLabels.slice(-7);
  const firstDayLabel = s.signups.dayLabels[0] ?? "";
  const sum30 = s.signups.daily.reduce((a, b) => a + b, 0);

  const kpis: Kpi[] = [
    {
      icon: <KpiIcon><circle cx="12" cy="8" r="3.5" /><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" /></KpiIcon>,
      tone: "purple",
      value: nf.format(s.totals.users),
      label: "ผู้ใช้ทั้งหมด",
    },
    {
      icon: <KpiIcon><path d="M12 5v14M5 12h14" /></KpiIcon>,
      tone: "amber",
      value: nf.format(s.totals.newToday),
      label: "สมาชิกใหม่วันนี้",
      sub: `7 วัน ${nf.format(s.totals.new7d)}`,
    },
    {
      icon: <KpiIcon><path d="M3 12h4l2.5-6 4 12 2.5-6H21" /></KpiIcon>,
      tone: "blue",
      value: nf.format(s.content.activeUsers),
      label: "ออนไลน์อยู่",
      sub: `${nf.format(s.content.activeSessions)} เซสชัน`,
    },
    {
      icon: <KpiIcon><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M4 10h16" /></KpiIcon>,
      tone: "pink",
      value: nf.format(s.content.projects),
      label: "โปรเจคทั้งหมด",
      sub: s.content.pending > 0 ? `รอตรวจ ${nf.format(s.content.pending)}` : undefined,
    },
    {
      icon: <KpiIcon><path d="M4 6h16v10H9l-5 4z" /></KpiIcon>,
      tone: "violet",
      value: nf.format(s.content.comments),
      label: "คอมเมนต์",
      sub: `ถูกใจ ${nf.format(s.content.likes)}`,
    },
    {
      icon: <KpiIcon><rect x="4" y="10" width="16" height="10" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></KpiIcon>,
      tone: "yellow",
      value: nf.format(s.totals.google),
      label: "เข้าสู่ระบบด้วย Google",
      sub: `มีอีเมล ${nf.format(s.totals.withEmail)}`,
    },
    {
      icon: <KpiIcon><rect x="3" y="7" width="18" height="11" rx="4" /><path d="M7 11v3M5.5 12.5h3M16 11h.01M18.5 13.5h.01" /></KpiIcon>,
      tone: "cyan",
      value: nf.format(s.content.gamePlayers),
      label: "ผู้เล่นมินิเกม",
    },
    {
      icon: <KpiIcon><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></KpiIcon>,
      tone: "red",
      value: nf.format(s.totals.banned),
      label: "บัญชีถูกระงับ",
    },
    {
      icon: <KpiIcon><path d="M4 5h16v10H10l-5 4v-4H4z" /><path d="M8 9h8M8 12h5" /></KpiIcon>,
      tone: "cyan",
      value: nf.format(s.feedback.total),
      label: "ความคิดเห็น",
      sub: s.feedback.last7d > 0 ? `7 วันล่าสุด ${nf.format(s.feedback.last7d)}` : undefined,
    },
  ];

  return (
    <main className="narrow narrow-wide adm-page">
      <div className="adm-head">
        <div>
          <h1 className="page-title">ภาพรวมระบบ</h1>
          <p className="page-sub">ข้อมูล ณ {updated} น.</p>
        </div>
        <div className="adm-head-actions">
          <Link className="btn ghost" href="/admin/users">ผู้ใช้ทั้งหมด ›</Link>
          <Link className="btn ghost" href="/admin/moderation">คิวตรวจสอบ ›</Link>
          <Link className="btn primary" href="/admin">รีเฟรช</Link>
        </div>
      </div>

      <div className="adm-sec-head">
        <h2>📊 ตัวชี้วัดหลักของระบบ</h2>
        <span className="adm-status"><i aria-hidden="true" /> ระบบทำงานปกติ</span>
      </div>

      <div className="adm-kpis">
        {kpis.map((k) => (
          <div className="adm-kpi" key={k.label}>
            <span className={`adm-kpi-ico tone-${k.tone}`}>{k.icon}</span>
            <span className="adm-kpi-text">
              <b>{k.value}</b>
              <span>{k.label}</span>
              {k.sub && <em>{k.sub}</em>}
            </span>
          </div>
        ))}
      </div>

      <div className="adm-charts">
        <section className="adm-card adm-chart-wide">
          <div className="adm-card-head">
            <h3>ผู้สมัครใหม่ 30 วันล่าสุด</h3>
            <span>
              รวม {nf.format(sum30)} คน
              {s.signups.growthPct !== null && (
                <em className={s.signups.growthPct >= 0 ? "up" : "down"}>
                  {" "}{s.signups.growthPct >= 0 ? "↑" : "↓"} {Math.abs(s.signups.growthPct)}% (7 วัน)
                </em>
              )}
            </span>
          </div>
          <LineChart values={s.signups.daily} />
          <div className="adm-line-x">
            <span>{firstDayLabel}</span>
            <span>เมื่อวาน</span>
            <span>วันนี้</span>
          </div>
        </section>

        <section className="adm-card">
          <div className="adm-card-head">
            <h3>7 วันล่าสุด</h3>
            <span>คน/วัน</span>
          </div>
          <BarChart values={last7} labels={last7Labels} />
        </section>
      </div>

      <div className="adm-grid2">
        <section className="adm-card">
          <div className="adm-card-head"><h3>ช่วงอายุผู้ใช้</h3></div>
          <Bars rows={s.ageBuckets} />
          <p className="page-sub adm-note">
            {s.averageAge !== null ? `อายุเฉลี่ย ${s.averageAge} ปี (เฉพาะที่ระบุ)` : "ยังไม่มีผู้ระบุอายุ"}
          </p>
        </section>

        <section className="adm-card">
          <div className="adm-card-head"><h3>กลุ่มผู้ใช้</h3></div>
          <Bars rows={s.audience} />
        </section>

        {s.interests.length > 0 && (
          <section className="adm-card">
            <div className="adm-card-head"><h3>ความสนใจยอดนิยม</h3></div>
            <div className="admin-tags">
              {s.interests.map((i) => (
                <span className="admin-tag" key={i.label}>
                  {i.label} <b>{nf.format(i.count)}</b>
                </span>
              ))}
            </div>
          </section>
        )}

        <section className="adm-card">
          <div className="adm-card-head">
            <h3>สมัครล่าสุด</h3>
            <Link className="more" href="/admin/users">ดูทั้งหมด ›</Link>
          </div>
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

        <section className="adm-card">
          <div className="adm-card-head">
            <h3>ความคิดเห็นล่าสุด</h3>
            <span>
              ทั้งหมด {nf.format(s.feedback.total)} · 7 วันล่าสุด {nf.format(s.feedback.last7d)}
            </span>
          </div>
          {s.feedback.recent.length === 0 ? (
            <p className="admin-muted">ยังไม่มีความคิดเห็น</p>
          ) : (
            <ul className="dash-list">
              {s.feedback.recent.map((f) => (
                <li className="dash-row" key={f.id}>
                  <div
                    className="dash-row-main"
                    style={{ flexDirection: "column", alignItems: "flex-start", gap: 4 }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="admin-tag">{FEEDBACK_KINDS[f.kind] ?? "อื่น ๆ"}</span>
                      <b>{f.username ? `@${f.username}` : "ผู้เยี่ยมชม"}</b>
                      {f.username && f.name && <span className="admin-muted">{f.name}</span>}
                    </span>
                    <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxWidth: "100%" }}>
                      {f.body}
                    </span>
                  </div>
                  <div className="dash-row-stats">
                    <span>{dateFmt.format(new Date(f.createdAt))}</span>
                    {f.contact && <span>{f.contact}</span>}
                    {f.pagePath && <span>{f.pagePath}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
