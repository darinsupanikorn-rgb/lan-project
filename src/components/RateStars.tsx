"use client";

import { useState, useTransition } from "react";
import { rateProfileAction } from "@/app/actions";

/** แถวดาวกดได้ 1–5 สำหรับให้คะแนนโปรไฟล์ */
export default function RateStars({
  username,
  initial,
}: {
  username: string;
  initial: number;
}) {
  const [hover, setHover] = useState(0);
  const [mine, setMine] = useState(initial);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  const shown = hover || mine;

  function rate(n: number) {
    if (pending) return;
    setMine(n);
    start(async () => {
      await rateProfileAction(username, n);
      setDone(true);
    });
  }

  // ให้ดาวเรียบร้อยแล้ว — ซ่อนแถวนี้ไปเลย
  if (done) return null;

  return (
    <div className="rate-stars" onMouseLeave={() => setHover(0)}>
      <span className="rate-label">ให้ดาวโปรไฟล์นี้</span>

      <span className="rate-btns" role="radiogroup" aria-label="ให้คะแนน 1–5 ดาว">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={`rate-btn ${n <= shown ? "on" : ""}`}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onClick={() => rate(n)}
            aria-label={`${n} ดาว`}
            aria-pressed={mine === n}
            disabled={pending}
          >
            ★
          </button>
        ))}
      </span>

      {mine > 0 && <span className="rate-mine">คุณให้ {mine} ดาว</span>}
    </div>
  );
}
