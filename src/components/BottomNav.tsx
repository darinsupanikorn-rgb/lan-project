"use client";

import Link from "@/components/Link";
import { usePathname } from "next/navigation";
import type { UserView } from "@/lib/queries";

const icons: Record<string, React.ReactNode> = {
  home: (
    <>
      <path d="M4 10.5 12 4l8 6.5V20H4z" />
      <path d="M9.5 20v-5.5h5V20" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  spark: (
    <>
      <path d="M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z" />
      <path d="M18.5 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" />
    </>
  ),
  chat: <path d="M4 5.5h16v11H9l-5 4z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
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
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

export default function BottomNav({ user }: { user: UserView | null }) {
  const pathname = usePathname();
  const profileHref = user ? `/u/${user.username}` : "/login";

  // หน้า auth แสดงการ์ดเดี่ยว ๆ ไม่มีแถบนำทางล่างมาทับ
  if (pathname === "/login" || pathname === "/register") return null;

  // 5 ช่องสมดุล: 2 ซ้าย · ปุ่มลงโปรเจคกลาง · 2 ขวา (แชทบอทอยู่บนหัวเว็บข้างปุ่มธีม)
  const items = [
    { href: "/", icon: "home", label: "หน้าแรก" },
    { href: "/search", icon: "search", label: "ค้นหา" },
    { href: "/chat", icon: "chat", label: "แชท" },
    { href: profileHref, icon: "user", label: "โปรไฟล์" },
  ];

  return (
    <nav className="bottom-nav" aria-label="เมนูหลัก">
      {items.slice(0, 2).map((it) => {
        const on =
          it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
        return (
          <Link key={it.label} href={it.href} className={`bn-item ${on ? "on" : ""}`}>
            <Icon name={it.icon} />
            <span>{it.label}</span>
          </Link>
        );
      })}

      {/* ปุ่มลงโปรเจควงกลมเน้นตรงกลางแถบ */}
      <Link
        href="/new"
        className={`bn-item bn-add ${pathname.startsWith("/new") ? "on" : ""}`}
        aria-label="ลงโปรเจค"
      >
        <span className="bn-add-core">
          <Icon name="plus" />
        </span>
        <span>ลงโปรเจค</span>
      </Link>

      {items.slice(2).map((it) => {
        const on = pathname.startsWith(it.href);

        return (
          <Link key={it.label} href={it.href} className={`bn-item ${on ? "on" : ""}`}>
            <Icon name={it.icon} />
            <span>{it.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
