import Link from "next/link";
import AuthShowcase from "@/components/AuthShowcase";
import { listProjects, type ProjectView } from "@/lib/queries";

/** โปรเจคสำหรับสไลด์ข้างฟอร์ม — ถ้าดึงไม่ได้ก็แค่ไม่โชว์สไลด์ หน้าเข้าสู่ระบบต้องใช้ได้เสมอ */
async function showcaseProjects(): Promise<ProjectView[]> {
  try {
    return await listProjects({ order: "popular", limit: 6, maxPerAuthor: 1, qualityGate: "hero" });
  } catch {
    return [];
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
  const showcase = await showcaseProjects();
  return (
    <main className={`auth-v2${showcase.length ? " has-showcase" : ""}`}>
      <div className="auth-stage">
        <section className="auth-panel" aria-labelledby="auth-heading">
          <div className="auth-logo" aria-hidden="true">
            <img className="wm wm-l" src="/lan-wordmark.png" alt="" />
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

      <AuthShowcase projects={showcase} />
    </main>
  );
}
