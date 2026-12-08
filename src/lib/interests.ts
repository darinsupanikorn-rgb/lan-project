/** ความสนใจที่ใช้ปรับฟีด */

export const INTERESTS: { key: string; label: string; category: string; emoji: string }[] = [
  { key: "study", label: "การเรียน / ข้อสอบ", category: "การศึกษา", emoji: "📚" },
  { key: "games", label: "เกม", category: "เกม", emoji: "🎮" },
  { key: "tools", label: "โค้ด / เครื่องมือ", category: "เครื่องมือ", emoji: "🛠" },
  { key: "music", label: "ดนตรี", category: "ดนตรี", emoji: "🎸" },
  { key: "art", label: "ศิลปะ / นิยาย", category: "ครีเอทีฟ", emoji: "🎨" },
  { key: "health", label: "สุขภาพ", category: "สุขภาพ", emoji: "💚" },
  { key: "money", label: "เงิน / ลงทุน", category: "การเงิน", emoji: "💰" },
  { key: "business", label: "ธุรกิจ / ขายของ", category: "ธุรกิจ", emoji: "🏪" },
  { key: "travel", label: "ท่องเที่ยว", category: "ท่องเที่ยว", emoji: "🧭" },
];

export const WORK_STYLES = [
  "ทำคนเดียว",
  "ชอบทำงานเป็นทีม",
  "ชอบอ่านก่อนลงมือ",
  "ชอบลงมือเลย",
  "อยากได้ผลไว",
  "ละเอียดรอบคอบ",
];

export const AUDIENCES = [
  { key: "student", label: "นักเรียน / นักศึกษา", note: "ส่งข้อสอบและโปรเจคเรียนให้ก่อน" },
  { key: "working", label: "ทำงานแล้ว", note: "เน้นเครื่องมือเพิ่มประสิทธิภาพ" },
  { key: "freelance", label: "ฟรีแลนซ์", emoji: "", note: "เน้นเครื่องมือและตลาดงาน" },
  { key: "other", label: "อื่น ๆ", note: "แนะนำหลากหลายให้เลือกเอง" },
];

export const STUDY_LEVELS = [
  { key: "primary", label: "ประถม" },
  { key: "secondary", label: "มัธยม" },
  { key: "university", label: "มหาวิทยาลัย" },
];

/** แปลงความสนใจ → หมวดหมู่โปรเจคที่ควรแนะนำ */
export function categoriesFor(interests: string[]): string[] {
  const out = new Set<string>();
  for (const key of interests) {
    const hit = INTERESTS.find((i) => i.key === key);
    if (hit) out.add(hit.category);
  }
  return [...out];
}
