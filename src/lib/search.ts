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
  ["รูป", "ภาพ", "ออกแบบ", "ดีไซน์", "ครีเอทีฟ", "โปสเตอร์", "กราฟิก"],
  ["วิดีโอ", "วีดีโอ", "video", "คลิป", "clip", "movie", "film", "montage", "剪辑"],
  ["ตัดต่อ", "ตัดต่อวิดีโอ", "edit", "editing", "editor", "เรนเดอร์", "render", "mp4", "production"],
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
  const segs = new Set(thaiSegments(raw));
  const found = new Set<string>();
  for (const group of GROUPS) {
    const hit = group.some((w) => w.length >= 3 && termMatchesText(w, raw, segs));
    if (hit) group.forEach((w) => found.add(w.toLowerCase()));
  }
  return Array.from(found);
}

export function expandQuery(q: string): string[] {
  const raw = q.trim().toLowerCase();
  if (!raw) return [];

  const tokens = raw.split(/\s+/).filter(Boolean);
  const terms = new Set<string>([raw, ...tokens]);
  const segs = new Set(thaiSegments(raw));

  for (const group of GROUPS) {
    const hit = group.some((w) => termMatchesText(w, raw, segs));
    if (hit) group.forEach((w) => terms.add(w));
  }

  return Array.from(terms).filter((t) => t.length > 0);
}

/**
 * คำที่ใช้ค้นหาโปรเจคจากคำถามแบบภาษาธรรมชาติ (ของ /ai):
 * ขยายคำพ้องจาก expandQuery() + คำที่ตัดออกมาจากประโยคจริง
 * (กรอง stopword/คำสั้นออก) เพื่อให้ SQL prefilter ไม่แหว่งเกินไป
 */
export function problemQueryTerms(q: string): string[] {
  const raw = q.trim().toLowerCase();
  if (!raw) return [];
  const terms = new Set(expandQuery(q));
  for (const segment of thaiSegments(raw)) {
    const t = segment.trim();
    if (t.length >= 3 && !STOPWORDS.has(t)) terms.add(t);
  }
  return Array.from(terms);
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

/* ---------- ให้คะแนนความเกี่ยวเนื่อง (ใช้ร่วมกับ /ai) ---------- */

const STOPWORDS = new Set([
  "เกี่ยวกับ", "การ", "และ", "หรือ", "ที่", "ของ", "ใน", "ได้", "ไหม", "อะไร",
  "ยังไง", "อย่างไร", "ช่วย", "อยาก", "ให้", "หา", "มี", "คือ", "เป็น", "เว็บ",
  "แอป", "แอพ", "โปรเจค", "โปรเจกต์", "งาน", "จัดการ", "ทีม", "工作总结", "ตัว",
  "แบบ", "จาก", "ไป", "มา", "ดู", "ใช้", "ทำ", "สำหรับ", "เรื่อง", "ครับ", "ค่ะ",
  "นะ", "หน่อย", "ดี", "ต้อง", "ควร", "จะ", "ไม่", "เจอ", "ค้น", "ต้องการ", "กับ",
]);

/** น้ำหนักคำเฉพาะ: คำยิ่งเฉพาะยิ่งมีน้ำหนัก (คำพ้องกลุ่มวิดีโอได้แต้มสูง) */
const TERM_WEIGHT: Record<string, number> = {
  "วิดีโอ": 5, "วีดีโอ": 5, video: 5,
  movie: 4.5, film: 4.5, montage: 4, "剪辑": 4,
  "คลิป": 3.5, clip: 3.5,
  "ตัดต่อ": 3,
};

function termWeight(term: string): number {
  const t = term.toLowerCase();
  if (TERM_WEIGHT[t] != null) return TERM_WEIGHT[t];
  return t.length >= 6 ? 3.5 : 3;
}

export type QueryConcept = {
  label: string;
  terms: { term: string; weight: number }[];
  /** น้ำหนักสูงสุดของ concept ใช้เป็นส่วนใน coverage */
  weight: number;
};

/**
 * แนวคิดหลักของคำถาม:
 * - กลุ่มคำพ้องที่ถูก trigger ด้วยคำจริง (≥3 ตัว) = 1 concept
 * - คำเฉพาะที่รู้จัก (TERM_WEIGHT) เช่น "ตัดต่อ", "วิดีโอ" ถ้าปรากฏในคำถาม
 * ใช้ร่วมกับ segmentConcepts() + relevanceScore() เพื่อถ่วงน้ำหนักก่อนแสดงผล
 */
export function queryConcepts(q: string): QueryConcept[] {
  const raw = q.trim().toLowerCase();
  if (!raw) return [];

  const concepts: QueryConcept[] = [];
  const seen = new Set<string>();
  const segs = new Set(thaiSegments(raw));

  for (const group of GROUPS) {
    if (group.every((w) => STOPWORDS.has(w.toLowerCase()))) continue;
    const trigger = group.find((w) => w.length >= 3 && termMatchesText(w, raw, segs));
    if (!trigger) continue;
    const terms = group.map((w) => ({ term: w.toLowerCase(), weight: termWeight(w) }));
    terms.forEach((t) => seen.add(t.term));
    concepts.push({
      label: `group:${trigger}`,
      terms,
      weight: Math.max(...terms.map((t) => t.weight)),
    });
  }

  for (const [term, weight] of Object.entries(TERM_WEIGHT)) {
    if (seen.has(term) || !raw.includes(term)) continue;
    seen.add(term);
    concepts.push({ label: `term:${term}`, terms: [{ term, weight }], weight });
  }

  return concepts;
}

/**
 * เพิ่มคำที่ตัดออกมาจากคำถามจริง (เช่น "ห้อง", "คณิต", "วางแผน") เป็น concept เสริม
 * เฉพาะคำที่ (1) ไม่ใช่ stopword/ไม่ใช่ชิ้นส่วนของคำที่มีอยู่แล้ว และ
 * (2) ปรากฏจริงในชุดผลลัพธ์หยาบ — กันชิ้นคำแปลก ๆ จากตัวตัดคำไทยมาถ่วง coverage
 */
export function segmentConcepts(
  q: string,
  existing: QueryConcept[],
  matchesCorpus: (term: string) => boolean,
): QueryConcept[] {
  const raw = q.trim().toLowerCase();
  if (!raw) return [];

  const blocked = new Set<string>([
    ...STOPWORDS,
    ...existing.flatMap((c) => c.terms.map((t) => t.term)),
  ]);
  const out: QueryConcept[] = [];

  for (const segment of thaiSegments(raw)) {
    const t = segment.trim().toLowerCase();
    if (t.length < 3 || blocked.has(t)) continue;
    if ([...blocked].some((b) => b.includes(t))) continue;
    if (!matchesCorpus(t)) continue;
    blocked.add(t);
    const weight = termWeight(t);
    out.push({ label: `word:${t}`, terms: [{ term: t, weight }], weight });
  }

  return out;
}

export type RelevanceFields = {
  title: string;
  tagline: string;
  problem: string;
  category: string;
  tech?: string;
};

const FIELD_FACTOR = {
  title: 1,
  tagline: 1,
  category: 0.85,
  problem: 0.75,
  tech: 0.45,
} as const;

export const MIN_RELEVANCE_SCORE = 3;
export const MIN_RELEVANCE_COVERAGE = 0.55;

/**
 * คะแนนความเกี่ยวเนื่อง: รวมน้ำหนักของ concept ที่ match (concept ละครั้ง)
 * coverage = คะแนนที่ได้ ÷ น้ำหนักรวมทั้งหมดของคำถาม → ใช้กันไม่ให้ match แค่คำกว้าง ๆ
 */
export function relevanceScore(
  fields: RelevanceFields,
  concepts: QueryConcept[],
): { score: number; coverage: number; matched: string[] } {
  const prepared = (Object.entries(fields) as [keyof RelevanceFields, string | undefined][]).map(
    ([key, text]) => ({
      lower: (text ?? "").toLowerCase(),
      segs: new Set(thaiSegments(text ?? "")),
      factor: FIELD_FACTOR[key] ?? 0.5,
    }),
  );

  let score = 0;
  const matched: string[] = [];

  for (const concept of concepts) {
    let best = 0;
    for (const { term, weight } of concept.terms) {
      for (const f of prepared) {
        if (!termMatchesText(term, f.lower, f.segs)) continue;
        best = Math.max(best, weight * f.factor);
      }
    }
    if (best > 0) {
      score += best;
      matched.push(concept.label);
    }
  }

  const total = concepts.reduce((sum, c) => sum + c.weight, 0);
  return { score, coverage: total > 0 ? score / total : 0, matched };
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
