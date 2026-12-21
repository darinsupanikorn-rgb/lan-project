import Link from "next/link";
import GoogleIcon from "@/components/GoogleIcon";
import GitHubIcon from "@/components/GitHubIcon";
import PasswordInput from "@/components/PasswordInput";
import PendingSubmit from "@/components/PendingSubmit";
import { loginAction } from "@/app/actions";
import { formatWait } from "@/lib/rate-limit";
import { githubConfigured } from "@/lib/github-oauth";

export const metadata = { title: "เข้าสู่ระบบ — Lan Project" };

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string; changed?: string; wait?: string }>;
}) {
  const { next, error, changed, wait } = await searchParams;
  // cooldown ที่ส่งมากับ URL (วินาที) — จำกัดช่วงเพื่อไม่ให้ค่าลอมแสดงข้อความแปลก ๆ
  const waitSec = Math.min(24 * 60 * 60, Math.max(0, Math.floor(Number(wait) || 0)));
  const googleHref = next
    ? `/api/auth/google?next=${encodeURIComponent(next)}`
    : "/api/auth/google";
  const githubHref = next
    ? `/api/auth/github?next=${encodeURIComponent(next)}`
    : "/api/auth/github";
  const ghEnabled = githubConfigured();

  return <main className="narrow auth-card auth-login auth-compact">
    <h1 className="auth-title">เข้าสู่ระบบ</h1>

    {error === "locked" ? (
      <p className="alert bad" role="alert">
        ลองเข้าสู่ระบบผิดหลายครั้งเกินไป
        {waitSec > 0 ? ` — กรุณารออีก ${formatWait(waitSec)} แล้วลองใหม่` : " — กรุณารอสักครู่แล้วลองใหม่"}
      </p>
    ) : error === "google" ? (
      <p className="alert bad" role="alert">ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่อีกครั้ง</p>
    ) : error === "github" ? (
      <p className="alert bad" role="alert">ไม่สามารถเข้าสู่ระบบด้วย GitHub ได้ กรุณาลองใหม่อีกครั้ง</p>
    ) : (
      error && <p className="alert bad" role="alert">ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังเข้าใช้งานไม่ได้</p>
    )}
    {changed && <p role="status">เปลี่ยนรหัสผ่านแล้ว กรุณาเข้าสู่ระบบอีกครั้ง</p>}

    <div className="auth-socials">
      <a className="btn primary auth-social-main" href={googleHref}>
        <GoogleIcon /> ดำเนินการต่อด้วย Google <span className="auth-arrow" aria-hidden="true">→</span>
      </a>
      {ghEnabled && (
        <a className="btn ghost auth-social-main auth-github" href={githubHref}>
          <GitHubIcon /> ดำเนินการต่อด้วย GitHub
        </a>
      )}
    </div>

    <p className="auth-reg-line">
      ยังไม่มีบัญชี? <Link href="/register">สมัครสมาชิก</Link>
    </p>

    <div className="auth-sep" aria-hidden="true"><span>หรือ</span></div>

    <div className="auth-inner">
      <div className="auth-inner-head">
        <b>บัญชี Lan Project</b>
        <span>ใช้ชื่อผู้ใช้และรหัสผ่าน หรือบัญชี Google / GitHub ที่ผูกไว้</span>
      </div>

      <form className="form auth-form" action={loginAction}>
        <input type="hidden" name="next" value={next ?? ""} />
        <div className="field">
          <label className="field-label" htmlFor="login-username">ชื่อผู้ใช้</label>
          <div className="auth-input">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
            </svg>
            <input id="login-username" name="username" autoComplete="username" placeholder="ชื่อผู้ใช้ของคุณ" required />
          </div>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="login-password">รหัสผ่าน</label>
          <div className="auth-input auth-input-eye">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
              <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
            </svg>
            <PasswordInput id="login-password" name="password" autoComplete="current-password" placeholder="รหัสผ่าน" required />
          </div>
          <div className="auth-forgot-row">
            <Link href="/forgot">ลืมรหัสผ่าน?</Link>
          </div>
        </div>
        <PendingSubmit className="btn primary auth-submit" pendingLabel="กำลังเข้าสู่ระบบ…">เข้าสู่ระบบ</PendingSubmit>
      </form>
    </div>

    <p className="auth-note">บัญชีทดลองที่ยังไม่มีรหัสผ่าน กรุณาติดต่อผู้ดูแลเพื่อยืนยันเจ้าของบัญชี</p>
    <Link href="/" className="auth-back-home">← กลับหน้าแรก</Link>
  </main>;
}
