import Link from "next/link";
import { redirect } from "next/navigation";
import Avatar from "@/components/Avatar";
import { loginAction } from "@/app/actions";
import { listUsers } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; banned?: string }>;
}) {
  const me = await getCurrentUser();
  if (me) redirect("/");

  const { next, banned } = await searchParams;
  const users = await listUsers(10);

  return (
    <main className="narrow">
      <h1 className="page-title">เข้าสู่ระบบ</h1>
      {banned && (
        <div className="alert bad">
          บัญชีนี้ถูกระงับการใช้งานชั่วคราว (คะแนนความประพฤติต่ำกว่า 50) — ติดต่อทีมงานได้ที่หน้าช่วยเหลือ
        </div>
      )}

      <p className="page-sub">
        เวอร์ชันนี้ยังไม่มีระบบอีเมล — เลือกบัญชีทดลองเพื่อเข้าใช้งาน (ข้อมูลจริงถูกบันทึกในเครื่องคุณ)
      </p>

      <div className="login-list">
        {users.map((u) => (
          <form action={loginAction} key={u.id}>
            <input type="hidden" name="userId" value={u.id} />
            {next ? <input type="hidden" name="next" value={next} /> : null}
            <button className="login-row" type="submit">
              <Avatar user={u} />
              <span className="login-meta">
                <span className="login-name">{u.name}</span>
                <span className="login-handle">
                  @{u.username} · {u.projects} ผลงาน
                </span>
              </span>
              <span className="login-go">→</span>
            </button>
          </form>
        ))}
      </div>

      <p className="page-sub" style={{ marginTop: 18 }}>
        หรือ <Link href="/">กลับไปดูหน้าแรก</Link>
      </p>
    </main>
  );
}
