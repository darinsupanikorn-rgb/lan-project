"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import LogoMark from "@/components/LogoMark";
import Avatar from "@/components/Avatar";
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

  const isProfile = pathname.startsWith("/u/");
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
          <Link href="/" className={!isProfile && !isChat ? "on" : ""}>
            สำรวจ
          </Link>
          <Link href="/apps" className={pathname.startsWith("/apps") ? "on" : ""}>
            แอปทั้งหมด
          </Link>
          <Link href="/chat" className={isChat ? "on" : ""}>
            แชท
          </Link>
          <Link href={user ? `/u/${user.username}` : "/login"} className={isProfile ? "on" : ""}>
            นักพัฒนา
          </Link>
        </nav>

        <div className="grow" />

        <Link href="/notifications" className="icon-btn" title="การแจ้งเตือน">
          🔔
          {unreadNotif > 0 && <span className="dot-badge">{unreadNotif}</span>}
        </Link>

        <Link href="/chat" className="icon-btn" title="แชท">
          ✉
          {unread > 0 && <span className="dot-badge">{unread}</span>}
        </Link>

        {user ? (
          <Link href={`/u/${user.username}`} className="topbar-user">
            <Avatar user={user} />
            <span className="topbar-user-name">{user.name}</span>
          </Link>
        ) : (
          <Link href="/login" className="btn primary">
            เข้าสู่ระบบ
          </Link>
        )}

        <button
          className="btn tg"
          onClick={toggleTheme}
          title={theme === "dark" ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
          aria-label="สลับธีม"
        >
          {theme === "dark" ? "☀" : "☾"}
        </button>
      </div>
    </header>
  );
}
