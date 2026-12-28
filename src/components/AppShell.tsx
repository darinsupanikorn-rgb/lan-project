"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { logoutAction } from "@/app/actions";
import Avatar from "@/components/Avatar";
import BottomNav from "@/components/BottomNav";
import type { UserView } from "@/lib/queries";

const icons: Record<string, React.ReactNode> = {
  home: (
    <>
      <path d="M4 11.5 12 5l8 6.5" />
      <path d="M6.5 10v9.5h11V10" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  game: (
    <>
      <path d="M7 7h10c2 0 3 2 3.5 4l1 6c.4 3-2 4-4 2l-3-3h-5l-3 3c-2 2-4.4 1-4-2l1-6C4 9 5 7 7 7Z" />
      <path d="M6 11h4M8 9v4" />
    </>
  ),
  news: (
    <>
      <rect x="4" y="4.5" width="16" height="15" rx="2" />
      <path d="M8 9h8M8 12.5h8M8 16h5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
    </>
  ),
  grid: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  bookmark: <path d="M6.5 4.5h11v15l-5.5-3.7-5.5 3.7z" />,
  chart: (
    <>
      <path d="M4 20V11M10 20V5M16 20v-6M22 20H2" />
    </>
  ),
  bell: (
    <>
      <path d="M6.5 9a5.5 5.5 0 0 1 11 0c0 4.7 1.8 5.6 1.8 5.6H4.7S6.5 13.7 6.5 9" />
      <path d="M10.2 18.4a1.9 1.9 0 0 0 3.6 0" />
    </>
  ),
  chat: <path d="M4 5.5h16v11H9l-5 4z" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5" />
    </>
  ),
  shield: <path d="M12 3l7 3v5.2c0 4.4-3 7.6-7 8.8-4-1.2-7-4.4-7-8.8V6z" />,
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.7 9.5a2.4 2.4 0 1 1 3.3 2.2c-.6.3-1 .9-1 1.6v.4" />
      <circle cx="12" cy="16.9" r=".85" fill="currentColor" stroke="none" />
    </>
  ),
  logout: (
    <>
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M10 8.5l-3.5 3.5L10 15.5M6.5 12H15" />
    </>
  ),
  spark: (
    <>
      <path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z" />
      <path d="M18.5 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
    </>
  ),
  chevron: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9.5 4v16" />
    </>
  ),
};

function Icon({ name }: { name: string }) {
  return (
    <svg
      className="si"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

const SIDEBAR_EVENT = "sila-sidebar";

function subscribeSidebar(cb: () => void) {
  window.addEventListener(SIDEBAR_EVENT, cb);
  return () => window.removeEventListener(SIDEBAR_EVENT, cb);
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem("silanakhon-sidebar") === "mini";
  } catch {
    return false;
  }
}

export default function AppShell({
  children,
  user,
  unreadChat,
  unreadNotif,
  isAdmin = false,
}: {
  children: React.ReactNode;
  user: UserView | null;
  unreadChat: number;
  unreadNotif: number;
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribeSidebar, readCollapsed, () => false);
  // หน้า auth เป็นหน้าจอเดี่ยว: ไม่มี sidebar/footer/bottom nav
  const isAuthPage = pathname === "/login" || pathname === "/register";

  // ---- มือถือ: เมนูสไลด์ (drawer) เปิดจากปุ่ม ☰ บน topbar ----
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setDrawerOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("sila:open-drawer", onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("sila:open-drawer", onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => setDrawerOpen(false), 0);
    return () => window.clearTimeout(t);
  }, [pathname]);

  function toggle() {
    const next = !collapsed;
    try {
      localStorage.setItem("silanakhon-sidebar", next ? "mini" : "full");
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(SIDEBAR_EVENT));
  }

  // เมนูข้าง: เหลือเฉพาะของที่ "ไม่มี" อยู่บนแถบด้านบนแล้ว
  // (ปุ่มเข้าสู่ระบบ, แชท, แจ้งเตือน มีบนแถบบนอยู่แล้ว — ไม่ต้องซ้ำ)
  const groups: { title: string; items: { href: string; icon: string; label: string; badge?: number }[] }[] = [
    ...(user
      ? [
          {
            title: "ของฉัน",
            items: [
              { href: `/u/${user.username}`, icon: "user", label: "โปรไฟล์ของฉัน" },
              { href: "/dashboard", icon: "chart", label: "แดชบอร์ด" },
              { href: "/saved", icon: "bookmark", label: "บันทึกไว้" },
              { href: "/notifications", icon: "bell", label: "การแจ้งเตือน", badge: unreadNotif || undefined },
              { href: "/chat", icon: "chat", label: "แชท", badge: unreadChat || undefined },
            ],
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            title: "แอดมิน",
            items: [
              { href: "/admin", icon: "shield", label: "แดชบอร์ดแอดมิน" },
              { href: "/admin/users", icon: "user", label: "ผู้ใช้ทั้งหมด" },
              { href: "/admin/moderation", icon: "shield", label: "คิวตรวจสอบ" },
            ],
          },
        ]
      : []),
    {
      title: "สำรวจลาน",
      items: [
        { href: "/", icon: "home", label: "หน้าแรก" },
        { href: "/search", icon: "search", label: "ค้นด้วยปัญหา" },
        { href: "/apps", icon: "grid", label: "แอปทั้งหมด" },
        { href: "/ai", icon: "spark", label: "ผู้ช่วย AI" },
        { href: "/game", icon: "game", label: "มินิเกม" },
        { href: "/news", icon: "news", label: "ข่าว" },
      ],
    },
    {
      title: "ทั่วไป",
      items: [
        { href: "/settings", icon: "gear", label: "ตั้งค่า" },
        { href: "/help", icon: "help", label: "ช่วยเหลือ" },
      ],
    },
  ];

  return (
    <div className={`shell ${collapsed ? "collapsed" : ""} ${isAuthPage ? "shell-auth" : ""}`}>
      <aside className="shell-side">
        {/* หัวเมนูข้าง: การ์ดโปรไฟล์ + ปุ่มย่อ/ขยายเมนู (ยังไม่เข้าระบบ = การ์ดว่างชวนสมัคร) */}
        <div className="side-top">
          {user ? (
            <Link href={`/u/${user.username}`} className="side-user">
              <Avatar user={user} />
              <span className="side-user-meta">
                <span className="side-user-name">{user.name}</span>
                <span className="side-user-handle">@{user.username}</span>
              </span>
            </Link>
          ) : (
            <Link href="/login" className="side-user is-guest" title={collapsed ? "เข้าสู่ระบบ" : undefined}>
              <span className="side-guest-av" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                  <circle cx="12" cy="8.5" r="3.5" />
                  <path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5" />
                </svg>
              </span>
              <span className="side-user-meta">
                <span className="side-user-name">ผู้มาเยือน</span>
                <span className="side-user-handle">เข้าสู่ระบบ / สมัครฟรี</span>
              </span>
            </Link>
          )}

          <button
            className="side-collapse"
            onClick={toggle}
            title={collapsed ? "ขยายเมนู" : "ย่อเมนู"}
            aria-label={collapsed ? "ขยายเมนู" : "ย่อเมนู"}
            type="button"
          >
            <Icon name="chevron" />
          </button>
        </div>

        <nav>
          {groups.map((g) => (
            <div className="side-group" key={g.title}>
              <div className="side-group-title">{g.title}</div>
              {g.items.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`side-link ${pathname === item.href ? "on" : ""}`}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon name={item.icon} />
                  <span className="side-label">{item.label}</span>
                  {item.badge ? <span className="side-badge">{item.badge}</span> : null}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        {/* การ์ดเอกลักษณ์ท้ายเมนู: ชวนคนที่มีทางแก้มาลงโปรเจค */}
        <Link href={user ? "/new" : "/login"} className="side-brand">
          <span className="sb-kicker">มีทางแก้?</span>
          <span className="sb-title">ลงโปรเจคฟรี ให้คนที่เจอปัญหาเจอคุณ</span>
          <span className="sb-note">เขียนเอง หรือให้ AI ช่วย — ลานไม่ถาม</span>
        </Link>

        {user && (
          <div className="side-bottom">
            <form action={logoutAction}>
              <button className="side-link" type="submit" aria-label="ออกจากระบบ" title={collapsed ? "ออกจากระบบ" : undefined}>
                <Icon name="logout" />
                <span className="side-label">ออกจากระบบ</span>
              </button>
            </form>
          </div>
        )}
      </aside>

      <div
        className={`drawer-scrim ${drawerOpen ? "open" : ""}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={`mobile-drawer ${drawerOpen ? "open" : ""}`}
        aria-label="เมนู"
        aria-hidden={!drawerOpen}
      >
        <div className="drawer-head">
          <span>เมนู</span>
          <button
            type="button"
            className="drawer-close"
            aria-label="ปิดเมนู"
            onClick={() => setDrawerOpen(false)}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {user ? (
          <Link href={`/u/${user.username}`} className="side-user" onClick={() => setDrawerOpen(false)}>
            <Avatar user={user} />
            <span className="side-user-meta">
              <span className="side-user-name">{user.name}</span>
              <span className="side-user-handle">@{user.username}</span>
            </span>
          </Link>
        ) : (
          <Link href="/login" className="side-user" onClick={() => setDrawerOpen(false)}>
            <span className="av" style={{ "--av-a": "#1a6ef5", "--av-b": "#0f9d58" } as React.CSSProperties}>
              ?
            </span>
            <span className="side-user-meta">
              <span className="side-user-name">ยังไม่เข้าสู่ระบบ</span>
              <span className="side-user-handle">คลิกเพื่อเข้าสู่ระบบ</span>
            </span>
          </Link>
        )}

        <nav>
          {/* ผู้ช่วย AI: บนมือถือย้ายจากหัวเว็บมาไว้ในเมนูนี้ (หัวเว็บจะได้ไม่แน่น) */}
          <div className="side-group">
            <Link href="/ai" className={`side-link ${pathname === "/ai" ? "on" : ""}`} onClick={() => setDrawerOpen(false)}>
              <Icon name="spark" />
              <span className="side-label">ผู้ช่วย AI</span>
            </Link>
          </div>
          {groups.map((g) => (
            <div className="side-group" key={`drawer-${g.title}`}>
              <div className="side-group-title">{g.title}</div>
              {g.items.map((item) => (
                <Link
                  key={`drawer-${g.title}-${item.label}`}
                  href={item.href}
                  className={`side-link ${pathname === item.href ? "on" : ""}`}
                  onClick={() => setDrawerOpen(false)}
                >
                  <Icon name={item.icon} />
                  <span className="side-label">{item.label}</span>
                  {item.badge ? <span className="side-badge">{item.badge}</span> : null}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="side-bottom">
          {user ? (
            <form action={logoutAction}>
              <button className="side-link" type="submit" aria-label="ออกจากระบบ">
                <Icon name="logout" />
                <span className="side-label">ออกจากระบบ</span>
              </button>
            </form>
          ) : null}
        </div>
      </aside>

      <div className="shell-main">
        {children}
        <footer className="site-footer">
          <span className="site-footer-brand">Lan Project — เวอร์ชันพัฒนา/demo สำหรับนักพัฒนาไทยโชว์ผลงาน</span>
          <nav className="site-footer-links" aria-label="ลิงก์ท้ายเว็บ">
            <Link href="/about">เกี่ยวกับเรา</Link>
            <Link href="/terms">เงื่อนไขการใช้งาน</Link>
            <Link href="/privacy">ความเป็นส่วนตัว</Link>
            <Link href="/help">ช่วยเหลือ</Link>
            <Link href="/feedback">ส่งความคิดเห็น</Link>
          </nav>
        </footer>
      </div>

      <BottomNav user={user} />
    </div>
  );
}
