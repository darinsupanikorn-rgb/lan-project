import Link from "@/components/Link";
import { forgotPasswordAction } from "@/app/actions";

export const metadata = { title: "ลืมรหัสผ่าน — Lan Project" };

export default async function ForgotPage({ searchParams }: {
  searchParams: Promise<{ sent?: string }>;
}) {
  const { sent } = await searchParams;
  return <main className="narrow auth-card">
    <h1 className="page-title">ลืมรหัสผ่าน?</h1>
    <p className="page-sub">กรอกอีเมลที่ใช้สมัครสมาชิก เราจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ให้ทางอีเมล</p>
    {sent && (
      <p className="alert ok" role="status">
        หากอีเมลนี้ลงทะเบียนไว้ คุณจะได้รับอีเมลพร้อมลิงก์สำหรับตั้งรหัสผ่านใหม่ (ลิงก์หมดอายุใน 30 นาที)
      </p>
    )}
    <p className="page-sub">
      ไม่ได้รับอีเมล? ขอลิงก์ใหม่ได้ทุก 15 นาที และลิงก์เดิมยังใช้ได้จนหมดอายุ 30 นาที
    </p>
    <form className="form" action={forgotPasswordAction}>
      <label className="field">อีเมล<input name="email" type="email" autoComplete="email" required placeholder="you@email.com" /></label>
      <button className="btn primary" type="submit">ส่งลิงก์รีเซ็ตรหัสผ่าน</button>
    </form>
    <div className="auth-links">
      <Link className="btn ghost" href="/login">กลับไปเข้าสู่ระบบ</Link>
      <Link className="btn ghost" href="/">กลับไปดูหน้าแรก</Link>
    </div>
  </main>;
}
