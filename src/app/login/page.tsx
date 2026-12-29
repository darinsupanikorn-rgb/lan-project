import Link from "@/components/Link";
import AuthFrame from "@/components/AuthFrame";
import { ArrowRightIcon, LockIcon, UserIcon } from "@/components/AuthIcons";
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

  return <AuthFrame
    mode="login"
    title="ยินดีต้อนรับกลับ"
    subtitle="ไม่มีบัญชีก็ใช้ลานได้ เข้าสู่ระบบเมื่ออยากลงแอปหรือคุยกับคนอื่น"
    next={next}
  >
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
    {changed && <p className="alert ok" role="status">เปลี่ยนรหัสผ่านแล้ว กรุณาเข้าสู่ระบบอีกครั้ง</p>}

    <form className="form auth-form" action={loginAction}>
      <input type="hidden" name="next" value={next ?? ""} />

      <div className="field">
        <label className="field-label" htmlFor="login-username">ชื่อผู้ใช้</label>
        <div className="auth-input">
          <UserIcon />
          <input id="login-username" name="username" autoComplete="username" placeholder="ชื่อผู้ใช้ของคุณ" required />
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="login-password">รหัสผ่าน</label>
        <div className="auth-input auth-input-eye">
          <LockIcon />
          <PasswordInput id="login-password" name="password" autoComplete="current-password" placeholder="รหัสผ่าน" required />
        </div>
        <div className="auth-forgot-row">
          <Link href="/forgot">ลืมรหัสผ่าน?</Link>
        </div>
      </div>

      <PendingSubmit className="btn auth-submit" pendingLabel="กำลังเข้าสู่ระบบ…">
        เข้าสู่ระบบ
        <span className="auth-arrow"><ArrowRightIcon /></span>
      </PendingSubmit>
    </form>

    <div className="auth-sep" aria-hidden="true"><span>หรือ</span></div>

    <div className="auth-socials">
      <a className="btn auth-social-main" href={googleHref}>
        <GoogleIcon /> ดำเนินการต่อด้วย Google
      </a>
      {ghEnabled && (
        <a className="btn auth-social-main auth-github" href={githubHref}>
          <GitHubIcon /> ดำเนินการต่อด้วย GitHub
        </a>
      )}
    </div>

    <p className="auth-note">บัญชีทดลองที่ยังไม่มีรหัสผ่าน กรุณาติดต่อผู้ดูแลเพื่อยืนยันเจ้าของบัญชี</p>
    <Link href="/" className="auth-back-home">ใช้ต่อโดยไม่เข้าสู่ระบบ</Link>
  </AuthFrame>;
}
