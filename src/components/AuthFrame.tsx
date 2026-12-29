import Link from "next/link";
import AuthStory, { type AuthStats } from "@/components/AuthStory";
import { BrandTicker } from "@/components/Brand";
import { categoryCounts, listProjects, type ProjectView } from "@/lib/queries";

/** โปรเจคสำหรับสไลด์ข้างฟอร์ม — ถ้าดึงไม่ได้ก็แค่ไม่โชว์สไลด์ หน้าเข้าสู่ระบบต้องใช้ได้เสมอ */
async function showcaseProjects(): Promise<ProjectView[]> {
  try {
    return await listProjects({ order: "popular", limit: 6, maxPerAuthor: 1, qualityGate: "hero" });
  } catch {
    return [];
  }
}

/** ตัวเลขรวมสำหรับหน้านำเสนอ — ดึงไม่ได้ก็ไม่โชว์หน้านำเสนอ */
async function storyStats(): Promise<AuthStats | null> {
  try {
    const cats = await categoryCounts();
    return { projects: cats.reduce((n, c) => n + Number(c.count), 0), categories: cats.length };
  } catch {
    return null;
  }
}

function tabHref(base: "/login" | "/register", next?: string) {
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

/**
 * โครงหน้ากาก auth แบบเดียวกันทั้ง /login และ /register
 * — การ์ดกลางจอ, โลโก้, หัวข้อ, แท็บสลับโหมด (คง query next), ที่ว่างสำหรับฟอร์ม
 */
export default async function AuthFrame({
  mode,
  title,
  subtitle,
  next,
  children,
}: {
  mode: "login" | "register";
  title: string;
  subtitle: string;
  next?: string;
  children: React.ReactNode;
}) {
  const [showcase, stats] = await Promise.all([showcaseProjects(), storyStats()]);
  return (
    <main className={`auth-v2${stats ? " has-story" : ""}`}>
      {/* แถบตัววิ่งสีดำ: ยาวเต็มความกว้างจอ อยู่บนสุดของหน้า */}
      {stats && <BrandTicker />}
      <div className="auth-stage">
        <section className="auth-panel" aria-labelledby="auth-heading">
          <div className="auth-logo" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="wm wm-l" src="/lan-wordmark.png" alt="" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="wm wm-d" src="/lan-wordmark-dark.png" alt="" />
          </div>

          <h1 className="auth-heading" id="auth-heading">{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>

          <nav className="auth-tabs" aria-label="เข้าสู่ระบบหรือสมัครสมาชิก">
            <Link
              href={tabHref("/login", next)}
              className={`auth-tab${mode === "login" ? " is-active" : ""}`}
              aria-current={mode === "login" ? "page" : undefined}
            >
              เข้าสู่ระบบ
            </Link>
            <Link
              href={tabHref("/register", next)}
              className={`auth-tab${mode === "register" ? " is-active" : ""}`}
              aria-current={mode === "register" ? "page" : undefined}
            >
              สมัครสมาชิก
            </Link>
          </nav>

          <div className="auth-body">{children}</div>
        </section>

        <p className="auth-tagline">Lan Project · space ของนักพัฒนาและคนทั่วไป</p>
      </div>

      {stats && <AuthStory projects={showcase} stats={stats} mode={mode} />}
    </main>
  );
}
