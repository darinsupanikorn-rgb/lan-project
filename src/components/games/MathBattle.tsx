"use client";

import { useEffect, useRef, useState } from "react";
import {
  makeQuestion,
  mulberry32,
  type MathQuestion,
  type MbDifficulty,
} from "@/lib/mathQuestions";

const TOTAL = 60;

type Question = MathQuestion;

export default function MathBattle({
  seed,
  difficulty = "medium",
  endsAt,
  autoStart = false,
  onFinish,
}: {
  seed?: number;
  difficulty?: MbDifficulty;
  endsAt?: string;
  autoStart?: boolean;
  onFinish?: (r: { score: number; correct: number }) => void;
}) {
  const [rnd] = useState<() => number>(() =>
    seed === undefined ? Math.random : mulberry32(seed),
  );
  const reportedRef = useRef(false);

  const [phase, setPhase] = useState<"idle" | "playing" | "over">("idle");
  const [deadline, setDeadline] = useState<number | null>(null);
  const [time, setTime] = useState(TOTAL);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [qNo, setQNo] = useState(0);
  const [q, setQ] = useState<Question | null>(null);
  const [flash, setFlash] = useState<"good" | "bad" | "">("");

  // อ่านสถิติเดิมหลังเพนต์
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        setBest(Number(localStorage.getItem("math-battle-best") || 0));
      } catch {
        /* ignore */
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);

  function start() {
    const end = endsAt ? Date.parse(endsAt) : Date.now() + TOTAL * 1000;
    reportedRef.current = false;
    setPhase("playing");
    setDeadline(end);
    setTime(Math.max(1, Math.ceil((end - Date.now()) / 1000)));
    setScore(0);
    setStreak(0);
    setCorrect(0);
    setQNo(0);
    setQ(makeQuestion(1, difficulty, rnd));
    setFlash("");
  }

  // โหมดแข่ง: เริ่มเองเมื่อเข้าห้อง (setTimeout ทำงานได้แม้แท็บอยู่เบื้องหลัง)
  useEffect(() => {
    if (!autoStart) return;
    const id = window.setTimeout(() => {
      const end = endsAt ? Date.parse(endsAt) : Date.now() + TOTAL * 1000;
      setPhase("playing");
      setDeadline(end);
      setTime(Math.max(1, Math.ceil((end - Date.now()) / 1000)));
      setQ(makeQuestion(1, difficulty, rnd));
    }, 0);
    return () => window.clearTimeout(id);
  }, [autoStart, endsAt, difficulty, rnd]);

  // นาฬิกา
  useEffect(() => {
    if (phase !== "playing" || deadline === null) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setTime(left);
      if (left <= 0) setPhase("over");
    };
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [phase, deadline]);

  // จบเกม → รายงานผล + เก็บสถิติ
  useEffect(() => {
    if (phase !== "over" || reportedRef.current) return;
    reportedRef.current = true;
    onFinish?.({ score, correct });
    const id = requestAnimationFrame(() => {
      setBest((b) => {
        const nb = Math.max(b, score);
        try {
          localStorage.setItem("math-battle-best", String(nb));
        } catch {
          /* ignore */
        }
        return nb;
      });
    });
    return () => cancelAnimationFrame(id);
  }, [phase, score, correct, onFinish]);

  function answer(n: number) {
    if (!q || phase !== "playing") return;

    if (n === q.answer) {
      setScore((s) => s + 10 + Math.min(streak, 5) * 2);
      setStreak((s) => s + 1);
      setCorrect((c) => c + 1);
      setFlash("good");
    } else {
      setStreak(0);
      setFlash("bad");
    }

    const nextNo = qNo + 1;
    setQNo(nextNo);
    setQ(makeQuestion(1 + Math.floor(nextNo / 4), difficulty, rnd));
    window.setTimeout(() => setFlash(""), 180);
  }

  const combo = (1 + Math.min(streak, 5) * 0.2).toFixed(1);

  return (
    <div className={`mb ${flash ? `mb-${flash}` : ""}`}>
      <div className="mb-hud">
        <div className="mb-stat">
          <b>{score}</b>
          <span>คะแนน</span>
        </div>
        <div className="mb-stat">
          <b>×{combo}</b>
          <span>คอมโบ</span>
        </div>
        <div className="mb-stat">
          <b>{time}s</b>
          <span>เวลา</span>
        </div>
      </div>

      <div className="mb-timebar">
        <span style={{ width: `${Math.min(100, (time / TOTAL) * 100)}%` }} />
      </div>

      {phase === "idle" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            🧮
          </div>
          <h2>Math Battle</h2>
          <p>ตอบโจทย์คณิตให้ไวและให้ถูก ยิ่งตอบต่อเนื่อง ยิ่งได้คอมโบและคะแนนเยอะ</p>
          <button className="btn primary" type="button" onClick={start}>
            เริ่มเล่น
          </button>
          {best > 0 && <p className="mb-best">สถิติสูงสุดของคุณ: {best}</p>}
        </div>
      )}

      {phase === "playing" && q && (
        <div className="mb-panel">
          <div className="mb-q">{q.text} = ?</div>
          <div className="mb-choices">
            {q.choices.map((c) => (
              <button key={c} className="mb-choice" type="button" onClick={() => answer(c)}>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {phase === "over" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            🏁
          </div>
          <h2>จบเกม!</h2>
          <div className="mb-result">
            <b>{score}</b> คะแนน
          </div>
          <p>
            ตอบถูก {correct} ข้อ · สถิติสูงสุด {best}
          </p>
          {onFinish ? (
            <p className="mb-best">ส่งผลแล้ว — รอคู่แข่ง…</p>
          ) : (
            <button className="btn primary" type="button" onClick={start}>
              เล่นใหม่
            </button>
          )}
        </div>
      )}
    </div>
  );
}
