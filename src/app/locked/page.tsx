import Link from "@/components/Link";

export const metadata = {
  title: "หน้านี้ปิดชั่วคราว — Lan Project",
  robots: { index: false },
};

export default function LockedPage() {
  return (
    <main className="narrow" style={{ paddingTop: 72 }}>
      <h1 className="page-title">หน้านี้ปิดชั่วคราว</h1>
      <p className="page-sub">
        ขณะนี้ Lan Project เปิดให้ชมแบบเดโมเฉพาะหน้าแรกและหน้าที่เข้าถึงได้จากหน้าแรก
        (การ์ดโปรเจค ข่าว และมินิเกม) หน้าอื่น — เช่น เข้าสู่ระบบ สมัครสมาชิก ตั้งค่า แชท
        โปรไฟล์ หรือไฟล์เดโม — ถูกปิดไว้ชั่วคราวเพื่อป้องกันการคัดลอกผลงาน
      </p>
      <Link className="btn primary" href="/">
        กลับไปหน้าแรก
      </Link>
    </main>
  );
}
