import {
  MIN_RELEVANCE_COVERAGE,
  MIN_RELEVANCE_SCORE,
  problemQueryTerms,
  queryConcepts,
  relevanceScore,
  segmentConcepts,
  termMatchesText,
  thaiSegments,
} from "./search";
import { searchProjects, type ProjectView } from "./queries";

/**
 * ผู้ช่วย AI: ตอบจากคู่มือการใช้งาน + ค้นคลังโปรเจคบนเซิร์ฟเวอร์
 * ไม่เรียกโมเดลภายนอก แต่คำถามถูกประมวลผลบนเซิร์ฟเวอร์ของ Lan Project
 * (และเมื่อเข้าสู่ระบบ เก็บประวัติแชทไว้ในฐานข้อมูลของผู้ใช้)
 */

export type AiReply = {
  text: string;
  projects: ProjectView[];
  href?: string;
  hrefLabel?: string;
  options?: { label: string; q: string }[];
};

type Faq = {
  keys: string[];
  text: string;
  href?: string;
  hrefLabel?: string;
};

const FAQ: Faq[] = [
  {
    keys: ["รีโปรเจค", "ฟอร์ค", "fork", "รีโพสต์", "เก็บโปรเจค"],
    text: "รีโปรเจค = เก็บโปรเจคของคนอื่นไว้บนโปรไฟล์คุณ เหมือนรีโพสต์: เปิดหน้าโปรเจค กดปุ่ม ⑂ รีโปรเจค แล้วดูย้อนหลังได้ที่แท็บ “รีโปรเจค” ในโปรไฟล์",
  },
  {
    keys: ["ดาว", "ให้คะแนน", "เรตติ้ง", "rating", "ความน่าเชื่อถือ"],
    text: "ให้ดาวโปรไฟล์: เปิดโปรไฟล์คนอื่น เลื่อนลงใต้แถวความน่าเชื่อถือ จะมีดาว 1–5 ให้กด (ต้องเข้าสู่ระบบ) คะแนนเฉลี่ยจากผู้ใช้จะแสดงบนโปรไฟล์นั้น",
  },
  {
    keys: ["มินิเกม", "แข่งขัน", "ผู้ชนะ", "leaderboard", "ตารางคะแนน"],
    text: "มินิเกม: ทุกสัปดาห์ระบบสุ่มโปรเจคหมวดเกมมา 1 ตัว เข้าไปเล่นในโปรเจคนั้น แล้วกลับมาบันทึกผล (ชนะ/คะแนน) ตารางผู้ชนะจะเรียงให้อัตโนมัติ",
    href: "/game",
    hrefLabel: "ไปหน้ามินิเกม",
  },
  {
    keys: ["รูปโปรไฟล์", "เปลี่ยนรูป", "อัปโหลดรูป", "แก้ไขโปรไฟล์", "แก้โปรไฟล์"],
    text: "แก้โปรไฟล์: ไปที่ ตั้งค่า → โปรไฟล์ เปลี่ยนชื่อ ประวัติย่อ บทบาท สาย อายุ และอัปโหลดรูปโปรไฟล์ได้ (PNG/JPG/WebP/GIF ไม่เกิน 4 MB)",
    href: "/settings",
    hrefLabel: "ไปหน้าตั้งค่า",
  },
  {
    keys: ["ติดตาม", "follow", "ผู้ติดตาม"],
    text: "ติดตาม: เข้าโปรไฟล์ของนักพัฒนาแล้วกด “ติดตาม” จำนวนผู้ติดตามและกำลังติดตามจะแสดงใต้ชื่อ",
  },
  {
    keys: ["แชท", "ข้อความ", "คุย", "ส่งข้อความ"],
    text: "แชท: ใช้เมนู “แชท” หรือแท็บบาร์ด้านล่าง เลือกคนที่ต้องการคุย หรือกด “ส่งข้อความ” จากโปรไฟล์",
    href: "/chat",
    hrefLabel: "ไปหน้าแชท",
  },
  {
    keys: ["ความเป็นส่วนตัว", "ส่วนตัว", "ซ่อนโปรไฟล์", "privacy"],
    text: "ความเป็นส่วนตัว: ตั้งค่า → ความเป็นส่วนตัว เลือกได้ว่าใครเห็นโปรไฟล์และผลงาน (ทุกคน / ผู้ติดตาม / เฉพาะฉัน)",
    href: "/settings#privacy",
    hrefLabel: "ไปตั้งค่าความเป็นส่วนตัว",
  },
  {
    keys: ["รายงาน", "แจ้งปัญหา", "สแปม", "โกง"],
    text: "รายงานโปรเจค: เปิดหน้าโปรเจคแล้วเลือก “⚑ รายงานโปรเจคนี้” ทีมงานจะได้รับเรื่องไว้ตรวจ",
  },
  {
    keys: ["ติดต่อ", "ทีมงาน", "ช่วยเหลือ", "support"],
    text: "ต้องการความช่วยเหลือ: ดูคำถามที่พบบ่อยในหน้าช่วยเหลือ หรือส่งข้อความหาทีมงานผ่านแชท",
    href: "/help",
    hrefLabel: "ไปหน้าช่วยเหลือ",
  },
  {
    keys: ["คือใคร", "ทำอะไรได้", "ช่วยอะไรได้"],
    text: "ผมคือแชทบอทของ Lan Project — ตอบเรื่องการใช้งานเว็บ และช่วยหาโปรเจคที่ตรงกับปัญหาของคุณได้ ลองพิมพ์ปัญหา เช่น “อยากจดรายรับรายจ่าย” หรือ “ติวสอบยังไงดี”",
  },
];

const SUGGESTIONS = [
  "ลงโปรเจคยังไง",
  "รีโปรเจคคืออะไร",
  "หาโปรเจคช่วยงานบัญชี",
  "มีมินิเกมอะไร",
  "ให้ดาวโปรไฟล์ยังไง",
];

export function aiSuggestions(): string[] {
  return SUGGESTIONS;
}

function matchFaq(q: string): Faq | null {
  let best: Faq | null = null;
  let bestHits = 0;

  for (const item of FAQ) {
    let hits = 0;
    for (const k of item.keys) {
      if (q.includes(k) || k.includes(q)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      best = item;
    }
  }

  return bestHits > 0 ? best : null;
}

const SELF_SUBMIT: AiReply = {
  text: `ลงเองได้ 2 กรณีครับ:
① มีเว็บอยู่แล้ว → กดปุ่ม + หรือเมนูลงโปรเจค กรอกชื่อ, 1 บรรทัดว่าทำอะไร, ปัญหาที่แก้, หมวดหมู่, ใส่ลิงก์เว็บ แล้วแนบภาพปก (PNG/JPG ไม่เกิน 4 MB) → เผยแพร่
② ยังไม่มีเว็บ → ต้องมีไฟล์เว็บก่อน (เช่น index.html หรือโปรเจค Next.js) แล้วเอาไปโฮสต์ให้ได้ลิงก์ก่อน (Vercel / Cloudflare Pages ฟรี) จากนั้นค่อยกลับมาลง
ถ้ายังไม่มีเว็บ ลงเป็นแนวคิดได้ แต่คนอื่นจะยังใช้ไม่ได้`,
  projects: [],
  href: "/new",
  hrefLabel: "ไปหน้าลงโปรเจค",
};

const AI_SUBMIT: AiReply = {
  text: `ได้ครับ — ผมเตรียมแบบฟอร์มวิธีลงโปรเจคให้ดาวน์โหลดได้เลย
สรุป: เตรียม (1) ชื่อโปรเจค (2) คำอธิบายสั้น (3) ลิงก์เว็บหรือโฟลเดอร์ไฟล์ (4) ภาพปกถ้ามี แล้วบอก AI ของคุณว่า “ลงโปรเจคนี้ให้หน่อย” พร้อมแนบไฟล์แบบฟอร์ม AI จะกรอกให้ตามขั้นตอน
หมายเหตุ: ผมเป็นผู้ช่วยจากคู่มือและคลังโปรเจค ไม่ได้ลงโปรเจคแทนคุณในระบบนี้โดยตรง`,
  projects: [],
  href: "/PROJECT-SUBMISSION.md",
  hrefLabel: "ดาวน์โหลดแบบฟอร์มลงโปรเจค (.md)",
};

function projectSubmit(q: string): AiReply | null {
  const about =
    q.includes("ลงโปรเจค") || q.includes("ลงผลงาน") || q.includes("เพิ่มโปรเจค");
  if (!about) return null;

  const self = q.includes("เอง") || q.includes("ด้วยตัวเอง");
  const ai = q.includes("ai") || q.includes("เอไอ") || q.includes("ช่วยลง");

  if (self && !ai) return SELF_SUBMIT;
  if (ai && !self) return AI_SUBMIT;

  return {
    text: "จะลงเอง หรือให้ AI ลงให้ดีครับ?",
    projects: [],
    options: [
      { label: "ลงเอง", q: "ลงโปรเจคเอง" },
      { label: "ให้ AI ลงให้", q: "ให้ AI ลงโปรเจค" },
    ],
  };
}

export async function assist(q: string, viewerId?: string | null): Promise<AiReply> {
  const query = q.trim().toLowerCase();
  if (!query) {
    return { text: "พิมพ์คำถามหรือเล่าปัญหาที่เจอได้เลยครับ", projects: [] };
  }

  const submit = projectSubmit(query);
  if (submit) return submit;

  const faq = matchFaq(query);
  if (faq) {
    return {
      text: faq.text,
      projects: [],
      href: faq.href,
      hrefLabel: faq.hrefLabel,
    };
  }

  // ไม่ใช่คำถามเรื่องการใช้งาน → ค้นโปรเจคจากปัญหาที่เล่า
  const baseConcepts = queryConcepts(query);
  const rawHits = await searchProjects(problemQueryTerms(query), viewerId);

  // คำที่ตัดจากคำถามจริงถูกเพิ่มเป็น concept เสริมเฉพาะเมื่อปรากฏในผลลัพธ์หยาบ
  const corpus = rawHits.map((p) => {
    const text = [p.title, p.tagline, p.problem, p.category, p.tech.join(" ")]
      .join(" ")
      .toLowerCase();
    return { lower: text, segs: new Set(thaiSegments(text)) };
  });
  const concepts = [
    ...baseConcepts,
    ...segmentConcepts(query, baseConcepts, (term) =>
      corpus.some((f) => termMatchesText(term, f.lower, f.segs)),
    ),
  ];

  // Precision ก่อน recall: ให้คะแนนแบบ concept ที่ match จริง (ไม่ใช่ substring),
  // ถ่วงน้ำหนักคำเฉพาะ และต้องผ่านทั้งคะแนนขั้นต่ำและ coverage ของคำถาม
  const scored = rawHits
    .map((p) => ({
      project: p,
      ...relevanceScore(
        {
          title: p.title,
          tagline: p.tagline,
          problem: p.problem,
          category: p.category,
          tech: p.tech.join(" "),
        },
        concepts,
      ),
    }))
    .filter(
      (x) =>
        x.score >= MIN_RELEVANCE_SCORE &&
        x.coverage >= MIN_RELEVANCE_COVERAGE &&
        // ต้องตอบครบทุกแนวคิดหลักของคำถาม (เช่น วิดีโอ + ตัดต่อ) ไม่ใช่จับได้แค่อย่างเดียว
        baseConcepts.every((c) => x.matched.includes(c.label)),
    )
    .sort((a, b) => b.score - a.score);

  const hits = scored.slice(0, 3).map((x) => x.project);

  if (hits.length > 0) {
    return {
      text: `เจอ ${hits.length} โปรเจคที่น่าจะช่วยเรื่องนี้ได้ — เปิดดูรายละเอียดได้เลย`,
      projects: hits,
    };
  }

  return {
    text: "ยังไม่มีโปรเจคที่ตรงกับเรื่องนี้ในระบบตอนนี้ครับ — ลองเล่าปัญหาให้ละเอียดขึ้น หรือใช้คำกว้าง ๆ เช่น ติวสอบ / บัญชี / จองคิว / ภาษี ถ้าคุณมีเครื่องมือแก้ปัญหานี้อยู่แล้ว ลองลงโปรเจคของคุณเองได้เลย หรือถ้าเป็นเรื่องการใช้งานเว็บ ลองถามว่า “ลงโปรเจคยังไง” หรือ “แก้โปรไฟล์ยังไง”",
    projects: [],
    href: "/new",
    hrefLabel: "ลงโปรเจคใหม่",
  };
}
