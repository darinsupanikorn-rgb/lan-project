import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Noto_Sans_Thai } from "next/font/google";
import { cookies, headers } from "next/headers";
import "./globals.css";
import "./community.css";
import "./compact.css";
import "./calm.css";
import "./brand.css";
import "./desk.css";
import "./project.css";
import AppShell from "@/components/AppShell";
import AuthSync from "@/components/AuthSync";
import { Splash } from "@/components/Brand";
import LoginRequiredModal from "@/components/LoginRequiredModal";
import PwaRegister from "@/components/PwaRegister";
import Topbar from "@/components/Topbar";
import { getCurrentUser } from "@/lib/session";
import { isAdminSessionUser } from "@/lib/admin";
import { LANG_COOKIE } from "@/i18n/core";
import { countAdminTodo } from "@/lib/admin-stats";
import { unreadMessages, unreadNotifications } from "@/lib/queries";
import { SITE_DEFAULT_TITLE, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

/* Noto Sans Thai — ไฟล์เดียวใช้ทั้งเนื้อหาและหัวข้อ
   เนื้อหา = กว้างปกติ / หัวข้อ = แคบ หนา (แกน wdth) → ไม่ต้องโหลด Mitr แยกอีกตัว */
const text = Noto_Sans_Thai({
  variable: "--font-text",
  subsets: ["thai", "latin"],
  axes: ["wdth"],
  // ไม่ระบุ weight = โหลดเป็น "variable font" ไฟล์เดียว ได้ทุกความหนา
  display: "swap",
});

/* Mono — ตัวเลข/ป้ายเทคนิค */
const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  preload: false, // ใช้แค่ป้ายเล็กๆ ไม่ต้องรีบโหลดก่อนหน้าแสดง
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_DEFAULT_TITLE,
  description: SITE_DESCRIPTION,
  manifest: "/manifest.webmanifest",
  applicationName: SITE_NAME,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "th_TH",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: SITE_DEFAULT_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_DEFAULT_TITLE,
    description: SITE_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: "default",
  },
  // ไอคอนแท็บและผลค้นหา Google มาจาก src/app/favicon.ico ("ล." ขาวบนพื้นน้ำเงิน เห็นชัดในวงกลมเล็ก)
  icons: {
    apple: "/icon-apple.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#2251e8",
};

const themeScript = `try{var d=document.documentElement;if(!d.dataset.theme){var t=localStorage.getItem('silanakhon-theme');d.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');}}catch(e){}try{if(sessionStorage.getItem('lan-splash'))document.documentElement.classList.add('splash-seen');else sessionStorage.setItem('lan-splash','1');}catch(e){}`;
// ส่วนแรก: ยังไม่เคยเลือกธีม → ใช้ตามเครื่อง (มืด/สว่าง) ใส่ลง data-theme เลย สีทั้งเว็บจะมาจากชุดเดียว ไม่ปนกัน
// บรรทัดท้าย: เห็นหน้าเปิดแอปแล้วในรอบนี้ → ไม่ต้องโชว์ซ้ำทุกครั้งที่เปลี่ยนหน้า/รีเฟรช

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const lang = (await cookies()).get(LANG_COOKIE)?.value === "en" ? "en" : "th";
  const user = await getCurrentUser();
  const [unreadChat, unreadNotif, isAdmin] = user
    ? await Promise.all([
        unreadMessages(user.id),
        unreadNotifications(user.id),
        isAdminSessionUser(user),
      ])
    : [0, 0, false];
  const adminTodo = isAdmin ? await countAdminTodo() : null;

  return (
    <html
      lang={lang}
      data-theme={
        user?.themePref === "dark" ? "dark" : user?.themePref === "light" ? "light" : undefined
      }
      className={`${text.variable} ${mono.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* ต้องพร้อมก่อน hydrate ไม่งั้นข้อความฝั่งเบราว์เซอร์ไม่ตรงกับที่เซิร์ฟเวอร์วาด จึงไม่ใส่ async */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        {lang === "en" && <script nonce={nonce} src={`/api/lang/en?v=${process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"}`} />}
      </head>
      <body className="min-h-full">
        <Splash />
        <AuthSync uid={user?.id ?? "guest"} />
        <PwaRegister />
        <Topbar user={user} unread={unreadChat} unreadNotif={unreadNotif} />
        <AppShell user={user} unreadChat={unreadChat} unreadNotif={unreadNotif} isAdmin={isAdmin} adminTodo={adminTodo ? adminTodo.pending + adminTodo.openReports + adminTodo.openFeedback : 0} lang={lang}>
          {children}
        </AppShell>
        <LoginRequiredModal />
      </body>
    </html>
  );
}
