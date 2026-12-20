/** โปรเจคที่เล่นได้จริงในแอป (ไปที่ /play/<slug>) */

export const PLAYABLES: Record<string, { title: string; blurb: string }> = {
  "math-battle": {
    title: "Math Battle",
    blurb: "ตอบโจทย์คณิตให้ไว เก็บคอมโบ 60 วินาที",
  },
  "mystery-box-challenge": {
    title: "Mystery Box",
    blurb: "เปิดกล่องสุ่มโจทย์ ตอบถูกสะสมคะแนน ตอบผิดเสียหัวใจ",
  },
  "math-escape-room": {
    title: "Escape Room คณิต",
    blurb: "ไขปริศนาห้องละ 2 ข้อ ผ่านประตูให้ครบ 3 ห้อง",
  },
  "lie-detector-quiz": {
    title: "เครื่องจับคำโกหก",
    blurb: "แยกประโยคจริง–ปลอมให้ได้มากที่สุด",
  },
  "science-lab": {
    title: "Science Lab",
    blurb: "ผ่านด่านคำถามวิทยาศาสตร์ เก็บหัวใจให้ครบ",
  },
  "what-if-scenario": {
    title: "What if?",
    blurb: "เลือกทางในสถานการณ์สมมุติ ดูผลที่ตามมา",
  },
  "mini-restaurant": {
    title: "Mini Restaurant",
    blurb: "รับออเดอร์ คิดเงินลูกค้าให้ถูกและทันเวลา",
  },
  "guitar-fretboard-notes": {
    title: "โน้ตกีตาร์ทุกสาย",
    blurb: "ดูโน้ตทุกเฟรต ทายโน้ต และคอร์ดพื้นฐาน",
  },
  "periodic-table-3d": {
    title: "ตารางธาตุ 3D",
    blurb: "กดช่องธาตุ ดูโมเดลอะตอมหมุนได้และเทคนิคจำ",
  },
  "cell-3d-explorer": {
    title: "เซลล์ 3D",
    blurb: "กดดูส่วนประกอบเซลล์สัตว์/พืช พร้อมหน้าที่และเทคนิคจำ",
  },
  "study-planner": {
    title: "วางแผนการอ่านหนังสือ",
    blurb: "จัดตารางอ่านหนังสือ ตั้งเวลา ติ๊กเสร็จ",
  },
  "period-cycle-tracker": {
    title: "นับรอบประจำเดือน",
    blurb: "บันทึกรอบ ดูรอบถัดไป ช่วงไข่ตก บนปฏิทิน",
  },
  "collectible-trade-market": {
    title: "ตลาดของสะสม",
    blurb: "ลงประกาศ ซื้อ ขายของสะสมระหว่างผู้ใช้",
  },
  "gamer-community-hub": {
    title: "แก๊งเกมเมอร์",
    blurb: "ฟีดคอมมูนิตี้คนเล่นเกม โพสต์ ไลก์ คอมเมนต์",
  },
  "buffalo-monster-rpg": {
    title: "ควายปราบมอน",
    blurb: "ชนมอนสเตอร์ เก็บเลเวล แบบ turn-based",
  },
  "snake-simulator": {
    title: "งูซิมูเลเตอร์",
    blurb: "บังคับงูกินแอปเปิล อย่าชนขอบหรือตัวเอง",
  },
  "mock-exam-generator": {
    title: "ข้อสอบเสมือนจริง",
    blurb: "วางเนื้อหา สร้างข้อสอบเติมคำ แล้วทำข้อสอบ",
  },
  "rehearsal-room-booking": {
    title: "จองห้องซ้อม",
    blurb: "ดูตารางวงที่ใช้ห้องซ้อม ราคาต่อวง และจองช่องว่าง",
  },
};

export function isPlayable(slug: string): boolean {
  return Boolean(PLAYABLES[slug]);
}
