import Link from "@/components/Link";
import { notFound } from "next/navigation";
import Avatar from "@/components/Avatar";
import { isAdminSessionUser } from "@/lib/admin";
import { listUsersForAdmin } from "@/lib/admin-users";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "ผู้ใช้ทั้งหมด — Lan Project" };

const nf = new Intl.NumberFormat("th-TH");
const dateFmt = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  year: "2-digit",
});

type Filter = "all" | "admin" | "banned";

export default async function AdminUsersPage({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string; filter?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) notFound();

  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  const filter: Filter = sp.filter === "admin" || sp.filter === "banned" ? sp.filter : "all";
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));

  const res = await listUsersForAdmin({ q, page, filter });

  const hrefFor = (opts: { q?: string; filter?: Filter; page?: number }) => {
    const p = new URLSearchParams();
    if (opts.q) p.set("q", opts.q);
    if (opts.filter && opts.filter !== "all") p.set("filter", opts.filter);
    if (opts.page && opts.page > 1) p.set("page", String(opts.page));
    const s = p.toString();
    return s ? `/admin/users?${s}` : "/admin/users";
  };

  const tabs: { key: Filter; label: string }[] = [
    { key: "all", label: "ทั้งหมด" },
    { key: "admin", label: "แอดมิน" },
    { key: "banned", label: "ถูกระงับ" },
  ];

  return (
    <main className="narrow narrow-wide adm-page">
      <div className="adm-head">
        <div>
          <h1 className="page-title">ผู้ใช้ทั้งหมด</h1>
          <p className="page-sub">
            {nf.format(res.total)} บัญชี{q ? ` · ค้นหา “${q}”` : ""}
            {res.pages > 1 ? ` · หน้า ${res.page}/${res.pages}` : ""}
          </p>
        </div>
        <div className="adm-head-actions">
          <Link className="btn ghost" href="/admin">‹ ภาพรวมระบบ</Link>
          <Link className="btn ghost" href="/admin/moderation">คิวตรวจสอบ ›</Link>
        </div>
      </div>

      <form className="adm-search" action="/admin/users" method="get">
        {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
        <span className="adm-search-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4 4" />
          </svg>
        </span>
        <input name="q" defaultValue={q} placeholder="ค้นหา ชื่อ / @username / อีเมล" aria-label="ค้นหาผู้ใช้" autoComplete="off" />
        <button className="btn primary" type="submit">ค้นหา</button>
      </form>

      <div className="adm-tabs" role="tablist" aria-label="กรองผู้ใช้">
        {tabs.map((t) => (
          <Link
            key={t.key}
            className={`adm-tab ${filter === t.key ? "on" : ""}`}
            href={hrefFor({ q, filter: t.key })}
            role="tab"
            aria-selected={filter === t.key}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <ul className="adm-user-list">
        {res.rows.length === 0 && <li className="empty">ไม่พบผู้ใช้ที่ตรงกับคำค้น</li>}
        {res.rows.map((u) => (
          <li className="adm-user-row" key={u.id}>
            <Link className="adm-user-main" href={`/u/${u.username}`}>
              <Avatar user={{ initial: u.initial, avatar: u.avatar, avatarUrl: u.avatarUrl }} />
              <span className="adm-user-info">
                <b>
                  {u.name}
                  {u.isAdmin && <span className="adm-badge admin">แอดมิน</span>}
                  {u.banned && <span className="adm-badge banned">ถูกระงับ</span>}
                </b>
                <em>
                  @{u.username} · {u.email || "ไม่มีอีเมล"} · {u.google ? "Google" : "อีเมล"}
                </em>
              </span>
            </Link>
            <div className="adm-user-meta">
              <span>{nf.format(u.projects)} ผลงาน · {nf.format(u.followers)} ผู้ติดตาม</span>
              <span>สมัคร {dateFmt.format(new Date(u.createdAt))}</span>
            </div>
          </li>
        ))}
      </ul>

      {res.pages > 1 && (
        <div className="adm-pager">
          {res.page > 1 ? (
            <Link className="btn ghost" href={hrefFor({ q, filter, page: res.page - 1 })}>‹ ก่อนหน้า</Link>
          ) : (
            <span className="btn ghost" aria-disabled="true">‹ ก่อนหน้า</span>
          )}
          <span className="adm-pager-info">หน้า {res.page} / {res.pages}</span>
          {res.page < res.pages ? (
            <Link className="btn ghost" href={hrefFor({ q, filter, page: res.page + 1 })}>ถัดไป ›</Link>
          ) : (
            <span className="btn ghost" aria-disabled="true">ถัดไป ›</span>
          )}
        </div>
      )}
    </main>
  );
}
