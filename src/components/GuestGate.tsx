import Link from "@/components/Link";

/** หน้าที่ผูกกับบัญชี: บอกว่าทำอะไรได้ แทนการเด้งไปหน้าเข้าสู่ระบบ */
export default function GuestGate({ title, text, next }: { title: string; text: string; next: string }) {
  const q = `?next=${encodeURIComponent(next)}`;
  return (
    <main className="narrow gg">
      <h1>{title}</h1>
      <p>{text}</p>
      <div className="gg-go">
        <Link className="btn primary" href={`/login${q}`}>
          เข้าสู่ระบบ
        </Link>
        <Link className="btn soft" href={`/register${q}`}>
          สมัครสมาชิก
        </Link>
      </div>
      <Link className="gg-skip" href="/">
        ดูลานต่อโดยไม่เข้าสู่ระบบ
      </Link>
    </main>
  );
}
