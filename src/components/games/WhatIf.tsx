"use client";

import { useState } from "react";

type Choice = { t: string; out: string; score: number };
type Scenario = { q: string; choices: Choice[] };

const SCENARIOS: Scenario[] = [
  {
    q: "ถ้าคุณตื่นสายในวันสอบ จะทำอะไร?",
    choices: [
      { t: "รีบวิ่งไปสอบเลย", out: "ไปถึงสายเล็กน้อย แต่ยังได้สอบ", score: 2 },
      { t: "โทรบอกครูว่ากำลังไป", out: "ครูรับสายและให้คำแนะนำ ได้เข้าห้องทัน", score: 3 },
      { t: "นอนต่อ", out: "ตกรอบสอบ", score: 0 },
    ],
  },
  {
    q: "ถ้ามีเงิน 1,000 บาท จะทำอะไร?",
    choices: [
      { t: "เก็บทั้งหมด", out: "ปลอดภัย แต่ไม่มีอะไรเปลี่ยน", score: 2 },
      { t: "ซื้อของที่อยากได้ทั้งหมด", out: "สนุกชั่วคราว เงินหมด", score: 0 },
      { t: "แบ่งเก็บครึ่งหนึ่ง อีกครึ่งใช้ตามแผน", out: "ได้ทั้งความปลอดภัยและได้ของที่ต้องการ", score: 3 },
    ],
  },
  {
    q: "ถ้าเพื่อนของรหัส Wi-Fi บ้านคุณ จะทำอะไร?",
    choices: [
      { t: "ให้เลย", out: "เพื่อนเอาไปแชร์ต่อ รหัสหลุดเยอะ", score: 1 },
      { t: "ถามก่อนว่าเอาไปใช้ทำอะไร", out: "รู้วัตถุประสงค์แล้วค่อยตัดสินใจ", score: 3 },
      { t: "ปฏิเสธทันที", out: "ปลอดภัย แต่เพื่อนอาจรู้สึกไม่ดี", score: 1 },
    ],
  },
  {
    q: "ถ้าเจอโปรเจคในแอปที่สนใจมาก จะทำอะไร?",
    choices: [
      { t: "กดรีโปรเจคทันที", out: "เก็บไว้บนโปรไฟล์ แต่ยังไม่รู้ว่าชอบอะไรจริง ๆ", score: 1 },
      { t: "อ่านรายละเอียดก่อน แล้วค่อยรีโปรเจค", out: "ตัดสินใจได้ดีกว่า", score: 3 },
      { t: "พยายามแก้โค้ดเจ้าของทั้งที่ไม่ได้เป็นเจ้าของ", out: "ทำไม่ได้ เพราะไม่ใช่เจ้าของ", score: 0 },
    ],
  },
];

export default function WhatIf() {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<Choice | null>(null);
  const [total, setTotal] = useState(0);
  const [phase, setPhase] = useState<"idle" | "playing" | "over">("idle");

  const sc = SCENARIOS[idx];

  function start() {
    setIdx(0);
    setPicked(null);
    setTotal(0);
    setPhase("playing");
  }

  function choose(c: Choice) {
    if (picked) return;
    setPicked(c);
    setTotal((t) => t + c.score);
  }

  function next() {
    if (idx + 1 >= SCENARIOS.length) {
      setPhase("over");
      return;
    }
    setIdx((i) => i + 1);
    setPicked(null);
  }

  const verdict =
    total >= 10 ? "ตัดสินใจได้เฉียบมาก" : total >= 6 ? "ตัดสินใจได้ดี" : "ลองคิดให้รอบคอบขึ้นอีกนิด";

  return (
    <div className="mb">
      <div className="mb-hud">
        <div className="mb-stat"><b>{total}</b><span>คะแนน</span></div>
        <div className="mb-stat"><b>{Math.min(idx + 1, SCENARIOS.length)}/{SCENARIOS.length}</b><span>สถานการณ์</span></div>
      </div>

      {phase === "idle" && (
        <div className="mb-panel">
          <div className="mb-big">🤔</div>
          <h2>What if?</h2>
          <p>สถานการณ์สมมุติให้เลือกตัดสินใจ ไม่มีคำตอบผิด มีแค่ผลที่ตามมา</p>
          <button className="btn primary" onClick={start}>เริ่มเล่น</button>
        </div>
      )}

      {phase === "playing" && sc && (
        <div className="mb-panel">
          <span className="mb-kind">สถานการณ์ {idx + 1}</span>
          <div className="mb-q mb-q-text">{sc.q}</div>

          {!picked ? (
            <div className="mb-choices one-col">
              {sc.choices.map((c) => (
                <button key={c.t} className="mb-choice text" onClick={() => choose(c)}>
                  {c.t}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="mb-verdict ok">คุณเลือก: {picked.t}</div>
              <p>{picked.out} <b>(+{picked.score})</b></p>
              <button className="btn primary" onClick={next}>
                {idx + 1 >= SCENARIOS.length ? "ดูผลรวม" : "สถานการณ์ถัดไป"}
              </button>
            </>
          )}
        </div>
      )}

      {phase === "over" && (
        <div className="mb-panel">
          <div className="mb-big">🌟</div>
          <h2>{verdict}</h2>
          <div className="mb-result"><b>{total}</b> คะแนน</div>
          <p>จากทั้งหมด {SCENARIOS.length} สถานการณ์</p>
          <button className="btn primary" onClick={start}>เล่นใหม่</button>
        </div>
      )}
    </div>
  );
}
