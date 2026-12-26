import type { Metadata, Viewport } from "next";
import { Mitr, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import "./community.css";
import "./compact.css";
import AppShell from "@/components/AppShell";
import AuthSync from "@/components/AuthSync";
import LoginRequiredModal from "@/components/LoginRequiredModal";
import PwaRegister from "@/components/PwaRegister";
import ScrollReveal from "@/components/ScrollReveal";
import Splash from "@/components/Splash";
import Topbar from "@/components/Topbar";
import { getCurrentUser } from "@/lib/session";
import { isAdminSessionUser } from "@/lib/admin";
import { unreadMessages, unreadNotifications } from "@/lib/queries";
import { SITE_DEFAULT_TITLE, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

/* Mitr — ใช้ทั้งหัวข้อและตัวเนื้อหา (ฟอนต์เดียวทั้งเว็บ) */
const display = Mitr({
  variable: "--font-display",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

/* Mono — ตัวเลข/ป้ายเทคนิค */
const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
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

const themeScript = `try{if(!document.documentElement.dataset.theme){var t=localStorage.getItem('silanakhon-theme');if(t)document.documentElement.dataset.theme=t;}if(sessionStorage.getItem('silanakhon-splash'))document.documentElement.dataset.splash='seen';}catch(e){}`;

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
      className={`${display.variable} ${mono.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <AuthSync uid={user?.id ?? "guest"} />
        <PwaRegister />
        <Splash />
        <ScrollReveal />
        <Topbar user={user} unread={unreadChat} unreadNotif={unreadNotif} />
        <AppShell user={user} unreadChat={unreadChat} unreadNotif={unreadNotif} isAdmin={isAdmin}>
          {children}
        </AppShell>
        <LoginRequiredModal />
      </body>
    </html>
  );
}
