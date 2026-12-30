import { listProjects, listProjectsByCategory, searchProjects, type ProjectView } from "./queries";
import { MAX_QUERY_LENGTH, normalizeText, rankProjects } from "./search";

/**
 * แชทบอทของลาน: ตอบวิธีใช้เว็บจากคู่มือด้านล่าง + ค้นโปรเจคด้วยตัวจัดอันดับเดียวกับหน้า /search
 * ไม่เรียกโมเดลภายนอก คำถามจึงไม่ออกจากเซิร์ฟเวอร์ของ Lan Project
 */

export type AiReply = {
  text: string;
  projects: ProjectView[];
  href?: string;
  hrefLabel?: string;
  options?: { label: string; q: string }[];
};

/** สิ่งที่คุยค้างไว้ — ใช้ตอบ "มีอีกไหม" ให้ต่อจากเรื่องเดิม */
export type AiContext = { topic?: string; seen?: string[] };

type Faq = {
  /** เจอคำไหนก็ได้ 1 คำ = หัวข้อนี้เข้าข่าย (คำยาวกว่าได้คะแนนมากกว่า) */
  keys: string[];
  text: string;
  href?: string;
  hrefLabel?: string;
  options?: { label: string; q: string }[];
};

const FAQ: Faq[] = [
  {
    keys: ["ติดต่อแอดมิน", "ติดต่อทีมงาน", "คุยกับแอดมิน", "ติดต่อ", "แอดมิน", "ทีมงาน", "ร้องเรียน", "support", "admin"],
    text: "คุยกับแอดมินได้โดยตรงเลยครับ กดปุ่มด้านล่าง ถ้ายังไม่มีบัญชีก็ฝากข้อความพร้อมช่องทางติดต่อกลับไว้ได้",
    href: "/contact",
    hrefLabel: "ติดต่อแอดมิน",
  },
  {
    keys: ["ลืมรหัส", "ลืมรหัสผ่าน", "รีเซ็ตรหัส", "เข้าไม่ได้", "ล็อกอินไม่ได้", "เข้าสู่ระบบไม่ได้", "forgot password"],
    text: "กรอกอีเมลที่ใช้สมัครในหน้าลืมรหัสผ่าน แล้วเปิดลิงก์ที่ส่งไปทางอีเมลภายใน 30 นาที ถ้าบัญชีไม่ได้ใส่อีเมลไว้ ให้ติดต่อแอดมินครับ",
    href: "/forgot",
    hrefLabel: "ไปหน้าลืมรหัสผ่าน",
    options: [{ label: "ติดต่อแอดมิน", q: "ติดต่อแอดมิน" }],
  },
  {
    keys: ["เปลี่ยนรหัส", "เปลี่ยนรหัสผ่าน"],
    text: "เปลี่ยนรหัสผ่านได้ที่ ตั้งค่า → บัญชี ต้องใส่รหัสเดิมก่อน ถ้าจำไม่ได้ให้ใช้หน้าลืมรหัสผ่านแทนครับ",
    href: "/settings?s=account",
    hrefLabel: "ไปตั้งค่าบัญชี",
  },
  {
    keys: ["ต้องสมัคร", "ต้องล็อกอิน", "ต้องเข้าสู่ระบบ", "ไม่สมัคร", "ไม่ล็อกอิน", "ไม่เข้าสู่ระบบ", "ไม่มีบัญชี", "สมัครสมาชิก", "สมัคร"],
    text: "ไม่ต้องสมัครก็ใช้ได้ครับ ทั้งค้นหา เปิดแอป เล่นเกม และถามผม จะใช้บัญชีเฉพาะตอนเผยแพร่โปรเจค กดถูกใจ คอมเมนต์ ติดตาม และแชท",
    href: "/register",
    hrefLabel: "สมัครสมาชิก",
    options: [{ label: "มีแอปอะไรบ้าง", q: "แอปยอดนิยม" }],
  },
  {
    keys: ["เสียเงิน", "ค่าใช้จ่ายไหม", "ใช้ฟรี", "ฟรีไหม", "ฟรีมั้ย", "คิดเงิน", "ราคาเท่าไหร่", "มีค่าใช้จ่าย"],
    text: "ใช้ลานและลงโปรเจคไม่เสียเงินครับ ส่วนแอปที่ลิงก์ออกไปเว็บอื่น ให้ดูเงื่อนไขของแอปนั้นอีกที",
  },
  {
    keys: ["รอตรวจ", "รออนุมัติ", "อนุมัติ", "ตรวจนานไหม", "ไม่ขึ้นหน้าเว็บ", "ยังไม่ขึ้น", "ไม่ผ่านการตรวจ"],
    text: "โปรเจคใหม่ต้องให้แอดมินตรวจก่อน ระหว่างนั้นมีแค่คุณกับแอดมินที่เห็น ดูสถานะได้ที่แดชบอร์ดครับ",
    href: "/dashboard",
    hrefLabel: "ดูสถานะโปรเจค",
    options: [{ label: "ติดต่อแอดมิน", q: "ติดต่อแอดมิน" }],
  },
  {
    keys: ["แก้ไขโปรเจค", "แก้โปรเจค", "ลบโปรเจค", "ลบผลงาน"],
    text: "เปิดหน้าโปรเจคของคุณเอง จะมีปุ่มแก้ไข และลบได้จากหน้านั้นเลยครับ ลบแล้วกู้คืนไม่ได้",
    href: "/dashboard",
    hrefLabel: "ไปโปรเจคของฉัน",
  },
  {
    keys: ["ลบบัญชี", "ปิดบัญชี", "เลิกใช้"],
    text: "ลบบัญชีได้ที่ ตั้งค่า → ลบบัญชี ข้อมูลและโปรเจคของคุณจะหายถาวรครับ",
    href: "/settings?s=danger",
    hrefLabel: "ไปหน้าลบบัญชี",
  },
  {
    keys: ["รีโปรเจค", "ฟอร์ค", "fork", "รีโพสต์"],
    text: "รีโปรเจค คือเก็บโปรเจคของคนอื่นไว้บนโปรไฟล์คุณ เหมือนรีโพสต์ กดปุ่ม “รีโปรเจค” ในหน้าโปรเจค แล้วดูย้อนหลังได้ในโปรไฟล์",
  },
  {
    keys: ["บันทึกโปรเจค", "ถูกใจ", "กดหัวใจ", "บันทึกไว้", "ของโปรด"],
    text: "กดหัวใจในหน้าโปรเจค แล้วเปิดดูทีหลังได้ที่เมนู “บันทึกไว้” ครับ",
    href: "/saved",
    hrefLabel: "ไปหน้าบันทึกไว้",
  },
  {
    keys: ["ให้ดาว", "ดาวโปรไฟล์", "ให้คะแนน", "เรตติ้ง", "ความน่าเชื่อถือ", "rating"],
    text: "เปิดโปรไฟล์ของคนอื่น แล้วกดดาว 1–5 ใต้ข้อมูลความน่าเชื่อถือ ต้องเข้าสู่ระบบก่อนครับ",
  },
  {
    keys: ["มินิเกม", "แข่งขัน", "ผู้ชนะ", "leaderboard", "ตารางคะแนน"],
    text: "ทุกสัปดาห์ลานสุ่มโปรเจคเกมมา 1 ตัว เข้าไปเล่นได้เลยไม่ต้องสมัคร ถ้าอยากขึ้นตารางผู้ชนะค่อยเข้าสู่ระบบแล้วบันทึกผล",
    href: "/game",
    hrefLabel: "ไปหน้ามินิเกม",
    options: [{ label: "มีเกมอะไรบ้าง", q: "มีเกมอะไรบ้าง" }],
  },
  {
    keys: ["รูปโปรไฟล์", "เปลี่ยนรูป", "แก้ไขโปรไฟล์", "แก้โปรไฟล์", "เปลี่ยนชื่อ"],
    text: "ไปที่ ตั้งค่า → โปรไฟล์ เปลี่ยนชื่อ ประวัติย่อ และรูปได้ (PNG, JPG, WebP หรือ GIF ไม่เกิน 4 MB)",
    href: "/settings?s=profile",
    hrefLabel: "ไปหน้าตั้งค่า",
  },
  {
    keys: ["ติดตามคน", "ผู้ติดตาม", "กดติดตาม", "ติดตาม", "follow"],
    text: "เปิดโปรไฟล์ของนักพัฒนาแล้วกด “ติดตาม” ติดตามแล้วจะทักแชทเขาได้ด้วยครับ",
    href: "/developers",
    hrefLabel: "ดูนักพัฒนา",
  },
  {
    keys: ["แชทกับ", "ใช้แชท", "ส่งข้อความ", "ทักแชท", "แชท", "ส่งแชท"],
    text: "ต้องติดตามคนนั้นก่อนถึงจะทักได้ เปิดโปรไฟล์เขา กดติดตาม แล้วกดส่งข้อความ ยกเว้นแอดมิน ทักได้เลยครับ",
    href: "/chat",
    hrefLabel: "ไปหน้าแชท",
    options: [{ label: "ติดต่อแอดมิน", q: "ติดต่อแอดมิน" }],
  },
  {
    keys: ["ความเป็นส่วนตัว", "ซ่อนโปรไฟล์", "ใครเห็น", "privacy"],
    text: "เลือกได้ว่าใครเห็นโปรไฟล์และผลงาน: ทุกคน ผู้ติดตาม หรือเฉพาะคุณ ที่ ตั้งค่า → ความเป็นส่วนตัว",
    href: "/settings?s=privacy",
    hrefLabel: "ตั้งค่าความเป็นส่วนตัว",
  },
  {
    keys: ["บล็อก", "บล็อค", "โดนก่อกวน", "คนกวน"],
    text: "เปิดห้องแชทกับคนนั้น กดปุ่ม ⋯ มุมขวาบน แล้วเลือกบล็อกหรือรายงานครับ",
    href: "/chat",
    hrefLabel: "ไปหน้าแชท",
  },
  {
    keys: ["รายงานโปรเจค", "รายงาน", "สแปม", "โดนโกง", "หลอกลวง", "ไม่เหมาะสม"],
    text: "เปิดหน้าโปรเจคนั้นแล้วกด “รายงานโปรเจคนี้” แอดมินจะเข้ามาตรวจ ถ้าด่วนให้ทักแอดมินได้เลยครับ",
    href: "/contact",
    hrefLabel: "ติดต่อแอดมิน",
  },
  {
    keys: ["แจ้งปัญหา", "แจ้งบั๊ก", "เว็บพัง", "เว็บล่ม", "กดไม่ได้", "ข้อเสนอแนะ", "bug"],
    text: "บอกได้เลยว่าเจออะไรที่หน้าไหน ส่งได้โดยไม่ต้องเข้าสู่ระบบครับ",
    href: "/feedback",
    hrefLabel: "แจ้งปัญหา",
  },
  {
    keys: ["โหมดมืด", "โหมดกลางคืน", "dark mode", "เปลี่ยนธีม"],
    text: "กดรูปพระจันทร์ที่แถบบน เพื่อสลับโหมดมืดกับสว่างครับ",
  },
  {
    keys: ["คุณคือใคร", "คือใคร", "ทำอะไรได้", "ช่วยอะไรได้", "ใช้งานยังไง", "ใช้ยังไง", "ลานคืออะไร"],
    text: "ผมเป็นแชทบอทของลาน เล่าปัญหามา เดี๋ยวช่วยหาแอปที่คนไทยทำไว้ให้ หรือถามวิธีใช้เว็บก็ได้ครับ",
    options: [
      { label: "แอปยอดนิยม", q: "แอปยอดนิยม" },
      { label: "ลงโปรเจคยังไง", q: "ลงโปรเจคยังไง" },
    ],
  },
];

const SUGGESTIONS: { q: string; note: string }[] = [
  { q: "หาแอปช่วยจดรายรับรายจ่าย", note: "เล่าปัญหา แล้วให้หาให้" },
  { q: "มีเกมอะไรบ้าง", note: "เล่นได้เลย ไม่ต้องสมัคร" },
  { q: "ลงโปรเจคยังไง", note: "ขั้นตอนลงผลงาน" },
  { q: "ติดต่อแอดมิน", note: "คุยกับคนจริง" },
];

export function aiSuggestions() {
  return SUGGESTIONS;
}

const CATEGORY_WORDS: [string, string[]][] = [
  ["เกม", ["เกม", "game"]],
  ["การศึกษา", ["การศึกษา", "การเรียน", "เรียน"]],
  ["การเงิน", ["การเงิน"]],
  ["ธุรกิจ", ["ธุรกิจ"]],
  ["สุขภาพ", ["สุขภาพ"]],
  ["ดนตรี", ["ดนตรี"]],
  ["ครีเอทีฟ", ["ครีเอทีฟ", "ศิลปะ"]],
  ["ท่องเที่ยว", ["ท่องเที่ยว"]],
  ["เครื่องมือ", ["เครื่องมือ"]],
];

/** คนถามหาหมวดนี้มักหมายถึงอะไร — ใช้เรียงในหมวด เพราะเจ้าของโปรเจคเลือกหมวดเองและบางตัวอยู่ผิดหมวด */
const CATEGORY_TOPIC: Record<string, string> = {
  เกม: "เกม เล่น ปาร์ตี้ ด่าน",
  การศึกษา: "เรียน การบ้าน อ่านหนังสือ ข้อสอบ",
  การเงิน: "เงิน รายจ่าย เก็บเงิน ภาษี",
  ธุรกิจ: "ธุรกิจ ขายของ หน้าร้าน",
  สุขภาพ: "สุขภาพ หมอ ออกกำลังกาย รอบเดือน",
  ดนตรี: "ดนตรี เพลง กีตาร์",
  ครีเอทีฟ: "วิดีโอ ถ่ายภาพ ออกแบบ ศิลปะ",
  ท่องเที่ยว: "เที่ยว ทริป แผนที่",
};

/** ตรงเรื่องมาก่อน แล้วค่อยดูจำนวนถูกใจ */
function sortByTopic(category: string, projects: ProjectView[]): ProjectView[] {
  const docs = projects.map((p) => ({ ...p, id: `topic:${p.id}`, slug: p.slug, category: "", tech: "" }));
  const score = new Map<string, number>();
  // รอบสองใช้ชื่อหมวดเอง เก็บตัวที่ตรงหลวม ๆ ไว้เหนือตัวที่ไม่เกี่ยวเลย
  for (const [topic, factor] of [[CATEGORY_TOPIC[category] ?? category, 1], [category, 0.01]] as const) {
    for (const { doc, score: s } of rankProjects(topic, docs, { minCoverage: 0 })) score.set(doc.slug, (score.get(doc.slug) ?? 0) + s * factor);
  }
  return [...projects].sort((a, b) => (score.get(b.slug) ?? 0) - (score.get(a.slug) ?? 0) || b.likes - a.likes);
}

const HOW_TO = /ยังไง|อย่างไร|ไงดี|ตรงไหน|ที่ไหน|วิธี|คืออะไร|ได้ไหม|ได้มั้ย|ต้อง|ทำไม|ไม่ได้/;
const WANTS_APP = /อยากได้|หาแอป|หาแอพ|หาเว็บ|หาโปรเจค|แนะนำ|มีแอป|มีแอพ|มีเว็บ|มีโปรเจค|ตัวช่วย|แอปช่วย|แอพช่วย|แอปสำหรับ|แอพสำหรับ/;
const PAGE = 3;

function reply(text: string, extra: Partial<AiReply> = {}): AiReply {
  return { text, projects: [], ...extra };
}

function matchFaq(query: string): { faq: Faq; strength: number } | null {
  let best: { faq: Faq; strength: number } | null = null;
  for (const faq of FAQ) {
    const strength = Math.max(0, ...faq.keys.map(normalizeText).map((k) => (query.includes(k) ? k.length : 0)));
    if (strength > (best?.strength ?? 0)) best = { faq, strength };
  }
  return best;
}

const fromFaq = ({ text, href, hrefLabel, options }: Faq) => reply(text, { href, hrefLabel, options });

function smallTalk(query: string): AiReply | null {
  if (/^(สวัสดี|หวัดดี|ดีครับ|ดีค่ะ|ดีคับ|hello|hi|hey|ฮัลโหล)/.test(query) && query.length <= 20) {
    return reply("สวัสดีครับ เจอปัญหาอะไรอยู่ เล่ามาได้เลย เดี๋ยวช่วยหาแอปให้", {
      options: SUGGESTIONS.slice(0, 3).map((s) => ({ label: s.q, q: s.q })),
    });
  }
  if (/^(ขอบคุณ|ขอบใจ|แต๊ง|thank|thx|โอเค|ok|เยี่ยม)/.test(query) && query.length <= 24) {
    return reply("ยินดีครับ มีอะไรให้ช่วยอีก พิมพ์มาได้เลย");
  }
  return null;
}

function submitProject(query: string): AiReply | null {
  if (!/(ลง|เพิ่ม|ส่ง|เผยแพร่|อัป|อัพ)(โปรเจค|ผลงาน|แอป|แอพ|เว็บ)/.test(query)) return null;
  if (/(ai|เอไอ)/.test(query)) {
    return reply(
      "โหลดแบบฟอร์มนี้ แล้วส่งให้ AI ของคุณพร้อมไฟล์งาน มันจะช่วยเตรียมชื่อ คำอธิบาย และลิงก์ให้ จากนั้นคุณเอามากรอกในหน้าลงโปรเจคครับ",
      { href: "/PROJECT-SUBMISSION.md", hrefLabel: "โหลดแบบฟอร์ม (.md)" },
    );
  }
  return reply(
    "มี 4 ขั้นครับ\n1. ชื่อแอป ทำอะไรได้ และแก้ปัญหาอะไร\n2. รายละเอียด หมวด และสถานะ\n3. ลิงก์เว็บ รูปปก และวิดีโอ (ถ้ามี)\n4. ตรวจแล้วกดเผยแพร่\n\nลองกรอกก่อนได้เลย จะให้เข้าสู่ระบบตอนเผยแพร่เท่านั้น ส่งแล้วแอดมินจะตรวจก่อนขึ้นเว็บ",
    {
      href: "/new",
      hrefLabel: "ไปหน้าลงโปรเจค",
      options: [
        { label: "ให้ AI ช่วยเตรียม", q: "ให้ AI ช่วยลงโปรเจค" },
        { label: "ตรวจนานไหม", q: "โปรเจครอตรวจ" },
      ],
    },
  );
}

/** "มีเกมอะไรบ้าง" / "แอปยอดนิยม" / "มีอะไรใหม่" — ขอดูรายการ ไม่ได้เล่าปัญหา */
async function browse(query: string, viewerId: string | null, seen: string[]): Promise<AiReply | null> {
  const newest = /มาใหม่|ล่าสุด|อะไรใหม่|ใหม่ๆ|ใหม่ ๆ/.test(query);
  const popular = /ยอดนิยม|ยอดฮิต|ฮิต|นิยม|คนใช้เยอะ|น่าสนใจ|แอปอะไรบ้าง|แอพอะไรบ้าง|โปรเจคอะไรบ้าง/.test(query);
  const category = CATEGORY_WORDS.find(([, words]) =>
    words.some((w) => new RegExp(`^(มี|ขอ|ดู|หา|อยาก(เล่น|ได้|ดู))?(แอป|แอพ|โปรเจค|หมวด)?${w}(อะไร|ไหน|น่าเล่น|สนุก|ๆ|บ้าง|หน่อย|มั่ง|ไหม|มั้ย|ครับ|ค่ะ|คะ|\\s)*$`).test(query)),
  )?.[0];
  if (!newest && !popular && !category) return null;

  const all = category
    ? await listProjectsByCategory(category, viewerId)
    : await listProjects({ order: newest ? "new" : "popular", limit: 24, viewerId, qualityGate: "shelf", maxPerAuthor: 24 });
  const live = all.filter((p) => !p.author.banned && p.moderationStatus === "approved" && p.linkStatus !== "dead");
  const usable = category ? sortByTopic(category, live) : live;
  const projects = usable.filter((p) => !seen.includes(p.slug)).slice(0, PAGE);
  if (!projects.length) {
    return reply(seen.length ? "ครบแล้วครับ ไม่มีตัวอื่นแล้ว" : "ยังไม่มีโปรเจคในหมวดนี้ครับ", { href: "/apps", hrefLabel: "ดูแอปทั้งหมด" });
  }
  return reply(category ? `หมวด${category} มี ${usable.length} โปรเจค ลองตัวนี้ก่อน` : newest ? "มาใหม่ล่าสุดในลาน" : "คนชอบเยอะสุดในลานตอนนี้", {
    projects,
    href: category ? `/c/${encodeURIComponent(category)}` : newest ? "/search?sort=new" : "/search",
    hrefLabel: "ดูทั้งหมด",
    options: usable.length > seen.length + projects.length ? [{ label: "มีอีกไหม", q: "มีอีกไหม" }] : undefined,
  });
}

async function findProjects(query: string, viewerId: string | null, seen: string[]): Promise<AiReply | null> {
  const all = await searchProjects(query, viewerId, { limit: 24, minCoverage: 0.5, minShare: 0.4 });
  const usable = all.filter((p) => p.moderationStatus === "approved");
  const projects = usable.filter((p) => !seen.includes(p.slug)).slice(0, PAGE);
  if (!projects.length) return null;
  const more = usable.length > seen.length + projects.length;
  return reply(
    seen.length ? "มีอีกครับ" : projects.length === 1 ? "น่าจะเป็นตัวนี้ครับ" : `เจอ ${usable.length} โปรเจคที่น่าจะช่วยได้ เรียงจากตรงที่สุด`,
    {
      projects,
      href: usable.length > PAGE ? `/search?q=${encodeURIComponent(query)}` : undefined,
      hrefLabel: usable.length > PAGE ? "ดูผลค้นหาทั้งหมด" : undefined,
      options: more ? [{ label: "มีอีกไหม", q: "มีอีกไหม" }] : undefined,
    },
  );
}

const IS_MORE = /^(มีอีก|ขออีก|อีกไหม|อีกมั้ย|เอาอีก|ตัวอื่น|มีตัวอื่น|มีอันอื่น|อันอื่น|ขอตัวอื่น)/;

/** "มีอีกไหม" ไม่ใช่เรื่องใหม่ — ผู้เรียกใช้ตัดสินว่าจะเก็บหัวข้อเดิมไว้หรือไม่ */
export function isMoreRequest(q: string): boolean {
  return IS_MORE.test(normalizeText(q));
}

export async function assist(q: string, viewerId: string | null = null, context: AiContext = {}): Promise<AiReply> {
  const query = normalizeText(q.slice(0, MAX_QUERY_LENGTH * 2));
  if (!query) return reply("พิมพ์คำถามหรือเล่าปัญหาที่เจอได้เลยครับ");

  if (IS_MORE.test(query)) {
    const topic = normalizeText(context.topic ?? "");
    const seen = context.seen ?? [];
    if (!topic || !seen.length) return reply("อยากได้เรื่องไหนอีกครับ เล่าปัญหามาได้เลย");
    return (
      (await browse(topic, viewerId, seen)) ??
      (await findProjects(topic, viewerId, seen)) ??
      reply("หมดแล้วครับ ที่ตรงกับเรื่องนี้มีเท่านี้ ลองเล่าเพิ่มอีกนิด เผื่อเจอตัวอื่น", { href: "/apps", hrefLabel: "ดูแอปทั้งหมด" })
    );
  }

  const quick = smallTalk(query) ?? submitProject(query);
  if (quick) return quick;

  const list = await browse(query, viewerId, []);
  if (list) return list;

  // "หาแอปแชท" ต้องได้แอป ส่วน "แชทยังไง" ต้องได้วิธีใช้
  const faq = matchFaq(query);
  const wantsApp = WANTS_APP.test(query) && !HOW_TO.test(query.replace(WANTS_APP, ""));
  if (faq && !wantsApp && (HOW_TO.test(query) || faq.strength / query.length >= 0.45)) return fromFaq(faq.faq);

  const found = await findProjects(query, viewerId, []);
  if (found) return found;
  if (faq) return fromFaq(faq.faq);

  return reply("ยังไม่เจอแอปที่ตรงกับเรื่องนี้ครับ ลองพิมพ์สั้นลงหรือเล่าอีกแบบ ถ้าอยากคุยกับคนจริง ทักแอดมินได้เลย", {
    href: "/apps",
    hrefLabel: "ดูแอปทั้งหมด",
    options: [
      { label: "แอปยอดนิยม", q: "แอปยอดนิยม" },
      { label: "ติดต่อแอดมิน", q: "ติดต่อแอดมิน" },
    ],
  });
}
