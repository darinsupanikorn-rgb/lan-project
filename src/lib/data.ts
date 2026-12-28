export type ProjectStatus = "live" | "building" | "idea";

export interface DevLink {
  label: string;
  href: string;
}

export interface Developer {
  username: string;
  name: string;
  initial: string;
  bio: string;
  skills: string[];
  links: DevLink[];
  followers: number;
  following: number;
  verified: boolean;
  /** [สีเริ่ม, สีจบ] ของ avatar */
  avatar: [string, string];
}

export interface ProjectLink {
  kind: "live" | "repo" | "download" | "store";
  label: string;
  href: string;
}

export interface Project {
  slug: string;
  title: string;
  /** บรรทัดสั้น ๆ ว่า "ทำอะไรได้บ้าง" */
  tagline: string;
  /** ย่อหน้าเล่าเรื่องเต็ม */
  description: string;
  /** ปัญหาที่มันแก้ */
  problem: string;
  category: string;
  status: ProjectStatus;
  free: boolean;
  emoji: string;
  /** คลาส gradient g1..g10 */
  gradient: string;
  likes: number;
  views: number;
  comments: number;
  author: string;
  published: string;
  updated: string;
  tech: string[];
  links: ProjectLink[];
  features?: string[];
  /** ปักหมุดในหน้าโปรไฟล์ */
  pinned?: boolean;
}

export interface Comment {
  id: string;
  author: string;
  name: string;
  initial: string;
  avatar: [string, string];
  time: string;
  body: string;
  likes: number;
  isCreator?: boolean;
  replies?: Comment[];
}

export const developers: Developer[] = [
  {
    username: "naphat",
    name: "นภัส",
    initial: "น",
    bio: "นักศึกษาวิทยาการคอมพิวเตอร์ · ทำโปรเจคแก้ปัญหาตัวเองแล้วเอามาแชร์ให้คนอื่นใช้",
    skills: ["Next.js", "TypeScript", "Supabase", "Tailwind"],
    links: [
      { label: "github.com/naphat ↗", href: "#" },
      { label: "naphat.dev ↗", href: "#" },
      { label: "ติดต่อทางอีเมล", href: "#" },
    ],
    followers: 1842,
    following: 265,
    verified: true,
    avatar: ["#4b8ef8", "#0f9d58"],
  },
  {
    username: "kant",
    name: "กันต์",
    initial: "ก",
    bio: "เจ้าของร้านกาแฟที่เขียนโค้ดเอง เพราะไม่อยากจ่ายค่าซอฟต์แวร์รายเดือน",
    skills: ["Next.js", "Postgres", "Prisma"],
    links: [{ label: "github.com/kant ↗", href: "#" }],
    followers: 604,
    following: 112,
    verified: false,
    avatar: ["#12a8a0", "#1a6ef5"],
  },
  {
    username: "mintdev",
    name: "มิ้นท์",
    initial: "ม",
    bio: "นักพัฒนาสาย data · ชอบทำเครื่องมือเล็ก ๆ ที่ประหยัดเวลาให้ตัวเอง",
    skills: ["React", "Python", "Supabase"],
    links: [{ label: "mint.dev ↗", href: "#" }],
    followers: 921,
    following: 340,
    verified: false,
    avatar: ["#1a6ef5", "#8b5cf6"],
  },
];

export const projects: Project[] = [
  {
    slug: "tutor-ai",
    title: "ติวเตอร์ AI",
    tagline: "อัปไฟล์เรียน แล้วให้ AI ออกข้อสอบให้ทบทวน — ใช้ฟรี ไม่ต้องสมัคร",
    description:
      "อัปโหลดสไลด์ PDF หรือสรุปเรียน แล้วระบบจะสร้างชุดข้อสอบพร้อมเฉลยให้ทบทวน เลือกได้ว่าจะเอาข้อสอบแบบไหน — ปรนัย เติมคำ หรือคำถามปลายเปิด",
    problem:
      "ช่วงสอบเพื่อน ๆ ต้องเสียเงินซื้อแอปติว ทั้งที่เนื้อหาอยู่ในไฟล์เรียนแล้ว",
    category: "การศึกษา",
    status: "live",
    free: true,
    emoji: "🎓",
    gradient: "g1",
    likes: 1200,
    views: 8400,
    comments: 84,
    author: "naphat",
    published: "12 พ.ย. 2026",
    updated: "3 ธ.ค. 2026",
    tech: ["Next.js", "TypeScript", "Supabase", "OpenAI API", "Tailwind", "Vercel"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
    features: [
      "สร้างข้อสอบจากไฟล์จริง — ไม่ต้องพิมพ์เนื้อหาใหม่",
      "เลือกความยากได้ — ง่าย / กลาง / ยาก",
      "ทำซ้ำได้ไม่จำกัด — ข้อสอบชุดใหม่ทุกครั้ง",
      "ใช้ฟรี — ไม่ต้องสมัคร ไม่ต้องใส่บัตร",
    ],
    pinned: true,
  },
  {
    slug: "pos-coffee",
    title: "POS ร้านกาแฟ",
    tagline: "ขายหน้าร้าน จดออเดอร์ พิมพ์ใบเสร็จ ใช้ได้แม้ไม่มีเน็ต",
    description:
      "ระบบขายหน้าร้านสำหรับคาเฟ่ขนาดเล็ก ใช้งานบนแท็บเล็ตหรือโน้ตบุ๊ก จดออเดอร์แล้วพิมพ์ใบเสร็จได้ทันที",
    problem: "ร้านกาแฟเล็ก ๆ ไม่อยากจ่ายค่าซอฟต์แวร์ POS เดือนละหลายพัน",
    category: "ธุรกิจ",
    status: "live",
    free: true,
    emoji: "☕",
    gradient: "g2",
    likes: 940,
    views: 6100,
    comments: 61,
    author: "kant",
    published: "2 พ.ย. 2026",
    updated: "1 ธ.ค. 2026",
    tech: ["Next.js", "Postgres", "Prisma", "Tailwind"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
  {
    slug: "receipt-ledger",
    title: "สแกนใบเสร็จเป็นบัญชี",
    tagline: "ถ่ายรูปใบเสร็จ แล้วจัดหมวดรายจ่ายให้อัตโนมัติ",
    description:
      "ถ่ายรูปใบเสร็จแล้วระบบอ่านยอดและร้านค้าให้ จากนั้นจัดหมวดรายจ่ายอัตโนมัติ พร้อมสรุปรายเดือน",
    problem: "คนขี้เกียจจดบัญชี — เก็บใบเสร็จไว้แต่ไม่เคยเอามาลงบัญชี",
    category: "การเงิน",
    status: "live",
    free: true,
    emoji: "🧾",
    gradient: "g3",
    likes: 812,
    views: 5100,
    comments: 47,
    author: "mintdev",
    published: "28 ต.ค. 2026",
    updated: "2 ธ.ค. 2026",
    tech: ["React", "Supabase", "OCR API"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
  {
    slug: "barber-queue",
    title: "จองคิวตัดผม",
    tagline: "ลูกค้าจองเอง เห็นตารางว่างแบบเรียลไทม์",
    description:
      "ระบบจองคิวสำหรับร้านตัดผมขนาดเล็ก ลูกค้าเลือกช่างและเวลาเองได้ ไม่ต้องโทรจอง",
    problem: "ร้านตัดผมเสียเวลาตอบแชตทั้งวัน เพราะต้องตอบว่า 'ว่างกี่โมง'",
    category: "ธุรกิจ",
    status: "building",
    free: true,
    emoji: "✂️",
    gradient: "g4",
    likes: 604,
    views: 3200,
    comments: 33,
    author: "kant",
    published: "20 พ.ย. 2026",
    updated: "4 ธ.ค. 2026",
    tech: ["Next.js", "Supabase"],
    links: [],
  },
  {
    slug: "pdf-to-speech",
    title: "PDF เป็นเสียง",
    tagline: "แปลงเอกสารเป็นไฟล์เสียงไทย ฟังระหว่างเดินทาง",
    description:
      "อัปโหลด PDF แล้วแปลงเป็นเสียงอ่านภาษาไทย เลือกความเร็วและเสียงผู้พูดได้",
    problem: "ไม่มีเวลาอ่านเอกสารยาว ๆ แต่มีเวลาฟังระหว่างเดินทาง",
    category: "เครื่องมือ",
    status: "live",
    free: true,
    emoji: "🔊",
    gradient: "g5",
    likes: 588,
    views: 4900,
    comments: 29,
    author: "kant",
    published: "15 พ.ย. 2026",
    updated: "30 พ.ย. 2026",
    tech: ["Next.js", "TTS API", "Vercel"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
  {
    slug: "thai-tax",
    title: "คำนวณภาษีไทย",
    tagline: "กรอกเงินเดือน แล้วเห็นภาษีที่ต้องจ่ายจริง",
    description:
      "คำนวณภาษีเงินได้บุคคลธรรมดาตามโครงสร้างภาษีไทย พร้อมแสดงว่าอยู่ขั้นไหนและลดหย่อนอะไรได้บ้าง",
    problem: "คนทั่วไปไม่รู้ว่าต้องจ่ายภาษีเท่าไหร่จนกว่าจะยื่นแบบ",
    category: "การเงิน",
    status: "live",
    free: true,
    emoji: "📊",
    gradient: "g6",
    likes: 512,
    views: 3800,
    comments: 21,
    author: "mintdev",
    published: "8 พ.ย. 2026",
    updated: "28 พ.ย. 2026",
    tech: ["React", "TypeScript"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
  {
    slug: "chess-3p",
    title: "หมากรุก 3 คน",
    tagline: "เกมหมากรุกที่เล่นได้พร้อมกันสามฝ่าย",
    description:
      "หมากรุกเวอร์ชันสามคนบนกระดานหกเหลี่ยม เล่นกับเพื่อนในเบราว์เซอร์ได้เลย",
    problem: "หมากรุกสองคนเล่นจนเบื่อ อยากได้ความวุ่นวายเพิ่ม",
    category: "เกม",
    status: "live",
    free: true,
    emoji: "♟",
    gradient: "g7",
    likes: 128,
    views: 1900,
    comments: 9,
    author: "kant",
    published: "1 ธ.ค. 2026",
    updated: "4 ธ.ค. 2026",
    tech: ["React", "Canvas"],
    links: [{ kind: "live", label: "เล่นเลย ↗", href: "#" }],
  },
  {
    slug: "ev-trip",
    title: "วางแผนทริป EV",
    tagline: "คำนวณเส้นทางและจุดชาร์จสำหรับรถไฟฟ้า",
    description:
      "ใส่จุดเริ่มต้นและปลายทาง ระบบคำนวณว่าแบตพอไหม และควรจอดชาร์จที่ไหน",
    problem: "คนใช้รถ EV กลัวแบตหมดกลางทาง จึงไม่กล้าออกต่างจังหวัด",
    category: "ท่องเที่ยว",
    status: "live",
    free: true,
    emoji: "🔌",
    gradient: "g8",
    likes: 96,
    views: 804,
    comments: 4,
    author: "mintdev",
    published: "2 ธ.ค. 2026",
    updated: "4 ธ.ค. 2026",
    tech: ["Next.js", "Map API"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
  {
    slug: "quotation",
    title: "สร้างใบเสนอราคา",
    tagline: "กรอกรายการ แล้วออก PDF สวย ๆ ได้ใน 1 นาที",
    description:
      "ฟรีแลนซ์ที่ต้องส่งใบเสนอราคาบ่อย ๆ กรอกรายการแล้วดาวน์โหลดเป็น PDF ได้ทันที",
    problem: "ทำใบเสนอราคาใน Word ทุกครั้ง เสียเวลาจัดหน้า",
    category: "ธุรกิจ",
    status: "building",
    free: true,
    emoji: "🏷",
    gradient: "g1",
    likes: 74,
    views: 620,
    comments: 2,
    author: "kant",
    published: "3 ธ.ค. 2026",
    updated: "4 ธ.ค. 2026",
    tech: ["Next.js", "PDF library"],
    links: [],
  },
  {
    slug: "bp-log",
    title: "บันทึกความดัน",
    tagline: "จดความดันโลหิต ตัวหนังสือใหญ่ ใช้ง่ายสำหรับผู้สูงอายุ",
    description:
      "บันทึกค่าความดันและชีพจร ดูกราฟย้อนหลังได้ ตัวหนังสือใหญ่และปุ่มใหญ่เป็นพิเศษ",
    problem: "คุณแม่ลืมบันทึกความดัน และแอปทั่วไปตัวหนังสือเล็กเกินไป",
    category: "สุขภาพ",
    status: "live",
    free: true,
    emoji: "🌿",
    gradient: "g4",
    likes: 63,
    views: 410,
    comments: 6,
    author: "naphat",
    published: "25 พ.ย. 2026",
    updated: "2 ธ.ค. 2026",
    tech: ["Next.js", "Supabase"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
  {
    slug: "exam-bank",
    title: "คลังข้อสอบ",
    tagline: "รวบรวมข้อสอบเก่า แยกตามวิชาและปี",
    description:
      "รวมข้อสอบเก่าที่นักศึกษาแชร์ไว้ ค้นตามวิชาและปีได้ พร้อมเฉลยจากผู้ที่เคยสอบ",
    problem: "ข้อสอบเก่ากระจายอยู่หลายที่ หาไม่เจอตอนใกล้สอบ",
    category: "การศึกษา",
    status: "building",
    free: true,
    emoji: "📚",
    gradient: "g2",
    likes: 248,
    views: 1900,
    comments: 18,
    author: "naphat",
    published: "18 พ.ย. 2026",
    updated: "3 ธ.ค. 2026",
    tech: ["Next.js", "Supabase", "Storage"],
    links: [],
  },
  {
    slug: "study-plan",
    title: "ตารางอ่านหนังสือ",
    tagline: "วางแผนอ่านก่อนสอบ แล้วติดตามความคืบหน้า",
    description:
      "ใส่ตารางสอบ แล้วระบบแตกเป็นแผนอ่านรายวัน พร้อมแถบความคืบหน้า",
    problem: "ตั้งใจจะอ่านแต่ไม่เคยทำตามแผนได้",
    category: "การศึกษา",
    status: "building",
    free: true,
    emoji: "🗓",
    gradient: "g5",
    likes: 96,
    views: 804,
    comments: 7,
    author: "naphat",
    published: "29 พ.ย. 2026",
    updated: "4 ธ.ค. 2026",
    tech: ["Next.js", "Supabase"],
    links: [],
  },
  {
    slug: "voice-notes",
    title: "จดโน้ตจากเสียงเรียน",
    tagline: "อัดเสียงในห้อง แล้วสรุปเป็นโน้ตให้อัตโนมัติ",
    description:
      "อัดเสียงเลกเชอร์แล้วให้ระบบถอดเสียงและสรุปเป็นโน้ตสั้น ๆ พร้อมหัวข้อ",
    problem: "จดตามอาจารย์ไม่ทัน เลยไม่มีโน้ตไว้อ่าน",
    category: "การศึกษา",
    status: "idea",
    free: true,
    emoji: "✍️",
    gradient: "g10",
    likes: 34,
    views: 210,
    comments: 3,
    author: "naphat",
    published: "4 ธ.ค. 2026",
    updated: "4 ธ.ค. 2026",
    tech: ["Whisper API"],
    links: [],
  },
  {
    slug: "flashcard-master",
    title: "แฟลชการ์ดทบทวน",
    tagline: "สร้างการ์ดคำถาม–คำตอบ แล้วให้ระบบจัดคิวทบทวนให้",
    description:
      "สร้างชุดแฟลชการ์ดของตัวเอง ระบบจะคำนวณว่าควรทบทวนการ์ดไหนตอนไหนตาม spaced repetition",
    problem: "อ่านหนังสือแล้วลืม ต้องกลับมาอ่านซ้ำโดยไม่รู้ว่าควรอ่านอันไหนก่อน",
    category: "การศึกษา",
    status: "live",
    free: true,
    emoji: "🃏",
    gradient: "g3",
    likes: 187,
    views: 1400,
    comments: 11,
    author: "naphat",
    published: "10 พ.ย. 2026",
    updated: "1 ธ.ค. 2026",
    tech: ["Next.js", "LocalStorage"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
  {
    slug: "gpa-calc",
    title: "คำนวณเกรดเฉลี่ย",
    tagline: "ใส่เกรดแต่ละวิชา แล้วเห็น GPA ที่จะได้",
    description:
      "คำนวณเกรดเฉลี่ยสะสม และลองสมมติว่าถ้าได้เกรดนี้ในเทอมหน้า GPA จะเป็นเท่าไหร่",
    problem: "ไม่รู้ว่าต้องได้เกรดเท่าไหร่ถึงจะดึง GPA ขึ้นได้",
    category: "การศึกษา",
    status: "live",
    free: true,
    emoji: "🧮",
    gradient: "g6",
    likes: 142,
    views: 1100,
    comments: 5,
    author: "naphat",
    published: "5 พ.ย. 2026",
    updated: "20 พ.ย. 2026",
    tech: ["React", "TypeScript"],
    links: [{ kind: "live", label: "เปิดเว็บไซต์ ↗", href: "#" }],
  },
];

export const statusMeta: Record<
  ProjectStatus,
  { label: string; className: string }
> = {
  live: { label: "ใช้งานได้", className: "live" },
  building: { label: "กำลังพัฒนา", className: "build" },
  idea: { label: "ไอเดีย", className: "idea" },
};

export const comments: Comment[] = [
  {
    id: "c1",
    author: "pom",
    name: "ปอ",
    initial: "ป",
    avatar: ["#38a3f2", "#12a8a0"],
    time: "2 ชั่วโมงที่แล้ว",
    body:
      "ใช้ติวสอบไฟนอลแล้วครับ ออกข้อสอบตรงกับที่อาจารย์เน้นเลย ประหยัดเงินซื้อแอปไปหลายร้อย",
    likes: 12,
  },
  {
    id: "c2",
    author: "naphat",
    name: "นภัส",
    initial: "น",
    avatar: ["#1a6ef5", "#8b5cf6"],
    time: "1 ชั่วโมงที่แล้ว",
    body: "ขอบคุณครับ! ตอนนี้กำลังทำโหมด “ติวเป็นกลุ่ม” อยู่ น่าจะออกภายในเดือนนี้",
    likes: 5,
    isCreator: true,
    replies: [
      {
        id: "c2r1",
        author: "pom",
        name: "ปอ",
        initial: "ป",
        avatar: ["#38a3f2", "#12a8a0"],
        time: "45 นาทีที่แล้ว",
        body: "รอเลยครับ 🙌",
        likes: 0,
      },
    ],
  },
  {
    id: "c3",
    author: "arm",
    name: "อาร์ม",
    initial: "อ",
    avatar: ["#0f9d58", "#38a3f2"],
    time: "เมื่อวานนี้",
    body: "อ่าน PDF ภาษาไทยได้แม่นไหมครับ? ลองกับไฟล์สแกนแล้วบ้างหรือยัง",
    likes: 3,
  },
];

/* ---------------- helpers ---------------- */

export function getProject(slug: string): Project | undefined {
  return projects.find((p) => p.slug === slug);
}

export function getDeveloper(username: string): Developer | undefined {
  return developers.find((d) => d.username === username);
}

export function projectsByAuthor(username: string): Project[] {
  return projects.filter((p) => p.author === username);
}

export function formatCount(n: number): string {
  if (n >= 1000) {
    const v = n / 1000;
    return `${v % 1 === 0 ? v : v.toFixed(1)}k`;
  }
  return String(n);
}

export function featuredProject(): Project {
  return projects.find((p) => p.pinned) ?? projects[0];
}

export function popularProjects(limit = 6): Project[] {
  return [...projects].sort((a, b) => b.likes - a.likes).slice(0, limit);
}

export function newestProjects(limit = 4): Project[] {
  const order = [
    "voice-notes",
    "ev-trip",
    "quotation",
    "bp-log",
    "chess-3p",
    "study-plan",
  ];
  const list = order
    .map((slug) => projects.find((p) => p.slug === slug))
    .filter((p): p is Project => Boolean(p));
  return list.slice(0, limit);
}
