"use client";

import { useState } from "react";

const FACTS: { s: string; t: boolean; why: string }[] = [
  { s: "น้ำผึ้งสามารถเก็บไว้ได้นานมากโดยไม่บูด", t: true, why: "น้ำผึ้งมีความชื้นต่ำและเป็นกรด อะไรก็ยากจะเจริญในนั้น" },
  { s: "มนุษย์ใช้สมองแค่ 10%", t: false, why: "เราใช้สมองเกือบทั้งหมด แม้ทำอะไรง่าย ๆ" },
  { s: "โลกเป็นดาวเคราะห์ดวงที่ 3 จากดวงอาทิตย์", t: true, why: "เรียง พุธ ศุกร์ โลก ตามลำดับ" },
  { s: "น้ำเดือดที่ 100 องศาเสมอ", t: false, why: "100°C ที่ระดับน้ำทะเล บนภูเขาสูงจะเดือดต่ำกว่า" },
  { s: "แมงมุมมีขา 8 ขา", t: true, why: "แมงมุมมี 8 ขา ไม่ใช่ยาวหกเหมือนแมลง" },
  { s: "ค้างคาวเป็นนก", t: false, why: "ค้างคาวเป็นสัตว์เลี้ยงลูกด้วยนม มีขนและให้ลูกเป็นน้ำนม" },
  { s: "แสงเดินทางเร็วกว่าเสียง", t: true, why: "แสงเร็วมาก (~300,000 กม./วิ) จึงเห็นฟ้าแลบก่อนได้ยินฟ้าคะนอง" },
  { s: "ดวงจันทร์มีแสงของตัวเอง", t: false, why: "ดวงจันทร์สะท้อนแสงดวงอาทิตย์" },
  { s: "ช้างเป็นสัตว์บกที่ตัวใหญ่ที่สุด", t: true, why: "ช้างแอฟริกันใหญ่ที่สุดในบรรดาสัตว์บก" },
  { s: "ผีเสื้อตัวเต็มวัยกินใบไม้", t: false, why: "ตัวเต็มวัยกินน้ำหวาน ส่วนหนอนที่กินใบไม้" },
  { s: "หนึ่งปีมี 365 วันเสมอ", t: false, why: "ปีอธิกสุรทินมี 366 วัน" },
  { s: "1 กิโลกรัมหนักกว่า 1 ปอนด์", t: true, why: "1 กก. ≈ 2.2 ปอนด์" },
  { s: "น้ำแข็งลอยน้ำได้", t: true, why: "น้ำแข็งมีความหนาแน่นน้อยกว่ากันน้ำ" },
  { s: "มนุษย์มีหัวใจสองห้อง", t: false, why: "หัวใจมนุษย์มี 4 ห้อง" },
];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function LieDetector() {
  const [deck, setDeck] = useState<typeof FACTS>([]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<"idle" | "playing" | "over">("idle");

  function start() {
    setDeck(shuffle(FACTS).slice(0, 10));
    setIdx(0);
    setScore(0);
    setPicked(null);
    setPhase("playing");
  }

  function answer(v: boolean) {
    if (picked !== null || phase !== "playing") return;
    setPicked(v);
    if (v === deck[idx].t) setScore((s) => s + 1);
  }

  function next() {
    if (idx + 1 >= deck.length) {
      setPhase("over");
      return;
    }
    setIdx((i) => i + 1);
    setPicked(null);
  }

  const cur = deck[idx];

  return (
    <div className="mb">
      <div className="mb-hud">
        <div className="mb-stat"><b>{score}</b><span>ถูก</span></div>
        <div className="mb-stat"><b>{idx + (phase === "playing" ? 1 : 0)}/{deck.length || 10}</b><span>ข้อ</span></div>
      </div>

      {phase === "idle" && (
        <div className="mb-panel">
          <div className="mb-big">🕵️</div>
          <h2>เครื่องจับคำโกหก</h2>
          <p>อ่านประโยคแล้วตัดสินว่าจริงหรือปลอม ตอบให้ถูกมากที่สุด</p>
          <button className="btn primary" onClick={start}>เริ่มเล่น</button>
        </div>
      )}

      {phase === "playing" && cur && (
        <div className="mb-panel">
          <span className="mb-kind">ข้อ {idx + 1} จาก {deck.length}</span>
          <div className="mb-q mb-q-text">“{cur.s}”</div>

          {picked === null ? (
            <div className="mb-choices">
              <button className="mb-choice" onClick={() => answer(true)}>จริง</button>
              <button className="mb-choice" onClick={() => answer(false)}>ปลอม</button>
            </div>
          ) : (
            <>
              <div className={`mb-verdict ${picked === cur.t ? "ok" : "bad"}`}>
                {picked === cur.t ? "ถูกต้อง!" : "ยังไม่ถูก"} คำตอบคือ {cur.t ? "จริง" : "ปลอม"}
              </div>
              <p>{cur.why}</p>
              <button className="btn primary" onClick={next}>
                {idx + 1 >= deck.length ? "ดูผล" : "ข้อถัดไป"}
              </button>
            </>
          )}
        </div>
      )}

      {phase === "over" && (
        <div className="mb-panel">
          <div className="mb-big">🧠</div>
          <h2>จบแล้ว!</h2>
          <div className="mb-result"><b>{score}</b> / {deck.length}</div>
          <p>ตอบถูก {score} จาก {deck.length} ข้อ</p>
          <button className="btn primary" onClick={start}>เล่นใหม่</button>
        </div>
      )}
    </div>
  );
}
