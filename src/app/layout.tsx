import type { Metadata, Viewport } from "next";
import { Anuphan, IBM_Plex_Mono, Mitr } from "next/font/google";
import "./globals.css";
import "./community.css";
import "./compact.css";
import AppShell from "@/components/AppShell";
import LoginRequiredModal from "@/components/LoginRequiredModal";
import PwaRegister from "@/components/PwaRegister";
import ScrollReveal from "@/components/ScrollReveal";
import Splash from "@/components/Splash";
import Topbar from "@/components/Topbar";
import { getCurrentUser } from "@/lib/session";
import { isAdminSessionUser } from "@/lib/admin";
import { unreadMessages, unreadNotifications } from "@/lib/queries";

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

const altDisplay = Anuphan({
  variable: "--font-alt-display",
  subsets: ["thai", "latin"],
  weight: ["400", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lan Project — space ของ นักพัฒนา และคนทั่วไป",
  description:
    "รวมโปรเจคที่นักพัฒนาไทยสร้างขึ้น ค้นด้วยปัญหาที่คุณมี แล้วลองใช้ได้ทันที",
  manifest: "/manifest.webmanifest",
  applicationName: "Lan Project",
  appleWebApp: {
    capable: true,
    title: "Lan Project",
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
  themeColor: "#1a6ef5",
};

const themeScript = `try{if(!document.documentElement.dataset.theme){var t=localStorage.getItem('silanakhon-theme');if(t)document.documentElement.dataset.theme=t;}if(sessionStorage.getItem('silanakhon-splash'))document.documentElement.dataset.splash='seen';}catch(e){}`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  const [unreadChat, unreadNotif] = user
    ? await Promise.all([unreadMessages(user.id), unreadNotifications(user.id)])
    : [0, 0];
  const isAdmin = await isAdminSessionUser(user);

  return (
    <html
      lang={user?.lang === "en" ? "en" : "th"}
      data-theme={
        user?.themePref === "dark" ? "dark" : user?.themePref === "light" ? "light" : undefined
      }
      className={`${display.variable} ${mono.variable} ${altDisplay.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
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
