import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Anuphan,
  IBM_Plex_Sans_Thai,
  IBM_Plex_Sans_Thai_Looped,
  Krub,
  Mitr,
  Noto_Sans_Thai,
  Prompt,
  Sarabun,
} from "next/font/google";

export const metadata: Metadata = {
  title: "เทียบฟอนต์ตัวเล็ก — Lan Project",
};

const krub = Krub({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600"],
  variable: "--sf-krub",
  display: "swap",
});
const plexLoop = IBM_Plex_Sans_Thai_Looped({
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
  variable: "--sf-plexloop",
  display: "swap",
});
const plex = IBM_Plex_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
  variable: "--sf-plex",
  display: "swap",
});
const noto = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
  variable: "--sf-noto",
  display: "swap",
});
const prompt = Prompt({
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
  variable: "--sf-prompt",
  display: "swap",
});
const sarabun = Sarabun({
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
  variable: "--sf-sarabun",
  display: "swap",
});
const mitr = Mitr({
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
  variable: "--sf-mitr",
  display: "swap",
});
const anuphan = Anuphan({
  subsets: ["thai", "latin"],
  weight: ["400", "500"],
  variable: "--sf-anuphan",
  display: "swap",
});

const allVars = [
  krub.variable,
  plexLoop.variable,
  plex.variable,
  noto.variable,
  prompt.variable,
  sarabun.variable,
  mitr.variable,
  anuphan.variable,
].join(" ");

type SmallFont = {
  no: string;
  name: string;
  note: string;
  cssVar: string;
};

const smallFonts: SmallFont[] = [
  {
    no: "A",
    name: "Krub",
    note: "กลม นุ่ม เป็นมิตร — ใช้อยู่ตอนนี้",
    cssVar: "var(--sf-krub)",
  },
  {
    no: "B",
    name: "IBM Plex Sans Thai Looped",
    note: "มีหัว ครบสูตร อ่านสบาย",
    cssVar: "var(--sf-plexloop)",
  },
  {
    no: "C",
    name: "IBM Plex Sans Thai",
    note: "ไม่มีหัว คลีน เป็นกลาง",
    cssVar: "var(--sf-plex)",
  },
  {
    no: "D",
    name: "Noto Sans Thai",
    note: "กลาง ๆ อ่านง่ายที่สุด",
    cssVar: "var(--sf-noto)",
  },
  {
    no: "E",
    name: "Prompt",
    note: "เรขาคณิต เบา โปร่ง",
    cssVar: "var(--sf-prompt)",
  },
  {
    no: "F",
    name: "Sarabun",
    note: "ทางการ อ่านเร็ว",
    cssVar: "var(--sf-sarabun)",
  },
  {
    no: "G",
    name: "Mitr",
    note: "ตัวเดียวกับหัวข้อ — กลมทั้งหน้า",
    cssVar: "var(--sf-mitr)",
  },
  {
    no: "H",
    name: "Anuphan",
    note: "โมเดิร์น กึ่งแคบ",
    cssVar: "var(--sf-anuphan)",
  },
];

export default function FontTestPage() {
  // หน้าทดลองฟอนต์มีไว้ตอนพัฒนาเท่านั้น — production ต้องเป็น 404
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className={`font-test ${allVars}`}>
      <header className="ft-head">
        <h1>เทียบฟอนต์ตัวเล็ก</h1>
        <p>
          ทุกบรรทัดข้างล่างใช้ <strong>ขนาดจริง</strong> ที่ใช้ในเว็บ —
          ดูแล้วบอกผม <strong>ตัวอักษร</strong> ที่ชอบ (A–H)
        </p>
      </header>

      {smallFonts.map((f) => (
        <section className="ft-sec" key={f.no}>
          <div className="ft-bar">
            <span className="ft-no">{f.no}</span>
            <span className="ft-name" style={{ fontFamily: f.cssVar }}>
              {f.name}
            </span>
            <span className="ft-note">{f.note}</span>
          </div>

          <div className="ft-small" style={{ fontFamily: f.cssVar }}>
            <div className="ft-sf-side">
              <div className="ft-sf-label">บัญชี</div>
              <div className="ft-sf-item">โปรไฟล์ของฉัน</div>
              <div className="ft-sf-item">ผลงานของฉัน</div>
              <div className="ft-sf-item">บันทึกไว้</div>
              <div className="ft-sf-item">การแจ้งเตือน</div>
              <div className="ft-sf-label">จัดการ</div>
              <div className="ft-sf-item">ลงโปรเจค</div>
            </div>

            <div className="ft-sf-main">
              <span className="ft-cat" style={{ fontFamily: f.cssVar }}>
                การศึกษา
              </span>
              <h3 style={{ fontFamily: "var(--font-display)" }}>ติวเตอร์ AI</h3>
              <p className="ft-what" style={{ fontFamily: f.cssVar }}>
                อัปไฟล์เรียน แล้วให้ AI ออกข้อสอบให้ทบทวน
              </p>
              <div className="ft-foot" style={{ fontFamily: f.cssVar }}>
                <span>นภัส · @naphat</span>
                <span>♥ 1.2k</span>
              </div>
              <p className="ft-para" style={{ fontFamily: f.cssVar }}>
                คนทั่วไปไม่ได้อยากหา “โปรเจค” — เขาอยากแก้ “ปัญหา” พิมพ์ว่าต้องติวสอบ
                แล้วเจอเครื่องมือที่ใช้ได้ทันที โดยไม่ต้องรู้จัก GitHub
              </p>
            </div>
          </div>
        </section>
      ))}
    </main>
  );
}
