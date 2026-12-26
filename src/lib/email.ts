/**
 * ศูนย์กลางการส่งอีเมลผ่าน Resend
 * - ไม่มี RESEND_API_KEY → ข้ามอย่างปลอดภัย (log) คืน false ไม่ throw
 * - ผู้ให้บริการล่ม/เน็ตเวิร์กพัง → log แล้วคืน false ไม่ throw
 */

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** ผู้ส่ง; default = RESET_FROM_EMAIL ?? onboarding@resend.dev */
  from?: string;
};

export function resendConfigured(): boolean {
  return (process.env.RESEND_API_KEY ?? "").trim() !== "";
}

export function defaultFromEmail(): string {
  return (
    (process.env.RESET_FROM_EMAIL ?? "").trim() || "onboarding@resend.dev"
  );
}

export async function sendEmail(msg: EmailMessage): Promise<boolean> {
  const key = (process.env.RESEND_API_KEY ?? "").trim();
  if (!key) {
    console.warn(`email skipped (no RESEND_API_KEY): ${msg.subject}`);
    return false;
  }

  const from = (msg.from ?? "").trim() || defaultFromEmail();

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.text,
        ...(msg.html ? { html: msg.html } : {}),
      }),
    });
    if (!res.ok) {
      console.warn(`email failed: status ${res.status} subject="${msg.subject}"`);
      return false;
    }
    return true;
  } catch {
    console.warn(`email failed: network error subject="${msg.subject}"`);
    return false;
  }
}
