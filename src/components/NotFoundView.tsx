import Link from "@/components/Link";

export default function NotFoundView({
  title = "ไม่พบหน้าที่คุณกำลังหา",
  description = "ลิงก์อาจถูกเปลี่ยน หรือสิ่งนี้ถูกลบไปแล้ว — ลองค้นหาสิ่งที่คุณต้องการแทน",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <main className="narrow notfound">
      <div className="nf-code">404</div>
      <h1 className="page-title">{title}</h1>
      <p className="page-sub">{description}</p>

      <form className="hero-search" action="/search" method="get">
        <span className="ico" aria-hidden="true">
          ⌕
        </span>
        <input name="q" placeholder="วันนี้มีปัญหาอะไร?" autoComplete="off" />
        <button className="btn primary" type="submit">
          ค้นหา
        </button>
      </form>

      <div className="nf-links">
        <Link className="btn primary" href="/">
          กลับหน้าแรก
        </Link>
        <Link className="btn" href="/chat">
          ไปหน้าแชท
        </Link>
      </div>
    </main>
  );
}
