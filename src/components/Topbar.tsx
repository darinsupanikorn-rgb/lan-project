"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import LogoMark from "@/components/LogoMark";
import Avatar from "@/components/Avatar";
import { BellIcon, MailIcon, MoonIcon, SunIcon } from "@/components/icons";
import { setThemePreferenceAction } from "@/app/actions";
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

export default function Topbar({
  user,
  unread,
  unreadNotif = 0,
}: {
  user: UserView | null;
  unread: number;
  unreadNotif?: number;
}) {
  const pathname = usePathname();
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);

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
          <Link href="/developers" className={pathname.startsWith("/developers") ? "on" : ""}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="7" r="3" /><path d="M5 21v-2a7 7 0 0 1 14 0v2M3 11l-2 2 2 2m18-4 2 2-2 2" /></svg>
            นักพัฒนา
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
          <Link href={`/u/${user.username}`} className="topbar-user" data-tour="profile">
            <Avatar user={user} />
            <span className="topbar-user-name">{user.name}</span>
          </Link>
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

        <button
          className="btn tg"
          onClick={toggleTheme}
          title={theme === "dark" ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
          aria-label="สลับธีม"
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
      </div>
    </header>
  );
}
