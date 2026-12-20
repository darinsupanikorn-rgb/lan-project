"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import GoogleIcon from "@/components/GoogleIcon";
import GitHubIcon from "@/components/GitHubIcon";
import PasswordInput from "@/components/PasswordInput";
import PendingSubmit from "@/components/PendingSubmit";
import { registerAction, type RegisterFormState } from "@/app/actions";

const ERRORS: Record<string, string> = {
  taken: "ชื่อผู้ใช้นี้ถูกใช้แล้ว",
  short: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  mismatch: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
  invalid: "ชื่อผู้ใช้ต้องเป็น a-z, 0-9 หรือ _ ยาว 3–24 ตัว (ภาษาไทยหรือเว้นวรรคใช้ไม่ได้)",
  long: "รหัสผ่านยาวเกินไป",
  terms: "กรุณายอมรับเงื่อนไขการใช้งานก่อนสมัครสมาชิก",
  email: "รูปแบบอีเมลไม่ถูกต้อง",
  emailRequired: "กรุณากรอกอีเมล",
  emailTaken: "อีเมลนี้ถูกใช้กับบัญชีอื่นแล้ว",
  slow: "สมัครถี่เกินไป (ชื่อผู้ใช้ อีเมล หรือเครือข่ายนี้) — กรุณารอสักครู่แล้วลองใหม่",
};

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export default function RegisterForm({ githubHref }: { githubHref?: string | null } = {}) {
  const [state, formAction] = useActionState<RegisterFormState, FormData>(registerAction, null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});

  // ตรวจสด ๆ ระหว่างพิมพ์ — บอกก่อนกดส่ง ไม่ต้องรอ error จากเซิร์ฟเวอร์
  const usernameLive = username.trim() !== "" && !USERNAME_RE.test(username.trim().toLowerCase());
  const passwordLive = password !== "" && password.length < 8;
  const confirmLive = confirm !== "" && confirm !== password;

  const [syncedValues, setSyncedValues] = useState<{ username: string; email: string } | undefined>(undefined);
  if (state?.values && state.values !== syncedValues) {
    setSyncedValues(state.values);
    setUsername(state.values.username);
    setEmail(state.values.email);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password") ?? "");
    const confirm = String(fd.get("confirm") ?? "");
    const errs: Record<string, string> = {};
    if (password.length < 8) errs.password = ERRORS.short;
    else if (password !== confirm) errs.confirm = ERRORS.mismatch;
    if (Object.keys(errs).length > 0) {
      e.preventDefault();
      setClientErrors(errs);
      return;
    }
    setClientErrors({});
  }

  return (
    <>
      {state?.error && ERRORS[state.error] && (
        <p className="alert bad" role="alert">{ERRORS[state.error]}</p>
      )}

      <form className="form" action={formAction} onSubmit={handleSubmit}>
        <label className="field">ชื่อผู้ใช้
          <input name="username" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} aria-invalid={usernameLive || undefined} />
          <span className="field-note">ตัวพิมพ์เล็ก a-z, ตัวเลข, _ ยาว 3-24 ตัว</span>
          {usernameLive && <span className="field-error">ชื่อผู้ใช้นี้ใช้ไม่ได้ — เหลือเฉพาะ a-z, 0-9, _ (3–24 ตัว)</span>}
        </label>
        <label className="field">รหัสผ่าน
          <PasswordInput name="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="field-note">รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร และพิมพ์ให้ตรงกันทั้งสองช่อง</span>
          {passwordLive && <span className="field-error">รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร</span>}
          {clientErrors.password && <span className="field-error">{clientErrors.password}</span>}
        </label>
        <label className="field">ยืนยันรหัสผ่าน
          <PasswordInput name="confirm" autoComplete="new-password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {confirmLive && <span className="field-error">รหัสผ่านสองช่องยังไม่ตรงกัน</span>}
          {clientErrors.confirm && <span className="field-error">{clientErrors.confirm}</span>}
        </label>
        <label className="field">อีเมล
          <input name="email" type="email" autoComplete="email" placeholder="you@email.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <span className="field-note">ใช้สำหรับรับลิงก์ตั้งรหัสผ่านใหม่ และเข้าสู่ระบบด้วย Google</span>
        </label>
        <label className="check-line">
          <input type="checkbox" name="terms" required />
          <span>
            ยอมรับ<Link href="/terms" target="_blank" rel="noopener noreferrer">เงื่อนไขการใช้งาน</Link>
          </span>
        </label>
        <PendingSubmit pendingLabel="กำลังสมัคร…">สมัครสมาชิก</PendingSubmit>
      </form>

      <div className="auth-sep" aria-hidden="true"><span>หรือ</span></div>
      <a className="btn ghost auth-google" href="/api/auth/google">
        <GoogleIcon /> ดำเนินการต่อด้วย Google
      </a>
      {githubHref && (
        <a className="btn ghost auth-google auth-github" href={githubHref}>
          <GitHubIcon /> ดำเนินการต่อด้วย GitHub
        </a>
      )}

      <div className="auth-links">
        <span>มีบัญชีอยู่แล้ว?</span>
        <Link className="btn ghost" href="/login">เข้าสู่ระบบ</Link>
        <Link className="btn ghost" href="/">กลับไปดูหน้าแรก</Link>
      </div>
    </>
  );
}
