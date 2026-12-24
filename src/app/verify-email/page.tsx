import Link from "next/link";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; status?: string }>;
}) {
  const { token, status } = await searchParams;

  // คลิกลิงก์จากอีเมล (/verify-email?token=...) → ส่งต่อไปยัง Route Handler เพื่อยืนยันแบบ atomic + single-use
  if (token) {
    redirect(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
  }

  const state = status ?? "invalid";

  return (
    <main className="narrow">
      <section className="panel auth-panel">
        <h1 className="page-title">ยืนยันอีเมล</h1>

        {state === "ok" && (
          <>
            <div className="alert ok">
              ยืนยันอีเมลเรียบร้อยแล้ว ข้อมูลอีเมลของบัญชีคุณได้รับการอัปเดตและพร้อมใช้งานทันที
            </div>
            <div className="form-actions">
              <Link className="btn primary" href="/settings#profile">
                ไปหน้าตั้งค่าโปรไฟล์
              </Link>
              <Link className="btn soft" href="/">
                กลับหน้าแรก
              </Link>
            </div>
          </>
        )}

        {state === "taken" && (
          <>
            <div className="alert bad">
              อีเมลนี้ได้รับการยืนยันกับบัญชีอื่นไปแล้ว หากต้องการใช้อีเมลอื่น กรุณากรอกใหม่ที่หน้าตั้งค่า
            </div>
            <div className="form-actions">
              <Link className="btn primary" href="/settings#profile">
                กลับไปหน้าตั้งค่า
              </Link>
              <Link className="btn soft" href="/">
                กลับหน้าแรก
              </Link>
            </div>
          </>
        )}

        {state === "slow" && (
          <>
            <div className="alert bad">
              มีการเปิดลิงก์ยืนยันถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง
            </div>
            <div className="form-actions">
              <Link className="btn soft" href="/settings#profile">
                ไปหน้าตั้งค่า
              </Link>
            </div>
          </>
        )}

        {state !== "ok" && state !== "taken" && state !== "slow" && (
          <>
            <div className="alert bad">
              ลิงก์ยืนยันอีเมลไม่ถูกต้อง หมดอายุแล้ว หรือถูกใช้งานไปแล้ว (ลิงก์ใช้ได้เพียงครั้งเดียว)
            </div>
            <p className="page-sub">
              คุณสามารถกดส่งลิงก์ยืนยันอีเมลฉบับใหม่ได้จากหน้าตั้งค่าโปรไฟล์
            </p>
            <div className="form-actions">
              <Link className="btn primary" href="/settings#profile">
                ส่งลิงก์ใหม่ที่หน้าตั้งค่า
              </Link>
              <Link className="btn soft" href="/login">
                เข้าสู่ระบบ
              </Link>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
