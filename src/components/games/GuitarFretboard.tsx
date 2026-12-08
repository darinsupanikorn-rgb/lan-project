"use client";

import { useState } from "react";

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const THAI: Record<string, string> = {
  C: "โด", "C#": "โด#", D: "เร", "D#": "เร#", E: "มี", F: "ฟา",
  "F#": "ฟา#", G: "ซอล", "G#": "ซอล#", A: "ลา", "A#": "ลา#", B: "ที",
};

const TUNINGS = [
  { key: "standard", label: "มาตรฐาน EADGBE", open: [64, 59, 55, 50, 45, 40] },
  { key: "dropd", label: "Drop D DADGBE", open: [64, 59, 55, 50, 45, 38] },
  { key: "halfdown", label: "ลดครึ่งเสียง", open: [63, 58, 54, 49, 44, 39] },
];

const STRING_NAMES = ["1 (E สูง)", "2 (B)", "3 (G)", "4 (D)", "5 (A)", "6 (E ต่ำ)"];
const FRETS = 15;

const CHORDS: { name: string; frets: number[] }[] = [
  { name: "C", frets: [-1, 3, 2, 0, 1, 0] },
  { name: "G", frets: [3, 2, 0, 0, 0, 3] },
  { name: "D", frets: [-1, -1, 0, 2, 3, 2] },
  { name: "A", frets: [-1, 0, 2, 2, 2, 0] },
  { name: "E", frets: [0, 2, 2, 1, 0, 0] },
  { name: "Am", frets: [-1, 0, 2, 2, 1, 0] },
  { name: "Em", frets: [0, 2, 2, 0, 0, 0] },
  { name: "Dm", frets: [-1, -1, 0, 2, 3, 1] },
  { name: "F", frets: [1, 3, 3, 2, 1, 1] },
  { name: "Bm", frets: [-1, 2, 4, 4, 3, 2] },
  { name: "C7", frets: [-1, 3, 2, 3, 1, 0] },
  { name: "G7", frets: [3, 2, 0, 0, 0, 1] },
];

function noteAt(openMidi: number, fret: number): string {
  return NAMES[(openMidi + fret) % 12];
}

function ChordDiagram({ name, frets }: { name: string; frets: number[] }) {
  const W = 96;
  const H = 112;
  const left = 12;
  const top = 22;
  const stepX = 12;
  const stepY = 16;
  const strings = 6;
  const shown = 5;
  const positive = frets.filter((f) => f > 0);
  const base = positive.length && Math.max(...positive) > shown ? Math.min(...positive) : 1;

  return (
    <div className="chord">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`คอร์ด ${name}`}>
        {Array.from({ length: strings }).map((_, i) => (
          <line key={`s${i}`} x1={left + i * stepX} y1={top} x2={left + i * stepX} y2={top + shown * stepY} className="ch-line" />
        ))}
        {Array.from({ length: shown + 1 }).map((_, i) => (
          <line key={`f${i}`} x1={left} y1={top + i * stepY} x2={left + (strings - 1) * stepX} y2={top + i * stepY} className={i === 0 ? "ch-nut" : "ch-line"} />
        ))}
        {frets.map((f, i) => {
          const x = left + i * stepX;
          if (f === -1) return <text key={i} x={x} y={top - 6} className="ch-mark">×</text>;
          if (f === 0) return <text key={i} x={x} y={top - 6} className="ch-mark">○</text>;
          const y = top + (f - base + 0.5) * stepY;
          return <circle key={i} cx={x} cy={y} r={4.6} className="ch-dot" />;
        })}
        {base > 1 && (
          <text x={left - 8} y={top + stepY} className="ch-base">
            {base}
          </text>
        )}
      </svg>
      <b>{name}</b>
    </div>
  );
}

export default function GuitarFretboard() {
  const [tuningKey, setTuningKey] = useState("standard");
  const [showAll, setShowAll] = useState(true);
  const [selected, setSelected] = useState<{ s: number; f: number } | null>(null);
  const [mode, setMode] = useState<"explore" | "quiz">("explore");
  const [target, setTarget] = useState<string>("A");
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState<"ok" | "bad" | "">("");

  const tuning = TUNINGS.find((t) => t.key === tuningKey) ?? TUNINGS[0];

  function pick(s: number, f: number) {
    const note = noteAt(tuning.open[s], f);
    setSelected({ s, f });

    if (mode === "quiz") {
      if (note === target) {
        setScore((n) => n + 1);
        setFeedback("ok");
        window.setTimeout(() => {
          // วนโน้ตทีละตัวตามลำดับ C → C# → D … เพื่อให้ฝึกได้ครบ 12 ตัว
          setTarget((t) => NAMES[(NAMES.indexOf(t) + 1) % NAMES.length]);
          setFeedback("");
        }, 500);
      } else {
        setFeedback("bad");
        window.setTimeout(() => setFeedback(""), 500);
      }
    }
  }

  return (
    <div className="fb">
      <div className="fb-top">
        <div className="chip-row">
          {TUNINGS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`q-chip ${t.key === tuningKey ? "on" : ""}`}
              onClick={() => setTuningKey(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="chip-row">
          <button
            type="button"
            className={`q-chip ${mode === "explore" ? "on" : ""}`}
            onClick={() => setMode("explore")}
          >
            ดูโน้ต
          </button>
          <button
            type="button"
            className={`q-chip ${mode === "quiz" ? "on" : ""}`}
            onClick={() => setMode("quiz")}
          >
            ทายโน้ต ({score})
          </button>
          {mode === "explore" && (
            <button type="button" className={`q-chip ${showAll ? "on" : ""}`} onClick={() => setShowAll((v) => !v)}>
              แสดงชื่อทุกช่อง
            </button>
          )}
        </div>
      </div>

      {mode === "quiz" && (
        <div className={`fb-quiz ${feedback}`}>
          หาโน้ต <b>{target}</b> ({THAI[target]}) แล้วคลิกช่องไหนก็ได้
        </div>
      )}

      <div className="fb-board-wrap">
        <div className="fb-fretdots" aria-hidden="true">
          {Array.from({ length: FRETS + 1 }).map((_, f) => (
            <span key={f} className="fb-fretdot">
              {[3, 5, 7, 9, 12, 15].includes(f) ? (f === 12 ? "••" : "•") : ""}
            </span>
          ))}
        </div>

        <div className="fb-board">
          {tuning.open.map((open, s) => (
            <div className="fb-string" key={s}>
              <span className="fb-sname">{STRING_NAMES[s]}</span>
              {Array.from({ length: FRETS + 1 }).map((_, f) => {
                const note = noteAt(open, f);
                const isSel = selected?.s === s && selected?.f === f;
                const isTarget = mode === "quiz" && note === target;
                return (
                  <button
                    key={f}
                    type="button"
                    className={`fb-cell ${f === 0 ? "open" : ""} ${isSel ? "sel" : ""} ${isTarget && feedback === "ok" ? "hit" : ""}`}
                    onClick={() => pick(s, f)}
                    aria-label={`สาย ${s + 1} เฟรต ${f} โน้ต ${note}`}
                  >
                    {(showAll || isSel) && <span>{note}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="fb-info">
        {selected ? (
          <>
            สาย {selected.s + 1} เฟรต {selected.f} = <b>{noteAt(tuning.open[selected.s], selected.f)}</b>{" "}
            ({THAI[noteAt(tuning.open[selected.s], selected.f)]})
          </>
        ) : (
          "คลิกช่องบนคอกีตาร์เพื่อดูชื่อโน้ต"
        )}
      </div>

      <section className="fb-chords">
        <div className="sec-head">
          <h2>
            <span className="idx">♬</span>คอร์ดพื้นฐาน
          </h2>
          <span className="more">○ = สายเปิด · × = ไม่ดีด</span>
        </div>
        <div className="chord-grid">
          {CHORDS.map((c) => (
            <ChordDiagram key={c.name} name={c.name} frets={c.frets} />
          ))}
        </div>
      </section>
    </div>
  );
}
