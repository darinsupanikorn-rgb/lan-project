"use client";

import { useState } from "react";

type Cat =
  | "alkali"
  | "alkaline"
  | "transition"
  | "post"
  | "metalloid"
  | "nonmetal"
  | "halogen"
  | "noble";

type El = {
  n: number;
  s: string;
  en: string;
  th: string;
  mass: number;
  cat: Cat;
  group: number;
  period: number;
  shells: number[];
  tip: string;
};

const CATS: Record<Cat, string> = {
  alkali: "โลหะอัลคาไล",
  alkaline: "โลหะอัลคาไลน์เอิร์ธ",
  transition: "โลหะทรานซิชัน",
  post: "โลหะหลังทรานซิชัน",
  metalloid: "กึ่งโลหะ",
  nonmetal: "อโลหะ",
  halogen: "ฮาโลเจน",
  noble: "แก๊สมีตระกูล",
};

const E: El[] = [
  { n: 1, s: "H", en: "Hydrogen", th: "ไฮโดรเจน", mass: 1.008, cat: "nonmetal", group: 1, period: 1, shells: [1], tip: "เบาที่สุดในจักรวาล ลอยขึ้นฟ้า" },
  { n: 2, s: "He", en: "Helium", th: "ฮีเลียม", mass: 4.003, cat: "noble", group: 18, period: 1, shells: [2], tip: "ใช้เติมลูกโป่งลอยได้" },
  { n: 3, s: "Li", en: "Lithium", th: "ลิเทียม", mass: 6.94, cat: "alkali", group: 1, period: 2, shells: [2, 1], tip: "อยู่ในแบตเตอรี่มือถือ" },
  { n: 4, s: "Be", en: "Beryllium", th: "เบริลเลียม", mass: 9.012, cat: "alkaline", group: 2, period: 2, shells: [2, 2], tip: "เบาและแข็ง ใช้ในเครื่องบิน" },
  { n: 5, s: "B", en: "Boron", th: "โบรอน", mass: 10.81, cat: "metalloid", group: 13, period: 2, shells: [2, 3], tip: "ใส่ในน้ำยาซักผ้าและแก้วทนความร้อน" },
  { n: 6, s: "C", en: "Carbon", th: "คาร์บอน", mass: 12.011, cat: "nonmetal", group: 14, period: 2, shells: [2, 4], tip: "พื้นฐานของชีวิต เพชรและดินสอก็คือคาร์บอน" },
  { n: 7, s: "N", en: "Nitrogen", th: "ไนโตรเจน", mass: 14.007, cat: "nonmetal", group: 15, period: 2, shells: [2, 5], tip: "เกือบ 80% ของอากาศที่เราหายใจ" },
  { n: 8, s: "O", en: "Oxygen", th: "ออกซิเจน", mass: 15.999, cat: "nonmetal", group: 16, period: 2, shells: [2, 6], tip: "เราหายใจเข้าไปเพื่อเผาผลาญอาหาร" },
  { n: 9, s: "F", en: "Fluorine", th: "ฟลูออรีน", mass: 19.0, cat: "halogen", group: 17, period: 2, shells: [2, 7], tip: "อยู่ในยาสีฟัน (ฟลูออไรด์)" },
  { n: 10, s: "Ne", en: "Neon", th: "นีออน", mass: 20.18, cat: "noble", group: 18, period: 2, shells: [2, 8], tip: "หลอดไฟนีออนสีส้มแดง" },
  { n: 11, s: "Na", en: "Sodium", th: "โซเดียม", mass: 22.99, cat: "alkali", group: 1, period: 3, shells: [2, 8, 1], tip: "ครึ่งหนึ่งของเกลือแกง" },
  { n: 12, s: "Mg", en: "Magnesium", th: "แมกนีเซียม", mass: 24.31, cat: "alkaline", group: 2, period: 3, shells: [2, 8, 2], tip: "ธาตุที่ทำให้ไฟลุกขาวสว่าง" },
  { n: 13, s: "Al", en: "Aluminium", th: "อะลูมิเนียม", mass: 26.98, cat: "post", group: 13, period: 3, shells: [2, 8, 3], tip: "ฟอยล์ห่ออาหารและปีกเครื่องบิน" },
  { n: 14, s: "Si", en: "Silicon", th: "ซิลิคอน", mass: 28.09, cat: "metalloid", group: 14, period: 3, shells: [2, 8, 4], tip: "หัวใจของชิปคอมพิวเตอร์" },
  { n: 15, s: "P", en: "Phosphorus", th: "ฟอสฟอรัส", mass: 30.97, cat: "nonmetal", group: 15, period: 3, shells: [2, 8, 5], tip: "อยู่ในหัวไม้ขีดและกระดูก" },
  { n: 16, s: "S", en: "Sulfur", th: "กำมะถัน", mass: 32.06, cat: "nonmetal", group: 16, period: 3, shells: [2, 8, 6], tip: "สีเหลือง กลิ่นแรง แถวภูเขาไฟ" },
  { n: 17, s: "Cl", en: "Chlorine", th: "คลอรีน", mass: 35.45, cat: "halogen", group: 17, period: 3, shells: [2, 8, 7], tip: "อีกครึ่งของเกลือแกง ใช้ฆ่าเชื้อในน้ำ" },
  { n: 18, s: "Ar", en: "Argon", th: "อาร์กอน", mass: 39.95, cat: "noble", group: 18, period: 3, shells: [2, 8, 8], tip: "ใช้เป็นแก๊สในหลอดไฟและงานเชื่อม" },
  { n: 19, s: "K", en: "Potassium", th: "โพแทสเซียม", mass: 39.1, cat: "alkali", group: 1, period: 4, shells: [2, 8, 8, 1], tip: "ในกล้วยและปุ๋ย" },
  { n: 20, s: "Ca", en: "Calcium", th: "แคลเซียม", mass: 40.08, cat: "alkaline", group: 2, period: 4, shells: [2, 8, 8, 2], tip: "กระดูกและหินปูน" },
  { n: 21, s: "Sc", en: "Scandium", th: "สแกนเดียม", mass: 44.96, cat: "transition", group: 3, period: 4, shells: [2, 8, 9, 2], tip: "โลหะเบาที่ผสมในอลูมิเนียม" },
  { n: 22, s: "Ti", en: "Titanium", th: "ไทเทเนียม", mass: 47.87, cat: "transition", group: 4, period: 4, shells: [2, 8, 10, 2], tip: "แข็ง เบา ทนสนิม ใช้ทำข้อต่อกระดูก" },
  { n: 23, s: "V", en: "Vanadium", th: "วาเนเดียม", mass: 50.94, cat: "transition", group: 5, period: 4, shells: [2, 8, 11, 2], tip: "ทำให้เหล็กเหนียวขึ้น" },
  { n: 24, s: "Cr", en: "Chromium", th: "โครเมียม", mass: 52.0, cat: "transition", group: 6, period: 4, shells: [2, 8, 13, 1], tip: "อยู่ในเหล็กกล้าไร้สนิมและขอบครัวโครเมียม" },
  { n: 25, s: "Mn", en: "Manganese", th: "แมงกานีส", mass: 54.94, cat: "transition", group: 7, period: 4, shells: [2, 8, 13, 2], tip: "ใช้ทำถ่านไฟฉายและเหล็กกล้า" },
  { n: 26, s: "Fe", en: "Iron", th: "เหล็ก", mass: 55.85, cat: "transition", group: 8, period: 4, shells: [2, 8, 14, 2], tip: "ในเลือดของเราช่วยขนออกซิเจน" },
  { n: 27, s: "Co", en: "Cobalt", th: "โคบอลต์", mass: 58.93, cat: "transition", group: 9, period: 4, shells: [2, 8, 15, 2], tip: "ให้สีฟ้าในเครื่องปั้นดินเผาและแบตเตอรี่" },
  { n: 28, s: "Ni", en: "Nickel", th: "นิกเกิล", mass: 58.69, cat: "transition", group: 10, period: 4, shells: [2, 8, 16, 2], tip: "อยู่ในเหรียญและเหล็กกล้าไร้สนิม" },
  { n: 29, s: "Cu", en: "Copper", th: "ทองแดง", mass: 63.55, cat: "transition", group: 11, period: 4, shells: [2, 8, 18, 1], tip: "นำไฟฟ้าดี สายไฟจึงใช้ทองแดง" },
  { n: 30, s: "Zn", en: "Zinc", th: "สังกะสี", mass: 65.38, cat: "transition", group: 12, period: 4, shells: [2, 8, 18, 2], tip: "เคลือบเหล็กกันสนิม และเป็นแร่ธาตุในร่างกาย" },
  { n: 31, s: "Ga", en: "Gallium", th: "แกลเลียม", mass: 69.72, cat: "post", group: 13, period: 4, shells: [2, 8, 18, 3], tip: "ละลายแค่ในกามือ" },
  { n: 32, s: "Ge", en: "Germanium", th: "เจอร์เมเนียม", mass: 72.63, cat: "metalloid", group: 14, period: 4, shells: [2, 8, 18, 4], tip: "ใช้ในไฟเบอร์ออปติกและเซ็นเซอร์" },
  { n: 33, s: "As", en: "Arsenic", th: "สารหนู", mass: 74.92, cat: "metalloid", group: 15, period: 4, shells: [2, 8, 18, 5], tip: "เป็นพิษ แต่ใช้ในสารกึ่งตัวนำได้" },
  { n: 34, s: "Se", en: "Selenium", th: "ซีลีเนียม", mass: 78.97, cat: "nonmetal", group: 16, period: 4, shells: [2, 8, 18, 6], tip: "แร่ธาตุที่ร่างกายต้องการเล็กน้อย" },
  { n: 35, s: "Br", en: "Bromine", th: "โบรมีน", mass: 79.9, cat: "halogen", group: 17, period: 4, shells: [2, 8, 18, 7], tip: "ของเหลวสีน้ำตาลแดง กลิ่นฉุน" },
  { n: 36, s: "Kr", en: "Krypton", th: "คริปทอน", mass: 83.8, cat: "noble", group: 18, period: 4, shells: [2, 8, 18, 8], tip: "แก๊สหายาก ใช้ในหลอดไฟพิเศษ" },
];

function AtomModel({ shells }: { shells: number[] }) {
  const maxR = 58;
  const cx = 70;
  const cy = 70;

  return (
    <svg viewBox="0 0 140 140" className="atom" role="img" aria-label="แบบจำลองอะตอม">
      <circle cx={cx} cy={cy} r={7} className="atom-nuc" />
      <circle cx={cx - 3} cy={cy - 2} r={2.5} className="atom-p" />
      <circle cx={cx + 3} cy={cy + 2} r={2.5} className="atom-neu" />

      {shells.map((count, i) => {
        const rx = 16 + ((i + 1) * (maxR - 16)) / Math.max(1, shells.length);
        const ry = rx * 0.4;
        const dur = 9 + i * 4;
        return (
          <g key={i} transform={`rotate(${i * 55} ${cx} ${cy})`}>
            <ellipse cx={cx} cy={cy} rx={rx} ry={ry} className="atom-ring" />
            <g className="atom-spin" style={{ animationDuration: `${dur}s` }}>
              {Array.from({ length: Math.min(count, 18) }).map((_, k) => {
                const a = (Math.PI * 2 * k) / Math.min(count, 18);
                return (
                  <circle
                    key={k}
                    cx={cx + rx * Math.cos(a)}
                    cy={cy + ry * Math.sin(a)}
                    r={2.3}
                    className="atom-e"
                  />
                );
              })}
            </g>
          </g>
        );
      })}
    </svg>
  );
}

export default function PeriodicTable() {
  const [selected, setSelected] = useState<El | null>(E[0]);

  return (
    <div className="pt">
      <p className="pt-scope">
        ครอบคลุมธาตุ 1–36 (คาบที่ 1–4) · กดช่องใดก็ได้เพื่อดูโมเดลอะตอมและเทคนิคจำ
      </p>

      <div className="pt-grid-wrap">
        <div className="pt-grid" role="grid" aria-label="ตารางธาตุ">
          {E.map((e) => (
            <button
              key={e.n}
              type="button"
              className={`pt-cell el-${e.cat} ${selected?.n === e.n ? "on" : ""}`}
              style={{ gridColumn: e.group, gridRow: e.period }}
              onClick={() => setSelected(e)}
              aria-label={`ธาตุ ${e.th} (${e.s}) เลขอะตอม ${e.n}`}
            >
              <em>{e.n}</em>
              <b>{e.s}</b>
              <span>{e.th}</span>
            </button>
          ))}
        </div>
      </div>

      {selected && (
        <div className="pt-detail">
          <div className="pt-model-wrap">
            <AtomModel key={selected.n} shells={selected.shells} />
          </div>

          <div className="pt-meta">
            <span className={`pt-cat el-${selected.cat}`}>{CATS[selected.cat]}</span>
            <h2>
              {selected.th} <small>({selected.en})</small>
            </h2>
            <div className="pt-sym">{selected.s}</div>
            <div className="pt-nums">
              เลขอะตอม <b>{selected.n}</b> · มวลอะตอม <b>{selected.mass}</b> u · หมู่{" "}
              <b>{selected.group}</b> คาบ <b>{selected.period}</b>
            </div>
            <div className="pt-nums">
              อิเล็กตรอนต่อชั้น: <b>{selected.shells.join(" · ")}</b>
            </div>
            <p className="pt-tip">💡 {selected.tip}</p>
          </div>
        </div>
      )}

      <div className="pt-legend">
        {(Object.keys(CATS) as Cat[]).map((c) => (
          <span key={c} className={`pt-leg el-${c}`}>
            {CATS[c]}
          </span>
        ))}
      </div>
    </div>
  );
}
