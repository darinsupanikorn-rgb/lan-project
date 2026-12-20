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
  // cooldown ที่ส่งมากับ URL (วินาที) — จำกัดช่วงเพื่อไม่ให้ค่าปลอมแสดงข้อความแปลก ๆ
  const waitSec = Math.min(24 * 60 * 60, Math.max(0, Math.floor(Number(wait) || 0)));
  const googleHref = next
    ? `/api/auth/google?next=${encodeURIComponent(next)}`
    : "/api/auth/google";
  const githubHref = next
    ? `/api/auth/github?next=${encodeURIComponent(next)}`
    : "/api/auth/github";
  const ghEnabled = githubConfigured();
  return <main className="narrow auth-card">
    <h1 className="page-title">เข้าสู่ระบบ</h1>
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
    <form className="form" action={loginAction}>
      <input type="hidden" name="next" value={next ?? ""} />
      <label className="field">ชื่อผู้ใช้<input name="username" autoComplete="username" required /></label>
      <label className="field">รหัสผ่าน<PasswordInput name="password" autoComplete="current-password" required /></label>
      <PendingSubmit pendingLabel="กำลังเข้าสู่ระบบ…">เข้าสู่ระบบ</PendingSubmit>
    </form>
    <div className="auth-sep" aria-hidden="true"><span>หรือ</span></div>
    <a className="btn ghost auth-google" href={googleHref}>
      <GoogleIcon /> ดำเนินการต่อด้วย Google
    </a>
    {ghEnabled && (
      <a className="btn ghost auth-google auth-github" href={githubHref}>
        <GitHubIcon /> ดำเนินการต่อด้วย GitHub
      </a>
    )}
    <p className="page-sub auth-forgot"><Link href="/forgot">ลืมรหัสผ่าน?</Link></p>
    <div className="auth-links">
      <span>ยังไม่มีบัญชี?</span>
      <Link className="btn ghost" href="/register">สมัครสมาชิก</Link>
      <Link className="btn ghost" href="/">กลับไปดูหน้าแรก</Link>
    </div>
    <p className="page-sub">บัญชีทดลองที่ยังไม่มีรหัสผ่าน กรุณาติดต่อผู้ดูแลเพื่อยืนยันเจ้าของบัญชี</p>
  </main>;
}
