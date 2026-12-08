"use client";

import { useState } from "react";

type PartType = "body" | "wheel" | "motor";

type Part = {
  id: string;
  type: PartType;
  label: string;
  emoji: string;
  mass: number;
  force?: number;
  grip?: number;
};

const PARTS: Part[] = [
  { id: "body-light", type: "body", label: "ตัวถังเบา", emoji: "🚗", mass: 2 },
  { id: "body-heavy", type: "body", label: "ตัวถังหนัก", emoji: "🚙", mass: 6 },
  { id: "wheel-small", type: "wheel", label: "ล้อเล็ก", emoji: "⚙️", mass: 1, grip: 0.75 },
  { id: "wheel-mid", type: "wheel", label: "ล้อกลาง", emoji: "🛞", mass: 2, grip: 1 },
  { id: "wheel-big", type: "wheel", label: "ล้อใหญ่", emoji: "⭕", mass: 3, grip: 1.3 },
  { id: "motor-weak", type: "motor", label: "มอเตอร์อ่อน", emoji: "🔋", mass: 1, force: 8 },
  { id: "motor-mid", type: "motor", label: "มอเตอร์กลาง", emoji: "⚡", mass: 2, force: 15 },
  { id: "motor-strong", type: "motor", label: "มอเตอร์แรง", emoji: "🔥", mass: 3, force: 24 },
];

const SLOT_LABEL: Record<PartType, string> = {
  body: "ตัวถัง",
  wheel: "ล้อ",
  motor: "มอเตอร์",
};

const SUBSTANCES = ["น้ำส้มสายชู", "เบกกิ้งโซดา", "น้ำ", "น้ำตาล", "เกลือ", "น้ำยาล้างจาน"];

type Reaction = { text: string; color: string; fizz: boolean };

function reactionKey(a: string, b: string) {
  return [a, b].sort().join("|");
}

const REACTIONS: Record<string, Reaction> = {
  [reactionKey("น้ำส้มสายชู", "เบกกิ้งโซดา")]: {
    text: "เกิดฟองฟู่แรง ได้ก๊าซคาร์บอนไดออกไซด์ (CO₂) — กรดทำปฏิกิริยากับเบส",
    color: "#eef7dc",
    fizz: true,
  },
  [reactionKey("น้ำ", "น้ำตาล")]: {
    text: "น้ำตาลละลายหมด ได้น้ำเชื่อมใส ไม่มีฟอง",
    color: "#e8f1fb",
    fizz: false,
  },
  [reactionKey("น้ำ", "เกลือ")]: {
    text: "เกลือละลายในน้ำ ได้น้ำเกลือใส",
    color: "#e8f1fb",
    fizz: false,
  },
  [reactionKey("น้ำ", "น้ำยาล้างจาน")]: {
    text: "เกิดฟองสบู่เมื่อเขย่า ช่วยลดแรงตึงผิวของน้ำ",
    color: "#e4f6f4",
    fizz: true,
  },
};

type Run = { config: string; distance: number; speed: number };

export default function ScienceLab() {
  const [tab, setTab] = useState<"car" | "mix">("car");

  /* ---------- รถทดลอง ---------- */
  const [slots, setSlots] = useState<Partial<Record<PartType, string>>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [run, setRun] = useState<{ distance: number; speed: number; accel: number; mass: number; force: number } | null>(null);
  const [history, setHistory] = useState<Run[]>([]);

  const part = (type: PartType) => PARTS.find((p) => p.id === slots[type]);

  const ready = Boolean(slots.body && slots.wheel && slots.motor);

  function place(type: PartType, partId: string | null) {
    const p = PARTS.find((x) => x.id === partId);
    if (!p || p.type !== type) return;
    setSlots((s) => ({ ...s, [type]: p.id }));
    setPicked(null);
    setRun(null);
  }

  function drop(type: PartType) {
    if (picked) place(type, picked);
  }

  function experiment() {
    const body = part("body");
    const wheel = part("wheel");
    const motor = part("motor");
    if (!body || !wheel || !motor) return;

    const mass = body.mass + wheel.mass * 2 + motor.mass;
    const force = motor.force ?? 0;
    const accel = force / mass; // m/s²
    const t = 2; // วินาที
    const speed = accel * t; // m/s
    const distance = 0.5 * accel * t * t * (wheel.grip ?? 1); // m

    const result = {
      mass,
      force,
      accel: Math.round(accel * 100) / 100,
      speed: Math.round(speed * 100) / 100,
      distance: Math.round(distance * 100) / 100,
    };
    setRun(result);
    setHistory((h) =>
      [
        {
          config: `${body.label} + ${wheel.label} + ${motor.label}`,
          distance: result.distance,
          speed: result.speed,
        },
        ...h,
      ].slice(0, 3),
    );
  }

  /* ---------- ผสมสาร ---------- */
  const [a, setA] = useState(SUBSTANCES[0]);
  const [b, setB] = useState(SUBSTANCES[1]);
  const [mixed, setMixed] = useState<Reaction | null>(null);

  function mix() {
    setMixed(
      REACTIONS[reactionKey(a, b)] ?? {
        text: "ไม่เกิดปฏิกิริยาที่ชัดเจน ทั้งสองอย่างยังแยกกันอยู่",
        color: "var(--surface-2)",
        fizz: false,
      },
    );
  }

  const trackWidth = run ? Math.min(84, Math.max(8, run.distance * 9)) : 0;

  return (
    <div className="sci">
      <div className="chip-row">
        <button type="button" className={`q-chip ${tab === "car" ? "on" : ""}`} onClick={() => setTab("car")}>
          🔧 ประกอบรถทดลอง
        </button>
        <button type="button" className={`q-chip ${tab === "mix" ? "on" : ""}`} onClick={() => setTab("mix")}>
          🧪 ผสมสาร
        </button>
      </div>

      {tab === "car" && (
        <div className="sci-panel">
          <p className="mb-best">ลากชิ้นส่วนจากคลังลงช่อง (หรือกดชิ้นส่วนแล้วกดช่อง) แล้วกดทดลอง</p>

          <div className="sci-palette">
            {PARTS.map((p) => (
              <button
                key={p.id}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", p.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => setPicked(p.id === picked ? null : p.id)}
                className={`part-chip ${picked === p.id ? "on" : ""}`}
              >
                <span>{p.emoji}</span>
                {p.label}
              </button>
            ))}
          </div>

          <div className="car-slots">
            {(["body", "wheel", "motor"] as PartType[]).map((type) => {
              const p = part(type);
              return (
                <div
                  key={type}
                  className={`car-slot ${picked && PARTS.find((x) => x.id === picked)?.type === type ? "can" : ""}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    place(type, e.dataTransfer.getData("text/plain"));
                  }}
                  onClick={() => drop(type)}
                >
                  <span className="car-slot-k">{SLOT_LABEL[type]}</span>
                  <span className="car-slot-v">{p ? `${p.emoji} ${p.label}` : "ลากมาใส่"}</span>
                </div>
              );
            })}
          </div>

          <div className="car-track">
            <div className="car-road" />
            <div className="car-runner" style={{ transform: `translateX(${trackWidth}%)` }}>
              🚗
            </div>
          </div>

          <button className="btn primary" type="button" onClick={experiment} disabled={!ready}>
            ทดลองวิ่ง 2 วินาที
          </button>

          {run && (
            <div className="sci-stats">
              <div><b>{run.mass}</b><span>มวลรวม (kg)</span></div>
              <div><b>{run.force}</b><span>แรง (N)</span></div>
              <div><b>{run.accel}</b><span>ความเร่ง (m/s²)</span></div>
              <div><b>{run.speed}</b><span>ความเร็ว (m/s)</span></div>
              <div><b>{run.distance}</b><span>ระยะทาง (m)</span></div>
            </div>
          )}

          {history.length > 0 && (
            <div className="sci-hist">
              <span className="mb-kind">ผลจากลองล่าสุด</span>
              {history.map((h, i) => (
                <div className="sci-hist-row" key={i}>
                  <span>{h.config}</span>
                  <em>{h.distance} m · {h.speed} m/s</em>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "mix" && (
        <div className="sci-panel">
          <p className="mb-best">เลือกสองสารแล้วผสม ดูว่าจะเกิดอะไรขึ้น</p>

          <div className="sci-mix">
            <select value={a} onChange={(e) => { setA(e.target.value); setMixed(null); }} aria-label="สารที่ 1">
              {SUBSTANCES.map((s) => <option key={s}>{s}</option>)}
            </select>
            <span className="mb-vs">+</span>
            <select value={b} onChange={(e) => { setB(e.target.value); setMixed(null); }} aria-label="สารที่ 2">
              {SUBSTANCES.map((s) => <option key={s}>{s}</option>)}
            </select>
            <button className="btn primary" type="button" onClick={mix}>ผสม</button>
          </div>

          <div className={`beaker ${mixed?.fizz ? "fizz" : ""}`}>
            <div className="beaker-liquid" style={{ background: mixed?.color ?? "var(--surface-2)" }}>
              {mixed?.fizz && (
                <>
                  <i className="bubble b1" />
                  <i className="bubble b2" />
                  <i className="bubble b3" />
                  <i className="bubble b4" />
                </>
              )}
            </div>
          </div>

          {mixed && <div className="sci-result">{mixed.text}</div>}
        </div>
      )}
    </div>
  );
}
