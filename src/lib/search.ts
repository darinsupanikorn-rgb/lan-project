/*
 * ค้นด้วย "ปัญหา" — ตัวจัดอันดับเดียวที่ใช้ทั้งหน้า /search และแชทบอท
 *
 * ขั้นตอน: ทำข้อความให้เป็นรูปเดียวกัน → ตัดคำไทย → แก้คำสะกดผิดโดยเทียบกับคำที่มีจริงในลาน
 *          → ขยายคำพ้อง (น้ำหนักน้อยกว่าคำที่พิมพ์เอง) → ให้คะแนนตามช่องที่เจอและความหายากของคำ
 *
 * ไฟล์นี้ไม่แตะฐานข้อมูล จึงทดสอบได้ตรง ๆ: node docs/qa/check-search.mjs
 */

export type SearchDoc = {
  id: string;
  title: string;
  tagline: string;
  problem: string;
  category: string;
  tech: string;
  description: string;
};

export type SearchHit<T extends SearchDoc> = {
  doc: T;
  score: number;
  /** สัดส่วนของคำถามที่โปรเจคนี้ตอบได้ (0–1) */
  coverage: number;
};

export const MAX_QUERY_LENGTH = 120;
const MAX_CONCEPTS = 10;

/* ---------- คำพ้อง ---------- */

/** ความหมายเดียวกันหรือเกือบเดียวกัน — แทนกันได้ */
const SAME: string[][] = [
  ["ติว", "สอบ", "ข้อสอบ", "ทบทวน", "ติวเตอร์", "ไฟนอล", "midterm", "quiz"],
  ["อ่านหนังสือ", "ทบทวน", "ท่องหนังสือ", "ท่องจำ"],
  ["เรียน", "การเรียน", "เรียนหนังสือ", "นักเรียน", "ผู้เรียน", "การศึกษา"],
  ["การบ้าน", "ทำการบ้าน", "โจทย์", "เฉลย"],
  ["คณิต", "คณิตศาสตร์", "เลข", "math"],
  ["วิทยาศาสตร์", "วิทย์", "science"],
  ["เคมี", "ธาตุ", "ตารางธาตุ", "chemistry"],
  ["ชีวะ", "ชีววิทยา", "เซลล์", "biology"],
  ["ภาษาอังกฤษ", "อังกฤษ", "แกรมม่า", "ไวยากรณ์", "คำศัพท์", "english", "grammar"],
  ["เกรด", "เกรดเฉลี่ย", "gpa"],
  ["เลคเชอร์", "จดโน้ต", "จดตาม", "lecture"],
  ["สไลด์", "นำเสนอ", "พรีเซนต์", "พรีเซนเทชัน", "powerpoint", "presentation"],
  ["บัญชี", "รายรับ", "รายจ่าย", "ค่าใช้จ่าย", "รายรับรายจ่าย"],
  ["เก็บเงิน", "ออมเงิน", "เซฟเงิน", "ประหยัดเงิน"],
  ["ใบเสร็จ", "สลิป", "บิล", "receipt"],
  ["ภาษี", "ลดหย่อน", "เงินได้", "tax"],
  ["ใบเสนอราคา", "ใบแจ้งหนี้", "quotation", "invoice"],
  ["จอง", "จองคิว", "นัดหมาย", "booking"],
  ["ตัดผม", "ทำผม", "บาร์เบอร์", "barber"],
  ["ร้านกาแฟ", "คาเฟ่", "กาแฟ", "coffee"],
  ["หน้าร้าน", "ออเดอร์", "pos", "ขายของ", "ค้าขาย"],
  ["ลงทุน", "ธุรกิจ", "หุ้น"],
  ["ทริป", "เที่ยว", "ท่องเที่ยว", "เดินทาง", "ต่างจังหวัด", "trip", "travel"],
  ["รถไฟฟ้า", "ชาร์จ", "ชาร์จรถ", "ev"],
  ["แผนที่", "เส้นทาง", "map"],
  ["ความดัน", "ความดันโลหิต", "วัดความดัน"],
  ["รอบเดือน", "ประจำเดือน", "เมนส์", "ไข่ตก"],
  ["หมากรุก", "chess"],
  ["กีตาร์", "guitar"],
  ["ดนตรี", "เพลง", "music"],
  ["ตั้งสาย", "เพี้ยน", "tuner"],
  ["บาส", "บาสเก็ตบอล", "บาสเก็ทบอล", "basketball"],
  ["นิยาย", "นักเขียน", "เรื่องสั้น", "novel"],
  ["ดูดวง", "ดวง", "โหราศาสตร์", "ราศี"],
  ["ข่าวปลอม", "ข้อมูลผิด", "โกหก", "เฟคนิวส์", "fake news"],
  ["วิดีโอ", "คลิป", "video", "clip"],
  ["ตัดต่อ", "ตัดต่อวิดีโอ", "editor"],
  ["รูป", "ภาพ", "รูปภาพ", "photo"],
  ["ออกแบบ", "ดีไซน์", "กราฟิก", "โปสเตอร์", "design"],
  ["เกมเมอร์", "ปาร์ตี้", "หาทีม", "เพื่อนเล่น"],
  ["เกม", "มินิเกม", "game"],
  ["ฟัง", "เสียง", "อ่านออกเสียง"],
  ["ของสะสม", "ตลาด", "ซื้อขาย"],
  ["เอไอ", "ai", "ปัญญาประดิษฐ์"],
  ["จับเวลา", "ตั้งเวลา", "นับเวลา", "โฟกัส", "สมาธิ", "โพโมโดโร", "timer", "pomodoro", "focus"],
  ["แชท", "คุย", "พูดคุย", "หาเพื่อน", "เพื่อนคุย", "คอมมูนิตี้", "community", "chat"],
  ["อาหาร", "ทำอาหาร", "สูตรอาหาร", "ร้านอาหาร", "กับข้าว", "กิน", "เมนู", "ลาบ", "recipe"],
  ["ถ่ายภาพ", "ถ่ายรูป", "กล้อง", "photography"],
  ["แต่งรูป", "แต่งภาพ"],
  ["วาดรูป", "วาดภาพ", "ศิลปะ", "ศิลปิน", "นักวาด", "art"],
  ["กฎหมาย", "กฏหมาย", "ทนาย", "ทนายความ", "legal", "law"],
  ["ส่งไฟล์", "แชร์ไฟล์", "โอนไฟล์"],
  ["หุ่นยนต์", "โรบอท", "robot"],
  ["หนัง", "ภาพยนตร์", "ซีรีส์", "อนิเมะ", "movie", "anime"],
  ["ยา", "กินยา"],
  ["รหัสผ่าน", "password"],
  ["ตรวจสอบ", "ตรวจเช็ก", "ตรวจเช็ค"],
  ["แปลภาษา", "แปล", "translate"],
  ["เขียนโค้ด", "โปรแกรมมิ่ง", "coding"],
  ["พิมพ์ดีด", "พิมพ์สัมผัส", "คีย์บอร์ด", "keyboard", "typing"],
  ["สัตว์เลี้ยง", "น้องหมา", "น้องแมว"],
];

/** คนพิมพ์ "เรียน" หมายถึงอะไรก็ได้ในนี้ */
const STUDY = ["การบ้าน", "ข้อสอบ", "อ่านหนังสือ", "ติวเตอร์", "บทเรียน", "คณิต", "วิทยาศาสตร์", "ธาตุ", "เซลล์", "คำศัพท์"];

/** เรื่องใกล้เคียง — ใช้เสริมเมื่อไม่มีตัวที่ตรงกว่า (น้ำหนักน้อย) */
const RELATED: Record<string, string[]> = {
  ติว: ["อ่านหนังสือ"],
  สอบ: ["อ่านหนังสือ"],
  เรียน: STUDY,
  การเรียน: STUDY,
  เรียนหนังสือ: STUDY,
  การศึกษา: STUDY,
  การบ้าน: ["การศึกษา", "ส่งงาน"],
  เงิน: ["การเงิน", "รายจ่าย"],
  เก็บเงิน: ["รายจ่าย"],
  ใบเสร็จ: ["บัญชี"],
  หมอ: ["สุขภาพ"],
  ยา: ["สุขภาพ"],
  ออกกำลังกาย: ["สุขภาพ"],
  สุขภาพ: ["ความดัน"],
  ร้าน: ["หน้าร้าน", "ธุรกิจ"],
  ขายของ: ["ตลาด", "ซื้อขาย"],
  วางแผน: ["ตาราง"],
  คลิป: ["ครีเอเตอร์"],
  เอกสาร: ["pdf"],
  เด็ก: ["การศึกษา"],
  ว่าง: ["จอง"],
};

const STOPWORDS = new Set(
  `เกี่ยวกับ การ และ หรือ ที่ ของ ใน ได้ ไหม มั้ย อะไร อะไรบ้าง บ้าง ยังไง อย่างไร ช่วย อยาก อยากได้ ให้ หา มี คือ เป็น เว็บ
  เว็บไซต์ แอป แอพ แอปพลิเคชัน โปรเจค โปรแกรม งาน ตัว อัน แบบ จาก ไป มา ดู ใช้ ทำ สำหรับ เรื่อง ครับ ค่ะ คะ คับ จ้า จ้ะ นะ หน่อย ดี ต้อง ควร จะ
  ไม่ เจอ ค้น ค้นหา ต้องการ กับ แล้ว ก็ ว่า นี้ นั้น ๆ ทุก หลาย คน ผม ฉัน เรา หนู มัน เลย ด้วย ยัง อยู่ เอา ขอ แนะนำ เท่าไหร่ เท่าไร รู้ ตอน เวลา
  ปัญหา เครื่อง แทน หมด ไหน ที่ไหน ทำไม เพราะ ถ้า เพื่อ กว่า มาก น้อย ง่าย ยาก แค่ เอง ใคร เมื่อ ซัก สัก ที ดีๆ เก่า ใหม่ ไม่ได้ ไม่ทัน ทัน
  the a an of for to in on and or is are my me i app web website how what find help with want need`
    .split(/\s+/)
    .filter(Boolean),
);

/* ---------- ทำข้อความให้เป็นรูปเดียวกัน ---------- */

/** "เเ" (สระเอสองตัว) → "แ", เลขไทย → อารบิก, ตัวซ้ำยาว ๆ, สระอำที่พิมพ์แยก ฯลฯ */
export function normalizeText(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/เเ/g, "แ")
    .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, "$1ำ")
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/โปรเจ็?กต์|โปรเจ็[คก]ต?์?|โปรเจคท์/g, "โปรเจค")
    .replace(/([\u0e00-\u0e7f])\1{2,}/g, "$1")
    .replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ")
    .replace(/([\u0e00-\u0e7f])(?=[a-z0-9])|([a-z0-9])(?=[\u0e00-\u0e7f])/g, "$& ")
    .trim();
}

const FOLD: Record<string, string> = {
  ณ: "น", ศ: "ส", ษ: "ส", ฎ: "ด", ฏ: "ต", ฐ: "ถ", ฬ: "ล", ฆ: "ค", ภ: "พ", ธ: "ท", ฑ: "ท",
  "ี": "ิ", "ู": "ุ", "ื": "ึ",
};

/** โครงเสียงของคำ: ตัดวรรณยุกต์ ไม้ไต่คู้ และตัวการันต์ → กีต้า = กีตาร์ = กีต้าร์ */
function soundKey(word: string): string {
  return word
    .replace(/[ก-ฮ][ิุ]?์/g, "")
    .replace(/[่้๊๋็ฺ]/g, "")
    .replace(/[ณศษฎฏฐฬฆภธฑีูื]/g, (c) => FOLD[c] ?? c);
}

let segmenter: Intl.Segmenter | null = null;

type Segment = { text: string; start: number };

function segment(normalized: string): Segment[] {
  try {
    segmenter ??= new Intl.Segmenter("th", { granularity: "word" });
    const out: Segment[] = [];
    for (const s of segmenter.segment(normalized)) {
      if (s.isWordLike) out.push({ text: s.segment, start: s.index });
    }
    return out;
  } catch {
    return [...normalized.matchAll(/\S+/g)].map((m) => ({ text: m[0], start: m.index }));
  }
}

/* ---------- เตรียมข้อความของโปรเจค ---------- */

const FIELDS = [
  ["title", 3],
  ["tagline", 2],
  ["category", 1.6],
  ["problem", 1.5],
  ["tech", 0.8],
  ["description", 0.7],
] as const;

type Field = { text: string; starts: Set<number>; ends: Set<number>; segs: Segment[]; weight: number };
type Prepared = { source: string; fields: Field[] };

function prepareField(text: string, weight: number): Field {
  // "บัญชีส่วนตัว/บัญชีผู้ใช้" คือบัญชีสมาชิก ไม่ใช่การทำบัญชี
  const normalized = normalizeText(text).replace(/บัญชี(?=ส่วนตัว|ผู้ใช้|ของคุณ|ของผู้ใช้|สมาชิก)|(?<=หรือ|สร้าง|สมัคร|ไม่มี|ไม่ใช้|ไม่ต้องมี)บัญชี/g, "");
  const segs = segment(normalized);
  return {
    text: normalized,
    segs,
    starts: new Set(segs.map((s) => s.start)),
    ends: new Set(segs.map((s) => s.start + s.text.length)),
    weight,
  };
}

/** ตัดคำเป็นงานหนักที่สุด — จำผลไว้ต่อโปรเจค แล้วทำใหม่เฉพาะเมื่อข้อความเปลี่ยน */
const prepared = new Map<string, Prepared>();
const PREPARED_MAX = 3000;

function prepare(doc: SearchDoc): Prepared {
  const source = FIELDS.map(([key]) => doc[key]).join("\u0000");
  const hit = prepared.get(doc.id);
  if (hit?.source === source) return hit;
  const fresh = { source, fields: FIELDS.map(([key, weight]) => prepareField(doc[key], weight)) };
  if (prepared.size >= PREPARED_MAX) prepared.delete(prepared.keys().next().value as string);
  prepared.set(doc.id, fresh);
  return fresh;
}

/** คำที่ขึ้นต้นเหมือนกันแต่คนละความหมาย */
const NOT_PREFIX: Record<string, string[]> = { หนัง: ["หนังสือ"], สอบ: ["สอบถาม"] };
/** คำที่ลงท้ายเหมือนกันแต่คนละความหมาย: "ตรวจสอบ" ไม่ใช่เรื่องสอบ */
const NOT_SUFFIX: Record<string, string[]> = { สอบ: ["ตรวจสอบ", "ทดสอบ"] };

const isThai = (s: string) => /[\u0e00-\u0e7f]/.test(s);

/**
 * คำนี้อยู่ในข้อความจริงไหม (0 = ไม่, 1 = ทั้งคำ, น้อยกว่า 1 = เป็นส่วนของคำที่ยาวกว่า)
 * ต้องเริ่มตรงขอบคำเสมอ จึงไม่ทำให้ "ยา" ไปเจอใน "อยาก" หรือ "ev" ไปเจอใน "every"
 */
function matchQuality(term: string, field: Field): number {
  let best = 0;
  for (let at = field.text.indexOf(term); at !== -1; at = field.text.indexOf(term, at + 1)) {
    if (Object.hasOwn(NOT_PREFIX, term) && NOT_PREFIX[term].some((w) => field.text.startsWith(w, at))) continue;
    if (Object.hasOwn(NOT_SUFFIX, term) && NOT_SUFFIX[term].some((w) => field.text.endsWith(w, at + term.length))) continue;
    const starts = field.starts.has(at);
    if (starts && field.ends.has(at + term.length)) {
      // คำสองตัวอักษรที่เป็นหางของชื่อเฉพาะ เช่น "ยา" ใน "ลียา"
      if (term.length <= 2 && isThai(term) && field.segs.some((x) => x.text.length <= 2 && isThai(x.text) && x.start + x.text.length === at)) continue;
      return 1;
    }

    if (starts && term.length >= (isThai(term) ? 4 : 3)) best = Math.max(best, 0.8);
    else if (isThai(term) && term.length >= 5) best = Math.max(best, 0.7);
  }
  return best;
}

/* ---------- แก้คำสะกดผิด ---------- */

function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      low = Math.min(low, row[j]);
    }
    if (low > max) return false;
    prev = row;
  }
  return prev[b.length] <= max;
}

const SYNONYM_WORDS = new Set([...SAME.flat(), ...Object.keys(RELATED), ...Object.values(RELATED).flat()].map(normalizeText));

/** คำที่มีจริงในลาน (ชื่อ/คำโปรย/หมวด/เทค + คำพ้อง) รวมคำที่ตัวตัดคำแยกเป็น 2–3 ชิ้น */
function buildVocabulary(docs: Prepared[]): Map<string, Set<string>> {
  const bySound = new Map<string, Set<string>>();
  const add = (word: string) => {
    if (word.length < 3 || STOPWORDS.has(word)) return;
    const key = soundKey(word);
    const list = bySound.get(key);
    if (list) list.add(word);
    else bySound.set(key, new Set([word]));
  };
  SYNONYM_WORDS.forEach(add);
  for (const doc of docs) {
    for (const field of doc.fields) {
      if (field.weight < 1.6 && field.weight !== 0.8) continue;
      field.segs.forEach((seg, i) => {
        let end = seg.start + seg.text.length;
        add(seg.text);
        for (let j = i + 1; j < Math.min(i + 3, field.segs.length); j++) {
          if (field.segs[j].start !== end) break;
          end = field.segs[j].start + field.segs[j].text.length;
          add(field.text.slice(seg.start, end));
        }
      });
    }
  }
  return bySound;
}

function correct(word: string, vocabulary: Map<string, Set<string>>, allowEdits: boolean): string[] {
  if (word.length < 3 || /^\d+$/.test(word)) return [];
  const key = soundKey(word);
  const same = key.length >= 4 ? vocabulary.get(key) : undefined;
  if (same) return [...same].slice(0, 4);
  if (!allowEdits || key.length < 4) return [];
  const out: string[] = [];
  // คำสั้นยอมผิดได้ 1 ตัว และตัวแรกต้องตรง กันเดาไกลเกินไป
  const max = key.length >= 8 ? 2 : 1;
  for (const [candidate, words] of vocabulary) {
    if (candidate.length < 4 || candidate[0] !== key[0] || !withinEdits(key, candidate, max)) continue;
    out.push(...words);
    if (out.length >= 4) break;
  }
  return out;
}

/* ---------- แปลงคำถามเป็นแนวคิด ---------- */

type Concept = { typed: string; terms: Map<string, number> };

function expand(term: string, factor = 1): Map<string, number> {
  const terms = new Map<string, number>([[term, factor]]);
  const put = (word: string, weight: number) => {
    const w = normalizeText(word);
    if ((terms.get(w) ?? 0) < weight) terms.set(w, weight);
  };
  for (const group of SAME) if (group.includes(term)) group.forEach((w) => put(w, 0.7 * factor));
  (Object.hasOwn(RELATED, term) ? RELATED[term] : []).forEach((w) => put(w, 0.35 * factor));
  return terms;
}

function parseQuery(query: string, docs: Prepared[]): Concept[] {
  // "เครื่องมือช่วยเรียน" คือเรื่องเรียน ไม่ใช่เรื่องเครื่องมือ
  const text = normalizeText(query.slice(0, MAX_QUERY_LENGTH)).replace(/^เครื่องมือ(?=ช่วย|สำหรับ|ที่)/, "");
  const segs = segment(text);
  const known = (word: string) =>
    SYNONYM_WORDS.has(word) || docs.some((d) => d.fields.some((f) => matchQuality(word, f) >= (word.length >= 4 ? 0.8 : 1)));
  const joined = (from: number, to: number): string | null => {
    for (let i = from; i < to; i++) {
      if (segs[i].start + segs[i].text.length !== segs[i + 1].start) return null;
    }
    return text.slice(segs[from].start, segs[to].start + segs[to].text.length);
  };

  const concepts: Concept[] = [];
  const seen = new Set<string>();
  const push = (typed: string, words: string[], factor: number) => {
    if (seen.has(typed) || concepts.length >= MAX_CONCEPTS) return;
    seen.add(typed);
    const terms = new Map<string, number>();
    for (const word of words) {
      for (const [t, w] of expand(word, factor)) if ((terms.get(t) ?? 0) < w) terms.set(t, w);
    }
    concepts.push({ typed, terms });
  };

  let vocabulary: Map<string, Set<string>> | null = null;
  const vocab = () => (vocabulary ??= buildVocabulary(docs));

  for (let i = 0; i < segs.length; ) {
    // 1) คำที่ยาวที่สุดที่รู้จัก (ตัวตัดคำมักแยก "ร้านกาแฟ" เป็นสองชิ้น)
    let taken = 0;
    for (let j = Math.min(i + 3, segs.length - 1); j > i && !taken; j--) {
      const word = joined(i, j);
      if (word && SYNONYM_WORDS.has(word)) {
        push(word, [word], 1);
        taken = j - i + 1;
      }
    }
    if (taken) {
      i += taken;
      continue;
    }

    const word = segs[i].text;
    const skip = STOPWORDS.has(word) || (word.length < 2 && !/\d/.test(word));

    // 2) มีชิ้นที่ไม่รู้จักอยู่ใกล้ ๆ → ลองต่อกันแล้วเทียบเสียง/สะกด ("บัน"+"ชี" → บัญชี, "คำ"+"นวน" → คำนวณ)
    for (const allowEdits of [false, true]) {
      for (let j = Math.min(i + 3, segs.length - 1); j >= i && !taken; j--) {
        const piece = joined(i, j);
        if (!piece || (j === i && skip)) continue;
        if (segs.slice(i, j + 1).every((s) => STOPWORDS.has(s.text) || known(s.text))) continue;
        const fixed = correct(piece, vocab(), allowEdits);
        if (fixed.length) {
          push(piece, fixed, allowEdits ? 0.75 : 0.95);
          taken = j - i + 1;
        }
      }
      if (taken) break;
    }
    if (taken) {
      i += taken;
      continue;
    }
    if (!skip) push(word, [word], 1);
    i++;
  }
  // ตัวเลขโดด ๆ ไม่ใช่ปัญหาที่ค้นได้
  return concepts.every((c) => /^\d$/.test(c.typed)) ? [] : concepts;
}

/* ---------- จัดอันดับ ---------- */

/**
 * @param minCoverage ต้องตอบได้อย่างน้อยกี่ส่วนของคำถาม — หน้าค้นหาใช้ค่าหลวม แชทบอทใช้ค่าเข้ม
 */
export function rankProjects<T extends SearchDoc>(
  query: string,
  docs: T[],
  { minCoverage = 0.3, boost }: { minCoverage?: number; boost?: (doc: T) => number } = {},
): SearchHit<T>[] {
  const ready = docs.map(prepare);
  const concepts = parseQuery(query, ready);
  const phrase = normalizeText(query.slice(0, MAX_QUERY_LENGTH));
  const compact = phrase.replace(/\s+/g, "");
  if (!compact) return [];

  // คะแนนของแต่ละแนวคิดในแต่ละโปรเจค
  // เจอแค่ในคำอธิบายยาว ๆ มักเป็นคำที่ผ่านมาเฉย ๆ ไม่ใช่เรื่องของแอปนั้น → นับว่าอ่อน
  const strong = new Set<number>();
  const table = concepts.map((concept) =>
    ready.map((doc, i) => {
      let best = 0;
      let extra = 0;
      for (const [term, factor] of concept.terms) {
        for (const field of doc.fields) {
          const value = matchQuality(term, field) * factor * field.weight;
          if (value && field.weight >= 1.5) strong.add(i);
          if (value > best) {
            extra += best;
            best = value;
          } else extra += value;
        }
      }
      return best && best + Math.min(1, extra * 0.1);
    }),
  );

  // คำที่เจอน้อยโปรเจคสำคัญกว่าคำที่เจอทุกที่; คำที่ไม่มีใครมีเลยถ่วงแค่เบา ๆ
  const weights = table.map((row) => {
    const found = row.filter((v) => v > 0).length;
    return found === 0 ? 0.6 : Math.min(3, Math.max(0.6, Math.log(1 + docs.length / (1 + found))));
  });
  const total = weights.reduce((a, b) => a + b, 0);

  const hits: SearchHit<T>[] = [];
  docs.forEach((doc, i) => {
    let sum = 0;
    let covered = 0;
    table.forEach((row, c) => {
      if (!row[i]) return;
      sum += row[i] * weights[c];
      covered += weights[c];
    });
    const title = ready[i].fields[0].text.replace(/\s+/g, "");
    const exact = title === compact ? 12 : title.includes(compact) && (compact.length >= 6 || (compact.length >= 4 && matchQuality(phrase, ready[i].fields[0]) === 1)) ? 4 : 0;
    const coverage = exact ? 1 : total ? covered / total : 0;
    if (!exact && (!sum || coverage < minCoverage)) return;
    if (!exact && !strong.has(i) && (minCoverage >= 0.5 || strong.size)) return;
    hits.push({ doc, score: sum * (0.4 + 0.6 * coverage) + exact, coverage });
  });
  if (!hits.length) return [];

  const top = Math.max(...hits.map((h) => h.score));
  return hits
    .filter((h) => h.score >= top * 0.22)
    .map((h) => (boost ? { ...h, score: h.score * (1 + Math.min(0.12, Math.max(0, boost(h.doc)))) } : h))
    .sort((a, b) => b.score - a.score);
}

export const POPULAR_QUERIES = [
  { label: "ติวสอบ", q: "ติวสอบ" },
  { label: "จดบัญชี", q: "จดบัญชี" },
  { label: "จองคิว", q: "จองคิว" },
  { label: "คำนวณภาษี", q: "คำนวณภาษี" },
  { label: "ใบเสนอราคา", q: "ใบเสนอราคา" },
  { label: "ร้านกาแฟ", q: "ร้านกาแฟ" },
  { label: "วางแผนทริป", q: "วางแผนทริป" },
];
