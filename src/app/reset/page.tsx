import Link from "@/components/Link";
import { createHash } from "node:crypto";
import PasswordInput from "@/components/PasswordInput";
import { resetPasswordAction } from "@/app/actions";
import { db } from "@/lib/db";

export const metadata = { title: "ตั้งรหัสผ่านใหม่ — Lan Project" };

const ERRORS: Record<string, string> = {
  invalid: "ลิงก์ไม่ถูกต้องหรือหมดอายุแล้ว กรุณาขอลิงก์ใหม่",
  slow: "ทำรายการถี่เกินไป กรุณารอสักครู่แล้วลองใหม่",
  short: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  mismatch: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
  long: "รหัสผ่านยาวเกินไป",
};

export default async function ResetPage({ searchParams }: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token = "", error } = await searchParams;
  const wellFormed = /^[a-f0-9]{64}$/.test(token);

  let valid = false;
  if (wellFormed && !error) {
    const hash = createHash("sha256").update(token).digest("hex");
    const row = await db
      .prepare("SELECT id FROM users WHERE reset_token_hash = ? AND reset_expires_at > now()")
      .get<{ id: string }>(hash);
    valid = Boolean(row);
  } else if (wellFormed) {
    // กลับมาจากการส่งแบบฟอร์มผิดเงื่อนไข (short/mismatch/long) — token ยังอยู่ใน URL เดิม
    valid = true;
  }

  return <main className="narrow auth-card">
    <h1 className="page-title">ตั้งรหัสผ่านใหม่</h1>
    {error && ERRORS[error] && <p className="alert bad" role="alert">{ERRORS[error]}</p>}

    {valid ? (
      <form className="form" action={resetPasswordAction}>
        <input type="hidden" name="token" value={token} />
        <label className="field">รหัสผ่านใหม่
          <PasswordInput name="password" autoComplete="new-password" minLength={8} required />
          <span className="field-note">รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร และพิมพ์ให้ตรงกันทั้งสองช่อง</span>
        </label>
        <label className="field">ยืนยันรหัสผ่านใหม่
          <PasswordInput name="confirm" autoComplete="new-password" minLength={8} required />
        </label>
        <button className="btn primary" type="submit">ตั้งรหัสผ่านใหม่</button>
      </form>
    ) : (
      <p className="page-sub">
        ลิงก์สำหรับตั้งรหัสผ่านไม่ถูกต้องหรือหมดอายุ (มีอายุ 30 นาที) —{" "}
        <Link href="/forgot">ขอลิงก์ใหม่</Link>
      </p>
    )}

    <div className="auth-links">
      <Link className="btn ghost" href="/login">กลับไปเข้าสู่ระบบ</Link>
    </div>
  </main>;
}
