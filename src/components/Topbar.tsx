"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import LogoMark from "@/components/LogoMark";
import Avatar from "@/components/Avatar";
import { BellIcon, MailIcon, MoonIcon, SunIcon } from "@/components/icons";
import { logoutAction, setThemePreferenceAction } from "@/app/actions";
import { openTour } from "@/lib/tour";
import type { UserView } from "@/lib/queries";

type Theme = "light" | "dark";

const THEME_EVENT = "sila-theme";

function subscribeTheme(cb: () => void) {
  window.addEventListener(THEME_EVENT, cb);
  return () => window.removeEventListener(THEME_EVENT, cb);
}

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

type TopbarUser = Pick<UserView, "username" | "name" | "initial" | "avatar" | "avatarUrl">;

export default function Topbar({
  user,
  unread,
  unreadNotif = 0,
}: {
  user: TopbarUser | null;
  unread: number;
  unreadNotif?: number;
}) {
  const pathname = usePathname();
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  // ปิดเมนูบัญชีเมื่อคลิกนอกเมนู หรือกด Esc
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("silanakhon-theme", next);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(THEME_EVENT));
    if (user) void setThemePreferenceAction(next);
  }

  const isChat = pathname.startsWith("/chat");

  return (
    <header className="topbar">
      <div className="topbar-in">
        <button
          type="button"
          className="btn tg drawer-btn"
          aria-label="เปิดเมนู"
          title="เมนู"
          onClick={() => window.dispatchEvent(new Event("sila:open-drawer"))}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <Link href="/" className="logo">
          <span className="mark">
            <LogoMark size={22} />
          </span>
          Lan Project
        </Link>

        <nav className="nav">
          <Link href="/" className={pathname === "/" ? "on" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z" /></svg>
            สำรวจ
          </Link>
          <Link href="/apps" className={pathname.startsWith("/apps") ? "on" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
            แอปทั้งหมด
          </Link>
          <Link href="/chat" className={isChat ? "on" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-2 2V11.5a9.5 9.5 0 0 1 19 0Z" /><path d="M7 10h10M7 14h6" /></svg>
            แชท
          </Link>
        </nav>

        <div className="grow" />

        <Link href="/new" className="btn primary topbar-add">
          + ลงโปรเจค
        </Link>

        <Link href="/notifications" className="icon-btn" title="การแจ้งเตือน" aria-label="การแจ้งเตือน">
          <BellIcon />
          {unreadNotif > 0 && <span className="dot-badge">{unreadNotif}</span>}
        </Link>

        <Link href="/chat" className="icon-btn" title="แชท" aria-label="แชท">
          <MailIcon />
          {unread > 0 && <span className="dot-badge">{unread}</span>}
        </Link>

        {user ? (
          <div className="topbar-account" ref={accountRef}>
            <button
              type="button"
              className={`topbar-user ${menuOpen ? "open" : ""}`}
              data-tour="profile"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="เมนูบัญชี"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Avatar user={user} />
              <span className="topbar-user-name">{user.name}</span>
              <svg className="acct-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {menuOpen && (
              <div className="account-menu" role="menu" aria-label="เมนูบัญชี">
                <div className="account-menu-head">
                  <Avatar user={user} />
                  <span>
                    <b>{user.name}</b>
                    <em>@{user.username}</em>
                  </span>
                </div>
                <Link role="menuitem" href={`/u/${user.username}`} onClick={() => setMenuOpen(false)}>
                  โปรไฟล์ของฉัน
                </Link>
                <Link role="menuitem" href="/dashboard" onClick={() => setMenuOpen(false)}>
                  แดชบอร์ดของฉัน
                </Link>
                <Link role="menuitem" href="/settings" onClick={() => setMenuOpen(false)}>
                  ตั้งค่า
                </Link>
                <form action={logoutAction} className="account-menu-logout">
                  <button role="menuitem" type="submit">ออกจากระบบ</button>
                </form>
              </div>
            )}
          </div>
        ) : (
          <Link href="/login" className="btn primary" data-tour="login">
            เข้าสู่ระบบ
          </Link>
        )}

        <Link href="/ai" className="btn tg" title="แชทบอท" aria-label="แชทบอท">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z" />
            <path d="M18.5 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
          </svg>
        </Link>

        {pathname === "/" && (
          <Link
            href={user ? "/notifications" : "/login?next=/notifications"}
            className="btn tg home-notif-btn"
            title="การแจ้งเตือน"
            aria-label="การแจ้งเตือน"
          >
            <BellIcon />
            {user && unreadNotif > 0 && <span className="dot-badge">{unreadNotif}</span>}
          </Link>
        )}

        <button
          className="btn tg"
          onClick={toggleTheme}
          title={theme === "dark" ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
          aria-label="สลับธีม"
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>

        {pathname === "/" && (
          <button
            className="btn tg tour-btn"
            onClick={openTour}
            title="แนะนำการใช้งาน"
            aria-label="เปิดทัวร์แนะนำการใช้งาน"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" width="18" height="18">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M9.7 9.5a2.4 2.4 0 1 1 3.3 2.2c-.6.3-1 .9-1 1.6v.4" />
              <circle cx="12" cy="16.9" r=".85" fill="currentColor" stroke="none" />
            </svg>
          </button>
        )}
      </div>
    </header>
  );
}
