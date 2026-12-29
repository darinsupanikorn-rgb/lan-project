"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import GoogleIcon from "@/components/GoogleIcon";
import GitHubIcon from "@/components/GitHubIcon";
import PasswordInput from "@/components/PasswordInput";
import PendingSubmit from "@/components/PendingSubmit";
import { ArrowRightIcon, LockIcon, MailIcon, UserIcon } from "@/components/AuthIcons";
import { registerAction, type RegisterFormState } from "@/app/actions";

const CONFLICT_MSG =
  "ไม่สามารถสมัครด้วยชื่อผู้ใช้หรืออีเมลนี้ได้ — ข้อมูลอาจถูกใช้งานแล้ว กรุณาตรวจสอบหรือเข้าสู่ระบบ";

const ERRORS: Record<string, string> = {
  taken: CONFLICT_MSG,
  short: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  mismatch: "รหัสผ่านทั้งสองช่องไม่ตรงกัน",
  invalid: "ชื่อผู้ใช้ต้องเป็น a-z, 0-9 หรือ _ ยาว 3–24 ตัว (ภาษาไทยหรือเว้นวรรคใช้ไม่ได้)",
  long: "รหัสผ่านยาวเกินไป",
  terms: "กรุณายอมรับเงื่อนไขการใช้งานก่อนสมัครสมาชิก",
  email: "รูปแบบอีเมลไม่ถูกต้อง",
  emailTaken: CONFLICT_MSG,
  slow: "สมัครถี่เกินไป (ชื่อผู้ใช้ อีเมล หรือเครือข่ายนี้) — กรุณารอสักครู่แล้วลองใหม่",
};

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

function withNext(base: string, next?: string) {
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

export default function RegisterForm({ githubHref, next }: { githubHref?: string | null; next?: string } = {}) {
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

  const passwordError = passwordLive ? "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร" : clientErrors.password;
  const confirmError = confirmLive ? "รหัสผ่านสองช่องยังไม่ตรงกัน" : clientErrors.confirm;

  return (
    <>
      {state?.error && ERRORS[state.error] && (
        <p className="alert bad" role="alert">{ERRORS[state.error]}</p>
      )}

      <form className="form auth-form" action={formAction} onSubmit={handleSubmit}>
        <div className="field">
          <label className="field-label" htmlFor="reg-username">ชื่อผู้ใช้</label>
          <div className="auth-input">
            <UserIcon />
            <input
              id="reg-username"
              name="username"
              autoComplete="username"
              placeholder="ชื่อผู้ใช้ของคุณ"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={usernameLive || undefined}
              aria-describedby={usernameLive ? "reg-username-error" : "reg-username-note"}
            />
          </div>
          {usernameLive
            ? <span className="field-error" id="reg-username-error">ชื่อผู้ใช้นี้ใช้ไม่ได้ — เหลือเฉพาะ a-z, 0-9, _ (3–24 ตัว)</span>
            : <span className="field-note" id="reg-username-note">ตัวพิมพ์เล็ก a-z, ตัวเลข, _ ยาว 3-24 ตัว</span>}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reg-password">รหัสผ่าน</label>
          <div className="auth-input auth-input-eye">
            <LockIcon />
            <PasswordInput
              id="reg-password"
              name="password"
              autoComplete="new-password"
              placeholder="อย่างน้อย 8 ตัว"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(passwordError) || undefined}
              aria-describedby={passwordError ? "reg-password-error" : "reg-password-note"}
            />
          </div>
          {passwordError
            ? <span className="field-error" id="reg-password-error">{passwordError}</span>
            : <span className="field-note" id="reg-password-note">รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร และพิมพ์ให้ตรงกันทั้งสองช่อง</span>}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reg-confirm">ยืนยันรหัสผ่าน</label>
          <div className="auth-input auth-input-eye">
            <LockIcon />
            <PasswordInput
              id="reg-confirm"
              name="confirm"
              autoComplete="new-password"
              placeholder="พิมพ์อีกครั้ง"
              minLength={8}
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-invalid={Boolean(confirmError) || undefined}
              aria-describedby={confirmError ? "reg-confirm-error" : undefined}
            />
          </div>
          {confirmError && <span className="field-error" id="reg-confirm-error">{confirmError}</span>}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="reg-email">อีเมล (ไม่บังคับ)</label>
          <div className="auth-input">
            <MailIcon />
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby="reg-email-note"
            />
          </div>
          <span className="field-note" id="reg-email-note">ใช้สำหรับรับลิงก์ตั้งรหัสผ่านใหม่ และเข้าสู่ระบบด้วย Google</span>
        </div>

        <label className="check-line">
          <input type="checkbox" name="terms" required />
          <span>
            ยอมรับ<Link href="/terms" target="_blank" rel="noopener noreferrer">เงื่อนไขการใช้งาน</Link>
          </span>
        </label>

        <PendingSubmit className="btn auth-submit" pendingLabel="กำลังสมัคร…">
          สมัครสมาชิก
          <span className="auth-arrow"><ArrowRightIcon /></span>
        </PendingSubmit>
      </form>

      <div className="auth-sep" aria-hidden="true"><span>หรือ</span></div>

      <div className="auth-socials">
        <a className="btn auth-social-main" href={withNext("/api/auth/google", next)}>
          <GoogleIcon /> ดำเนินการต่อด้วย Google
        </a>
        {githubHref && (
          <a className="btn auth-social-main auth-github" href={withNext(githubHref, next)}>
            <GitHubIcon /> ดำเนินการต่อด้วย GitHub
          </a>
        )}
      </div>

      <div className="auth-links">
        <span>มีบัญชีอยู่แล้ว?</span>
        <Link href={withNext("/login", next)}>เข้าสู่ระบบ</Link>
        <span aria-hidden="true">·</span>
        <Link href="/">กลับไปดูหน้าแรก</Link>
      </div>
    </>
  );
}
