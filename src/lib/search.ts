/* ค้นด้วย "ปัญหา" — ขยายคำพ้องภาษาไทย */

const GROUPS: string[][] = [
  ["ติว", "สอบ", "อ่านหนังสือ", "ทบทวน", "ข้อสอบ", "เรียน", "การบ้าน", "ไฟนอล", "midterm"],
  ["บัญชี", "รายรับ", "รายจ่าย", "ใบเสร็จ", "การเงิน", "เก็บเงิน", "สลิป"],
  ["จอง", "คิว", "นัด", "ตาราง", "เวลา", "ว่าง"],
  ["ภาษี", "ยื่นภาษี", "ลดหย่อน", "เงินได้"],
  ["ใบเสนอราคา", "quotation", "ใบเสนอ", "ฟรีแลนซ์", "invoice"],
  ["ขาย", "pos", "ร้าน", "หน้าร้าน", "ออเดอร์", "กาแฟ", "คาเฟ่"],
  ["ชาร์จ", "ev", "รถไฟฟ้า", "เดินทาง", "ทริป", "แผนที่", "เส้นทาง"],
  ["สุขภาพ", "ความดัน", "ยา", "หมอ", "ออกกำลังกาย", "นอน"],
  ["เกม", "เล่น", "chess", "หมากรุก", "ความบันเทิง"],
  ["โน้ต", "จด", "บันทึก", "สรุป", "เสียง", "ถอดเสียง"],
  ["รูป", "ภาพ", "ออกแบบ", "ดีไซน์", "ครีเอทีฟ", "วิดีโอ"],
  ["工作总结", "งาน", "โปรเจค", "จัดการ", "ทีม"],
];

/**
 * คำจากกลุ่มคำพ้องที่คำถาม "ตั้งใจ" trigger จริง — กลุ่มจะนับก็ต่อเมื่อ
 * มีคำในกลุ่มที่ยาวตั้งแต่ 3 ตัวอักษรปรากฏในคำถาม
 * (กันเคส substring สั้น ๆ อย่าง "ยา" ในคำว่า "อยาก" ไปดึงทั้งกลุ่มสุขภาพมา)
 */
export function queryGroupTerms(q: string): string[] {
  const raw = q.trim().toLowerCase();
  if (!raw) return [];
  const found = new Set<string>();
  for (const group of GROUPS) {
    const hit = group.some((w) => w.length >= 3 && raw.includes(w.toLowerCase()));
    if (hit) group.forEach((w) => found.add(w.toLowerCase()));
  }
  return Array.from(found);
}

export function expandQuery(q: string): string[] {
  const raw = q.trim().toLowerCase();
  if (!raw) return [];

  const tokens = raw.split(/\s+/).filter(Boolean);
  const terms = new Set<string>([raw, ...tokens]);

  for (const group of GROUPS) {
    const hit = group.some((w) => raw.includes(w) || w.includes(raw));
    if (hit) group.forEach((w) => terms.add(w));
  }

  return Array.from(terms).filter((t) => t.length > 0);
}

/* ---------- ตัดคำภาษาไทย: จับคำเต็ม ไม่จับคำย่อยในประโยค ---------- */

let segmenter: Intl.Segmenter | null = null;

export function thaiSegments(text: string): string[] {
  const t = text.toLowerCase();
  try {
    segmenter ??= new Intl.Segmenter("th", { granularity: "word" });
    return [...segmenter.segment(t)]
      .filter((s) => s.isWordLike)
      .map((s) => s.segment);
  } catch {
    return t.split(/\s+/).filter(Boolean);
  }
}

/**
 * คำค้นตรงกับข้อความไหม:
 * - คำไทยสั้น (<3 ตัว) ต้องเป็นคำเต็มเท่านั้น (กัน "ยา" ไปเจอใน "อยาก")
 * - คำยาวขึ้น: เป็นคำเต็ม หรือเป็นขึ้นต้นของคำ ("ติว" ขึ้นต้น "ติวเตอร์")
 * - วลีหลายคำ: ต้องมีทุกคำย่อยอยู่จริง
 * - คำอังกฤษ/มีช่องว่าง: ยอมรับแบบ substring ได้
 */
export function termMatchesText(term: string, text: string, segments: Set<string>): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return false;

  const parts = thaiSegments(t);
  if (parts.length > 1) {
    return parts.every((p) => termMatchesText(p, text, segments));
  }

  if (segments.has(t)) return true;
  if (t.length >= 3 && [...segments].some((s) => s.startsWith(t))) return true;
  if (/[a-z0-9]/i.test(t) || /\s/.test(t)) return text.includes(t);
  return false;
}

export const POPULAR_QUERIES = [
  { label: "ติวสอบ", q: "ติว" },
  { label: "จดบัญชี", q: "บัญชี" },
  { label: "จองคิว", q: "จอง" },
  { label: "คำนวณภาษี", q: "ภาษี" },
  { label: "ใบเสนอราคา", q: "ใบเสนอราคา" },
  { label: "ร้านกาแฟ", q: "ร้าน" },
  { label: "วางแผนทริป", q: "เดินทาง" },
];
