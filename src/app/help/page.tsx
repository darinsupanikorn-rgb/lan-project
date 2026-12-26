import Link from "next/link";
import Mascot from "@/components/Mascot";

export const metadata = { title: "ช่วยเหลือ — Lan Project" };

export default function HelpPage() {
  return (
    <main className="narrow help-page">
      <div className="help-hero">
        <div className="help-hero-text">
          <h1 className="page-title">เริ่มใช้ Lan Project</h1>
          <p className="page-sub">
            คู่มือสั้น ๆ สำหรับครั้งแรก — ดูรอบเดียวก็ใช้เป็น
          </p>
          <Link className="btn primary" href="/?tour=1">
            เปิดทัวร์นำทางอีกครั้ง
          </Link>
        </div>
        <div className="help-hero-mascots" aria-hidden="true">
          <Mascot kind="girl" size={92} />
          <Mascot kind="boy" size={92} />
        </div>
      </div>

      <section className="help-section">
        <Mascot kind="girl" size={64} className="help-section-mascot" />
        <div>
          <h2>สำหรับคนที่มาดูแอป</h2>
          <ul>
            <li><strong>ค้นด้วยปัญหา</strong> — พิมพ์สิ่งที่อยากแก้ เช่น “ต้องติวสอบ” ไม่ต้องรู้ชื่อแอป</li>
            <li><strong>ลองเล่นมินิเกม</strong> — เปิดได้จากเมนู “เกม” ไม่ต้องเข้าสู่ระบบ</li>
            <li><strong>บันทึกของโปรด</strong> — กดบันทึกโปรเจคไว้เปิดดูทีหลังที่หน้า “บันทึก”</li>
            <li><strong>คุยกับนักพัฒนา</strong> — เข้าหน้าโปรไฟล์ของเขาแล้วกดแชท (ต้องเข้าสู่ระบบ)</li>
          </ul>
        </div>
      </section>

      <section className="help-section">
        <Mascot kind="boy" size={64} className="help-section-mascot" />
        <div>
          <h2>สำหรับนักพัฒนา</h2>
          <ul>
            <li><strong>สมัคร / เข้าสู่ระบบ</strong> — ใช้อีเมล + รหัสผ่าน หรือกด “ดำเนินการต่อด้วย Google”</li>
            <li><strong>ลงโปรเจค</strong> — ไปที่โปรไฟล์ของคุณ → กด “＋ ลงโปรเจค”</li>
            <li><strong>จัดการโปรเจค</strong> — แก้ไขหรือลบได้จากหน้าโปรเจคของคุณเอง</li>
            <li><strong>สร้างผู้ติดตาม</strong> — ตอบคอมเมนต์และอัปเดตโปรเจคอยู่เสมอ</li>
          </ul>
        </div>
      </section>

      <h2 className="help-faq-title">คำถามที่เจอบ่อย</h2>
      <div className="faq">
        <div className="faq-item" id="forgot-password">
          <h3>ลืมรหัสผ่าน?</h3>
          <p>
            ไปที่หน้า <Link href="/forgot">ลืมรหัสผ่าน</Link> กรอกอีเมลที่ใช้สมัคร
            แล้วรับลิงก์ตั้งรหัสผ่านใหม่ทางอีเมล (ลิงก์หมดอายุใน 30 นาที)
            ถ้าบัญชีไม่มีอีเมล กรุณาติดต่อผู้ดูแลระบบเพื่อยืนยันเจ้าของบัญชี
          </p>
        </div>
        <div className="faq-item">
          <h3>เข้าสู่ระบบด้วย Google ยังไง</h3>
          <p>
            กดปุ่ม “ดำเนินการต่อด้วย Google” ที่หน้าเข้าสู่ระบบหรือสมัครสมาชิก
            ถ้าอีเมล Google ตรงกับบัญชีเดิม ระบบจะเข้าบัญชีนั้นให้
            ถ้ายังไม่มีบัญชี จะสร้างให้อัตโนมัติจากอีเมลที่ยืนยันแล้ว
          </p>
        </div>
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
            เวอร์ชันพัฒนา/demo นี้เก็บข้อมูลบัญชีและโปรเจคไว้บนเซิร์ฟเวอร์ของ Lan Project
            อย่าใช้รหัสผ่านจริงที่สำคัญกับบัญชีอื่นในระบบนี้
          </p>
        </div>
        <div className="faq-item">
          <h3>เจอเนื้อหาไม่เหมาะสม</h3>
          <p>กด “รายงานโปรเจคนี้” ที่หน้าโปรเจค — ทีมงานจะตรวจสอบ</p>
        </div>
        <div className="faq-item">
          <h3>อยากแนะนำหรือแจ้งปัญหาเว็บ</h3>
          <p>
            ไปที่หน้า <Link href="/feedback">ส่งความคิดเห็น</Link> — ส่งได้ไม่ต้องเข้าสู่ระบบ
          </p>
        </div>
      </div>
    </main>
  );
}
