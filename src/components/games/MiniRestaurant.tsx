"use client";

import { useEffect, useState } from "react";

const MENU = [
  { name: "ข้าวผัด", price: 45 },
  { name: "ส้มตำ", price: 40 },
  { name: "ไก่ทอด", price: 50 },
  { name: "กาแฟ", price: 35 },
  { name: "ชามะนาว", price: 25 },
  { name: "ขนมปังปิ้ง", price: 20 },
];

const TOTAL_TIME = 90;

type Line = { name: string; price: number; qty: number };

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newOrder(): Line[] {
  const picks = shuffle(MENU).slice(0, 2 + Math.floor(Math.random() * 2));
  return picks.map((p) => ({ ...p, qty: 1 + Math.floor(Math.random() * 2) }));
}

export default function MiniRestaurant() {
  const [phase, setPhase] = useState<"idle" | "playing" | "over">("idle");
  const [order, setOrder] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [score, setScore] = useState(0);
  const [served, setServed] = useState(0);
  const [time, setTime] = useState(TOTAL_TIME);
  const [deadline, setDeadline] = useState(0);

  useEffect(() => {
    if (phase !== "playing") return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTime(left);
      if (left <= 0) setPhase("over");
    };
    const id = window.setInterval(tick, 300);
    return () => window.clearInterval(id);
  }, [phase, deadline]);

  const total = order.reduce((s, l) => s + l.price * l.qty, 0);

  function start() {
    setPhase("playing");
    setDeadline(Date.now() + TOTAL_TIME * 1000);
    setTime(TOTAL_TIME);
    setScore(0);
    setServed(0);
    setMsg(null);
    setInput("");
    setOrder(newOrder());
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (phase !== "playing" || !order.length) return;
    if (input.trim() === "") return;

    const val = Number(input);
    if (!Number.isFinite(val)) return;

    if (val === total) {
      const gain = 10 + order.length * 2;
      setScore((s) => s + gain);
      setServed((s) => s + 1);
      setMsg({ ok: true, text: `ถูกต้อง! ได้ทิป +${gain}` });
    } else {
      setMsg({ ok: false, text: `ยังไม่ถูก — ยอดที่ถูกคือ ${total} บาท` });
    }

    setInput("");
    window.setTimeout(() => {
      setMsg(null);
      setOrder(newOrder());
    }, 950);
  }

  return (
    <div className="mb">
      <div className="mb-hud">
        <div className="mb-stat"><b>{score}</b><span>คะแนน</span></div>
        <div className="mb-stat"><b>{served}</b><span>ลูกค้า</span></div>
        <div className="mb-stat"><b>{time}s</b><span>เวลา</span></div>
      </div>

      <div className="mb-timebar">
        <span style={{ width: `${Math.min(100, (time / TOTAL_TIME) * 100)}%` }} />
      </div>

      {phase === "idle" && (
        <div className="mb-panel">
          <div className="mb-big">🍜</div>
          <h2>Mini Restaurant</h2>
          <p>รับออเดอร์ คิดเงินลูกค้าให้ถูกและไว ยิ่งทันยิ่งได้ทิปเยอะ</p>
          <button className="btn primary" onClick={start}>เปิดร้าน</button>
        </div>
      )}

      {phase === "playing" && (
        <div className="mb-panel">
          <div className="mb-menu">
            {MENU.map((m) => (
              <span key={m.name}>{m.name} {m.price}฿</span>
            ))}
          </div>

          <span className="mb-kind">ออเดอร์ลูกค้า</span>

          <div className="mb-receipt">
            {order.map((l) => (
              <div className="mb-receipt-row" key={l.name}>
                <span>{l.name} × {l.qty}</span>
                <span>{l.price * l.qty} ฿</span>
              </div>
            ))}
            <div className="mb-receipt-row total">
              <span>รวม</span>
              <span>? ฿</span>
            </div>
          </div>

          <form className="mb-pay" onSubmit={submit}>
            <input
              type="number"
              inputMode="numeric"
              placeholder="ยอดรวม"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="ยอดรวมที่ต้องเก็บเงิน"
            />
            <button className="btn primary" type="submit">เก็บเงิน</button>
          </form>

          {msg && <div className={`mb-verdict ${msg.ok ? "ok" : "bad"}`}>{msg.text}</div>}
        </div>
      )}

      {phase === "over" && (
        <div className="mb-panel">
          <div className="mb-big">🔔</div>
          <h2>ปิดร้าน!</h2>
          <div className="mb-result"><b>{score}</b> คะแนน</div>
          <p>เสิร์ฟลูกค้า {served} ออเดอร์</p>
          <button className="btn primary" onClick={start}>เปิดร้านใหม่</button>
        </div>
      )}
    </div>
  );
}
