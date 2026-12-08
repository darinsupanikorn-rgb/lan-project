export const metadata = { title: "ช่วยเหลือ — Lan Project" };

export default function HelpPage() {
  return (
    <main className="narrow">
      <h1 className="page-title">ช่วยเหลือ</h1>
      <p className="page-sub">คำถามที่เจอบ่อย</p>

      <div className="faq">
        <div className="faq-item">
          <h3>ลงโปรเจคยังไง</h3>
          <p>เข้าสู่ระบบ → ไปที่โปรไฟล์ของคุณ → กด “＋ ลงโปรเจค”</p>
        </div>
        <div className="faq-item">
          <h3>ค้นด้วย “ปัญหา” ต่างจากค้นด้วยชื่อยังไง</h3>
          <p>
            เราค้นจากชื่อ, คำอธิบาย, และ “แก้ปัญหาอะไร” พร้อมกัน — พิมพ์ว่า
            “ต้องติวสอบ” หรือ “จดบัญชี” ก็เจอได้ ไม่ต้องรู้ชื่อโปรเจค
          </p>
        </div>
        <div className="faq-item">
          <h3>ลบโปรเจคของตัวเอง</h3>
          <p>เข้าโปรไฟล์ → เลือกโปรเจค → ลบ (จะหายจากระบบทันที)</p>
        </div>
        <div className="faq-item">
          <h3>ข้อมูลเก็บไว้ที่ไหน</h3>
          <p>
            เวอร์ชันนี้เก็บในฐานข้อมูล SQLite บนเครื่องของคุณเอง — ไม่ได้ส่งออกไปที่ไหน
          </p>
        </div>
        <div className="faq-item">
          <h3>เจอเนื้อหาไม่เหมาะสม</h3>
          <p>กด “รายงานโปรเจคนี้” ที่หน้าโปรเจค — ทีมงานจะตรวจสอบ</p>
        </div>
      </div>
    </main>
  );
}
