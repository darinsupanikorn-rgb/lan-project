"use client";

import { useState } from "react";

type Org = {
  id: string;
  th: string;
  en: string;
  fn: string;
  tip: string;
  show: "both" | "animal" | "plant";
};

const ORGS: Org[] = [
  { id: "membrane", th: "เยื่อหุ้มเซลล์", en: "Cell membrane", fn: "ควบคุมสิ่งที่เข้า–ออกจากเซลล์", tip: "เหมือนประตูทางเข้า", show: "both" },
  { id: "cytoplasm", th: "ไซโทพลาซึม", en: "Cytoplasm", fn: "ของเหลวที่ออร์แกเนลล์ลอยอยู่", tip: "เหมือนน้ำในห้อง", show: "both" },
  { id: "nucleus", th: "นิวเคลียส", en: "Nucleus", fn: "ศูนย์บัญชาการ เก็บ DNA", tip: "สมองของเซลล์", show: "both" },
  { id: "nucleolus", th: "นิวคลีโอลัส", en: "Nucleolus", fn: "สร้างไรโบโซม", tip: "โรงงานสร้างไรโบโซมในนิวเคลียส", show: "both" },
  { id: "mitochondria", th: "ไมโทคอนเดรีย", en: "Mitochondria", fn: "สร้างพลังงาน (ATP)", tip: "โรงไฟฟ้าของเซลล์", show: "both" },
  { id: "ribosome", th: "ไรโบโซม", en: "Ribosome", fn: "สังเคราะห์โปรตีน", tip: "โรงงานผลิตโปรตีน", show: "both" },
  { id: "er", th: "ร่างแหเอนโดพลาสมิก", en: "Endoplasmic reticulum", fn: "ผลิตและขนส่งสารในเซลล์", tip: "ทางด่วนของเซลล์", show: "both" },
  { id: "golgi", th: "กอลจิบอดี", en: "Golgi apparatus", fn: "คัดแยกและบรรจุโปรตีน", tip: "ไปรษณีย์ของเซลล์", show: "both" },
  { id: "lysosome", th: "ไลโซโซม", en: "Lysosome", fn: "ย่อยของเสียและสารแปลกปลอม", tip: "โรงย่อยขยะ", show: "animal" },
  { id: "centriole", th: "เซนทริโอล", en: "Centriole", fn: "ช่วยจัดโครโมโซมตอนแบ่งเซลล์", tip: "เข็มทิศตอนแบ่งตัว", show: "animal" },
  { id: "vacuole", th: "แวคิวโอล", en: "Vacuole", fn: "เก็บน้ำ ของเหลว และของเสีย", tip: "ถังเก็บน้ำของเซลล์พืช", show: "plant" },
  { id: "chloroplast", th: "คลอโรพลาสต์", en: "Chloroplast", fn: "สังเคราะห์แสง ผลิตอาหาร", tip: "โรงครัวพลังงานแสงอาทิตย์", show: "plant" },
  { id: "cellwall", th: "ผนังเซลล์", en: "Cell wall", fn: "โครงแข็งรองรับเซลล์พืช", tip: "กำแพงล้อมรอบเซลล์", show: "plant" },
];

/* ตำแหน่งของแต่ละออร์แกเนลล์บนภาพ (พิกัด SVG 400×300) สำหรับป้ายลอย */
const POS: Record<string, { x: number; y: number }> = {
  membrane: { x: 200, y: 42 },
  cytoplasm: { x: 66, y: 214 },
  nucleus: { x: 145, y: 88 },
  nucleolus: { x: 145, y: 196 },
  er: { x: 232, y: 106 },
  golgi: { x: 316, y: 92 },
  mitochondria: { x: 318, y: 188 },
  ribosome: { x: 244, y: 214 },
  lysosome: { x: 252, y: 252 },
  centriole: { x: 186, y: 252 },
  vacuole: { x: 290, y: 150 },
  chloroplast: { x: 100, y: 86 },
  cellwall: { x: 200, y: 26 },
};

export default function CellExplorer() {
  const [mode, setMode] = useState<"animal" | "plant">("animal");
  const [selected, setSelected] = useState("nucleus");

  const list = ORGS.filter((o) => o.show === "both" || o.show === mode);
  const cur = ORGS.find((o) => o.id === selected) ?? ORGS[0];

  const hit = (id: string, base = "") => ({
    className: `${base} org ${selected === id ? "on" : ""}`.trim(),
    onClick: () => setSelected(id),
  });

  return (
    <div className="cell">
      <div className="chip-row">
        <button
          type="button"
          className={`q-chip ${mode === "animal" ? "on" : ""}`}
          onClick={() => { setMode("animal"); setSelected("nucleus"); }}
        >
          เซลล์สัตว์
        </button>
        <button
          type="button"
          className={`q-chip ${mode === "plant" ? "on" : ""}`}
          onClick={() => { setMode("plant"); setSelected("chloroplast"); }}
        >
          เซลล์พืช
        </button>
      </div>

      <div className="cell-stage">
        <svg viewBox="0 0 400 300" className="cell-svg" role="img" aria-label="แบบจำลองเซลล์">
          <defs>
            <radialGradient id="cytoGrad" cx="40%" cy="35%" r="80%">
              <stop offset="0%" stopColor="var(--cell-1)" />
              <stop offset="100%" stopColor="var(--cell-2)" />
            </radialGradient>
          </defs>

          {mode === "plant" && (
            <rect x="10" y="10" width="380" height="280" rx="46" {...hit("cellwall", "cell-wall")} />
          )}

          <path
            d="M200 24 C 302 24, 380 88, 380 150 C 380 220, 300 278, 200 278 C 100 278, 20 220, 20 150 C 20 88, 98 24, 200 24 Z"
            {...hit("membrane", "cell-membrane")}
          />
          <path
            d="M200 34 C 296 34, 369 94, 369 150 C 369 214, 294 268, 200 268 C 106 268, 31 214, 31 150 C 31 94, 104 34, 200 34 Z"
            fill="url(#cytoGrad)"
            {...hit("cytoplasm")}
          />

          {mode === "plant" && (
            <g {...hit("vacuole")}>
              <circle cx="290" cy="165" r="66" className="org-vacuole" />
              <circle cx="272" cy="150" r="20" className="org-vacuole-hi" />
            </g>
          )}

          {/* นิวเคลียส */}
          <g {...hit("nucleus")}>
            <circle cx="145" cy="140" r="54" className="org-nucleus" />
            <circle cx="145" cy="140" r="44" className="org-nucleus-in" />
            <ellipse cx="130" cy="122" rx="17" ry="9" className="org-nucleus-hi" transform="rotate(-25 130 122)" />
          </g>
          <g {...hit("nucleolus")}>
            <circle cx="145" cy="140" r="16" className="org-nucleolus" />
          </g>

          {/* ER */}
          <g {...hit("er")}>
            <path d="M190 96 C 220 82, 236 104, 216 116 C 240 120, 236 146, 210 144" className="org-er" />
            <path d="M192 168 C 220 176, 238 156, 214 148" className="org-er" />
          </g>

          {/* กอลจิบอดี */}
          <g {...hit("golgi")}>
            <path d="M286 82 C 306 76, 326 82, 334 94" className="org-golgi" />
            <path d="M284 92 C 304 86, 326 92, 332 104" className="org-golgi" />
            <path d="M282 102 C 302 96, 324 102, 330 114" className="org-golgi" />
          </g>

          {/* ไมโทคอนเดรีย */}
          {[[318, 190, 18], [120, 232, -12], [322, 238, 8]].map(([x, y, rot], i) => (
            <g key={i} transform={`translate(${x} ${y}) rotate(${rot})`} {...hit("mitochondria")}>
              <ellipse rx="30" ry="15" className="org-mito" />
              <path d="M-20 -6 C -12 4, -4 -8, 4 4 C 10 10, 16 -2, 22 6" className="org-mito-c" />
            </g>
          ))}

          {/* ไรโบโซม */}
          <g {...hit("ribosome")}>
            {[[210, 70], [226, 84], [198, 78], [246, 190], [258, 176], [232, 206], [96, 96], [84, 110]].map(
              ([x, y], i) => (
                <circle key={i} cx={x} cy={y} r="3.2" className="org-ribo" />
              ),
            )}
          </g>

          {mode === "animal" && (
            <>
              <g {...hit("lysosome")}>
                <circle cx="270" cy="228" r="12" className="org-lyso" />
                <circle cx="246" cy="244" r="9" className="org-lyso" />
              </g>
              <g {...hit("centriole")}>
                <rect x="176" y="232" width="22" height="7" rx="3" className="org-cent" transform="rotate(-18 187 235)" />
                <rect x="182" y="242" width="22" height="7" rx="3" className="org-cent" transform="rotate(-18 193 245)" />
              </g>
            </>
          )}

          {mode === "plant" && (
            <g {...hit("chloroplast")}>
              {[[110, 86, -20], [86, 190, 16], [206, 240, -8]].map(([x, y, rot], i) => (
                <g key={i} transform={`translate(${x} ${y}) rotate(${rot})`}>
                  <ellipse rx="24" ry="13" className="org-chloro" />
                  <path d="M-14 0 h28 M-8 -4 h6 M-8 4 h6 M2 -4 h6 M2 4 h6" className="org-chloro-c" />
                </g>
              ))}
            </g>
          )}
        </svg>

        {(() => {
          const p = POS[cur.id] ?? { x: 200, y: 150 };
          const left = Math.min(82, Math.max(18, (p.x / 400) * 100));
          const top = (p.y / 300) * 100;
          const below = p.y < 90;
          return (
            <div
              className={`cell-callout ${below ? "below" : ""}`}
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              <b>{cur.th}</b>
              <span>{cur.fn}</span>
            </div>
          );
        })()}
      </div>

      <div className="cell-chips">
        {list.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`cell-chip ${selected === o.id ? "on" : ""}`}
            onClick={() => setSelected(o.id)}
          >
            {o.th}
          </button>
        ))}
      </div>

      <div className="cell-detail">
        <div>
          <h2>{cur.th}</h2>
          <em>{cur.en}</em>
        </div>
        <p>{cur.fn}</p>
        <p className="cell-tip">💡 {cur.tip}</p>
      </div>
    </div>
  );
}
