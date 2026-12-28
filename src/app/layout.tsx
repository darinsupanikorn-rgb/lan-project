import type { Metadata, Viewport } from "next";
import { Mitr, IBM_Plex_Mono, Noto_Sans_Thai } from "next/font/google";
import "./globals.css";
import "./community.css";
import "./compact.css";
import "./calm.css";
import AppShell from "@/components/AppShell";
import AuthSync from "@/components/AuthSync";
import LoginRequiredModal from "@/components/LoginRequiredModal";
import PwaRegister from "@/components/PwaRegister";
import Topbar from "@/components/Topbar";
import { getCurrentUser } from "@/lib/session";
import { isAdminSessionUser } from "@/lib/admin";
import { unreadMessages, unreadNotifications } from "@/lib/queries";
import { SITE_DEFAULT_TITLE, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

/* Mitr — ใช้กับหัวข้อเท่านั้น (ตัวหนา มีบุคลิก) */
const display = Mitr({
  variable: "--font-display",
  subsets: ["thai", "latin"],
  weight: ["500", "600"], // หัวข้อใช้แค่ 2 น้ำหนัก (เดิมโหลด 5 แบบ)
  display: "swap",
});

/* Noto Sans Thai — ใช้กับตัวเนื้อหา (อ่านสบายตา ไม่หนาเกิน) */
const text = Noto_Sans_Thai({
  variable: "--font-text",
  subsets: ["thai", "latin"],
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
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#1a6ef5",
};

const themeScript = `try{if(!document.documentElement.dataset.theme){var t=localStorage.getItem('silanakhon-theme');if(t)document.documentElement.dataset.theme=t;}}catch(e){}`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  const [unreadChat, unreadNotif, isAdmin] = user
    ? await Promise.all([
        unreadMessages(user.id),
        unreadNotifications(user.id),
        isAdminSessionUser(user),
      ])
    : [0, 0, false];

  return (
    <html
      lang={user?.lang === "en" ? "en" : "th"}
      data-theme={
        user?.themePref === "dark" ? "dark" : user?.themePref === "light" ? "light" : undefined
      }
      className={`${display.variable} ${text.variable} ${mono.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <AuthSync uid={user?.id ?? "guest"} />
        <PwaRegister />
        <Topbar user={user} unread={unreadChat} unreadNotif={unreadNotif} />
        <AppShell user={user} unreadChat={unreadChat} unreadNotif={unreadNotif} isAdmin={isAdmin}>
          {children}
        </AppShell>
        <LoginRequiredModal />
      </body>
    </html>
  );
}
