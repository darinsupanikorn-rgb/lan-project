/* ============================================================
   Brand — ชิ้นส่วนเอกลักษณ์ของ "ลาน."
   ทุกชิ้นเป็น server component: ไม่มี JavaScript ส่งไปที่เครื่องผู้ใช้
   แอนิเมชันทั้งหมดเป็น CSS และหยุดเองถ้าเครื่องตั้ง "ลดการเคลื่อนไหว"
   ============================================================ */
import Link from "@/components/Link";
import type { ProjectView } from "@/lib/queries";

/* ---------- เลขไทย: 1 → "๐๑" ---------- */
const TH_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
export function thaiNum(n: number, width = 2) {
  return String(n)
    .padStart(width, "0")
    .replace(/\d/g, (d) => TH_DIGITS[Number(d)]);
}

/* ---------- แถบตัววิ่ง (ดำ) ---------- */
const TICKER = [
  "ที่รวมโปรเจคคนไทย",
  "มีปัญหา? ค้นด้วยปัญหาได้เลย",
  "มีทางแก้? ลงโปรเจคฟรี",
  "เขียนเอง หรือใช้ AI ช่วย ก็ลงได้",
  "MADE IN THAILAND",
];

export function BrandTicker({ items = TICKER }: { items?: string[] }) {
  // วางข้อความ 4 ชุดต่อกัน แล้วเลื่อนไป 1 ชุด (25%) = วนได้ไม่มีรอยต่อ
  // 4 ชุดยาวพอให้เต็มจอกว้างๆ (จอคอมใหญ่) ตลอดเวลา ไม่มีช่วงว่างท้ายแถบ
  const run = items.map((t, i) => (
    <span key={i} className="bt-item">
      {t}
      <span className="bt-dot" />
    </span>
  ));
  return (
    <div className="brand-ticker" role="note" aria-label={items.join(" · ")}>
      <div className="bt-track" aria-hidden="true">
        {run}
        {run}
        {run}
        {run}
      </div>
    </div>
  );
}

/* ---------- หัวข้อมีเลขลำดับ: "๐๑ —— คำโปรย" + หัวข้อใหญ่ ---------- */
export function BrandHead({
  num,
  kicker,
  title,
  href,
  moreLabel = "ดูทั้งหมด ›",
  dark = false,
  id,
}: {
  num: number;
  id?: string;
  kicker: string;
  title: React.ReactNode;
  href?: string;
  moreLabel?: string;
  dark?: boolean;
}) {
  return (
    <div className={`brand-head${dark ? " is-dark" : ""}`}>
      <div className="bh-kicker">
        {num > 0 && (
          <>
            <span className="bh-num">{thaiNum(num)}</span>
            <span className="bh-line" aria-hidden="true" />
          </>
        )}
        {kicker}
      </div>
      <div className="bh-row">
        <h2 id={id}>{title}</h2>
        {href && (
          <Link className="more" href={href}>
            {moreLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

/* ---------- ลายประดับสุรินทร์: ช้าง ปราสาท พิณ บั้งไฟ ----------
   เส้นหนาเท่าไอคอน + จุดส้มหนึ่งจุด (จุดเดียวกับโลโก้ "ลาน.") */
type MotifName = "elephant" | "prasat" | "phin" | "rocket";
const MOTIF: Record<MotifName, { d: string; dot: [number, number] }> = {
  elephant: {
    d:
      "M30 156V112Q30 72 76 70H118Q152 68 166 94Q174 110 174 130Q174 148 186 148Q194 148 194 140" +
      "M160 156Q160 136 158 122M30 156H50V136H66V156M108 156H124V136M124 136H140V156H160" +
      "M124 84Q104 96 114 124Q134 124 142 102M160 120Q166 130 178 128",
    dot: [152, 95],
  },
  prasat: {
    d:
      "M36 176H164M46 176V164H154V176M60 164V114H140V164M88 164V134Q100 118 112 134V164" +
      "M66 114V99H134V114M74 99V86H126V99M82 86V75H118V86M88 75V65H112V75M92 65Q100 40 100 26Q100 40 108 65" +
      "M60 114L52 106M140 114L148 106M74 99L68 92M126 99L132 92",
    dot: [100, 20],
  },
  phin: {
    d:
      "M100 188Q70 184 70 152Q70 122 100 120Q130 122 130 152Q130 184 100 188ZM94 120V42M106 120V42" +
      "M94 42Q90 24 104 16Q118 12 114 28M94 52H84M94 66H84M106 59H116M98 176V46M102 176V46",
    dot: [100, 152],
  },
  rocket: {
    d:
      "M88 150V44H112V150ZM88 44L100 14L112 44M88 74H112M88 104H112M88 134H112" +
      "M100 84L106 89L100 94L94 89ZM100 114L106 119L100 124L94 119ZM100 150V196M88 150L78 166M112 150L122 166",
    dot: [100, 162],
  },
};

export function Motif({
  name,
  size = 160,
  rotate = 0,
  className = "",
}: {
  name: MotifName;
  size?: number;
  rotate?: number;
  className?: string;
}) {
  const m = MOTIF[name];
  return (
    <svg
      className={`motif ${className}`}
      width={size}
      height={size}
      viewBox="0 0 200 200"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={`rotate(${rotate} 100 100)`}>
        <path className="motif-line" d={m.d} />
        <circle className="motif-dot" cx={m.dot[0]} cy={m.dot[1]} r="6" />
      </g>
    </svg>
  );
}

/* ---------- ตราวงกลม "ที่รวมโปรเจคคนไทย • LAN PROJECTS • MADE IN TH" ---------- */
export function BrandSeal({ size = 112, id = "seal" }: { size?: number; id?: string }) {
  return (
    <svg className="brand-seal" width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <path id={`ring-${id}`} d="M60,60 m-47,0 a47,47 0 1,1 94,0 a47,47 0 1,1 -94,0" />
      </defs>
      <g className="seal-spin">
        <text fontSize="10" fontWeight="600" letterSpacing="0.6">
          <textPath href={`#ring-${id}`} textLength="292" lengthAdjust="spacing">
            ที่รวมโปรเจคคนไทย • LAN PROJECTS • MADE IN TH •
          </textPath>
        </text>
      </g>
      <circle cx="60" cy="60" r="33" fill="none" className="seal-ring" />
      <text x="58" y="68" textAnchor="middle" fontSize="24" fontWeight="700">
        ลาน
      </text>
      <circle cx="84" cy="64" r="4" className="seal-dot" />
    </svg>
  );
}

/* ---------- "ปัญหา → ทางแก้" ----------
   ใช้ช่อง problem ที่เจ้าของโปรเจคเขียนเอง (โปรเจคเก่าที่ยังไม่ได้กรอก จะไม่ถูกเลือกมาแสดง) */
export function pickProblemFix(lists: ProjectView[][], max = 4) {
  const seen = new Set<string>();
  const out: ProjectView[] = [];
  for (const list of lists) {
    for (const p of list) {
      if (out.length >= max) return out;
      if (seen.has(p.id) || !p.problem?.trim()) continue;
      seen.add(p.id);
      out.push(p);
    }
  }
  return out;
}

export function ProblemFix({ items, num }: { items: ProjectView[]; num: number }) {
  if (items.length === 0) return null;
  return (
    <section className="problem-fix" aria-labelledby="pf-title">
      <div className="pf-inner">
        <div className="pf-intro">
          <BrandHead num={num} kicker="ลานทำงานแบบนี้" title={<span id="pf-title">ปัญหา <span className="nowrap">→ ทางแก้</span></span>} dark />
          <p>ทุกโปรเจคบนลานเริ่มจากปัญหาจริงของใครสักคน ค้นด้วยปัญหาได้เลย ไม่ต้องรู้ชื่อแอป</p>
          <Link className="btn pf-cta" href="/search">
            ค้นด้วยปัญหา
          </Link>
        </div>
        <ol className="pf-list">
          {items.map((p, i) => (
            <li key={p.id}>
              <Link href={`/p/${p.slug}`} className="pf-item">
                <span className="pf-num">{thaiNum(i + 1)}</span>
                <span className="pf-problem">
                  <small>ปัญหา</small>
                  <span className="pf-quote">“{p.problem.trim()}”</span>
                </span>
                <span className="pf-fix">
                  {p.coverUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img className="pf-thumb" src={p.coverUrl} alt="" loading="lazy" />
                  ) : (
                    <span className={`pf-thumb ${p.gradient}`} aria-hidden="true" />
                  )}
                  <span className="pf-fix-text">
                    <small>ทางแก้</small>
                    <b>{p.title}</b>
                    <span className="pf-cat">{p.category}</span>
                  </span>
                  <span className="pf-go" aria-hidden="true">
                    →
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ---------- ลานเป็นของทุกคน ---------- */
export function Manifesto({ num }: { num: number }) {
  return (
    <section className="manifesto">
      <div className="mf-text">
        <BrandHead
          num={num}
          kicker="ลานเป็นของทุกคน"
          title={
            <>
              มีปัญหา หรือมีทางแก้
              <br />
              ก็มาที่ลาน
            </>
          }
        />
        <p className="mf-line">
          <b>เขียนเอง หรือให้ AI ช่วย — ลานไม่ถาม</b>
          <br />
          ขอแค่แก้ปัญหาได้จริง
        </p>
      </div>
      <Link className="mf-door" href="/search">
        <small>มีปัญหา</small>
        <b>ค้นด้วยปัญหา ไม่ต้องรู้ชื่อแอป</b>
        <span aria-hidden="true">→</span>
      </Link>
      <Link className="mf-door is-blue" href="/new">
        <small>มีทางแก้</small>
        <b>ลงโปรเจคฟรี ให้คนที่เจอปัญหาเจอคุณ</b>
        <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}

/* ---------- หน้าจอตอนเปิดแอป ----------
   โชว์ครั้งแรกที่เปิดเว็บ/แอปในแต่ละรอบ (ปิดแท็บแล้วเปิดใหม่ถึงจะเห็นอีก)
   เป็น HTML + CSS ล้วน: หน้าเว็บโหลดอยู่ข้างหลังไปพร้อมกัน ไม่ได้ทำให้ช้าลง
   ราว 1.3 วินาทีก็จางหายเอง และไม่บังการกด (pointer-events: none) */
export function Splash() {
  return (
    <div className="lan-splash" aria-hidden="true">
      <div className="ls-center">
        <div className="ls-seal">
          <BrandSeal size={168} id="splash" />
        </div>
        <div className="ls-word">
          ลาน<span className="ls-dot" />
        </div>
        <div className="ls-tag">ที่รวมโปรเจคคนไทย</div>
      </div>
      <div className="ls-foot">มีปัญหา หรือมีทางแก้ ก็มาที่ลาน</div>
    </div>
  );
}

/* ---------- ไอคอนผู้ช่วย AI ของลาน ----------
   กล่องมนสีน้ำเงิน + ประกายดาวขาว + จุดส้ม (ใช้แทนตัวอักษร ✦ ที่ขึ้นไม่สวยในบางเครื่อง) */
export function AiMark({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={`ai-mark${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="12" fill="#2251e8" />
      <path
        d="M18 9.5c.6 4.6 2.6 6.9 7.5 7.6-4.9.7-6.9 3-7.5 7.6-.6-4.6-2.6-6.9-7.5-7.6 4.9-.7 6.9-3 7.5-7.6Z"
        fill="#fff"
      />
      <path d="M26.5 23c.3 2 1.1 2.9 3 3.2-1.9.3-2.7 1.2-3 3.2-.3-2-1.1-2.9-3-3.2 1.9-.3 2.7-1.2 3-3.2Z" fill="#fff" opacity=".85" />
      <circle cx="30.5" cy="10" r="3" fill="#f06a1d" />
    </svg>
  );
}

/* หัวหน้าแชทบอท: ใช้ทั้งตอนเข้าระบบแล้วและผู้มาเยือน */
export function AiIntro() {
  return (
    <div className="ai-intro">
      <AiMark size={56} />
      <div className="ai-intro-kicker">
        <span className="bhero-dot" aria-hidden="true" />
        ผู้ช่วยของลาน
      </div>
      <h1 className="ai-intro-title">
        มีปัญหาอะไร
        <br />
        ถามลานได้เลย
      </h1>
      <p className="ai-intro-sub">
        เล่าปัญหาที่เจอ เดี๋ยวช่วยหาโปรเจคที่แก้ได้ หรือถามวิธีใช้ลานก็ได้ — เลือกคำถามด้านล่าง หรือพิมพ์เอง
      </p>
    </div>
  );
}

/* ---------- แบนเนอร์หัวหน้า (ใช้ซ้ำทุกหน้าใน) ----------
   ต้องวาง "นอก" <main> เพื่อให้พื้นยาวชิดขอบจอ ส่วนตัวหนังสือข้างในยังตรงแนวกับเนื้อหา
   tone: dark = พื้นกรมท่า · blue = พื้นน้ำเงินแบรนด์ / width: ให้ตรงกับคอลัมน์เนื้อหาของหน้านั้น */
export function PageBanner({
  kicker,
  title,
  sub,
  tone = "dark",
  width = "wide",
  children,
}: {
  kicker: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "dark" | "blue";
  width?: "wide" | "narrow";
  children?: React.ReactNode;
}) {
  return (
    <header className={`apps-banner page-banner is-${tone}`}>
      <div className={`ab-inner${width === "narrow" ? " is-narrow" : ""}`}>
        <div className="ab-kicker">
          <span className="bhero-dot" aria-hidden="true" />
          {kicker}
        </div>
        <h1 className="ab-title">{title}</h1>
        {sub && <p className="ab-sub">{sub}</p>}
        {children}
      </div>
    </header>
  );
}
