"use client";

import { useState } from "react";

type Puzzle = { kind: string; q: string; choices: string[]; answer: number };

const BANK: Puzzle[] = [
  {
    kind: "ปริศนา",
    q: "อะไรเอ่ย ยิ่งล้างยิ่งสกปรก?",
    choices: ["น้ำ", "สบู่", "ฟองน้ำ", "ผ้าเช็ดตัว"],
    answer: 0,
  },
  {
    kind: "ปริศนา",
    q: "อะไรเอ่ย มีฟันแต่ไม่กัด?",
    choices: ["หวี", "มีด", "เลื่อย", "ส้อม"],
    answer: 0,
  },
  {
    kind: "ปริศนา",
    q: "อะไรเอ่ย มีตาสองข้าง แต่มองไม่เห็น?",
    choices: ["เข็ม", "แว่นตา", "นก", "ตุ๊กตา"],
    answer: 0,
  },
  {
    kind: "ความรู้",
    q: "ดาวเคราะห์ดวงไหนใกล้ดวงอาทิตย์ที่สุด?",
    choices: ["พุธ", "ศุกร์", "โลก", "อังคาร"],
    answer: 0,
  },
  {
    kind: "ความรู้",
    q: "น้ำเดือดที่อุณหภูมิเท่าไร (ระดับน้ำทะเล)?",
    choices: ["100°C", "50°C", "0°C", "212°C"],
    answer: 0,
  },
  {
    kind: "ความรู้",
    q: "สัญลักษณ์ O คือธาตุอะไร?",
    choices: ["ออกซิเจน", "ทอง", "เงิน", "คาร์บอน"],
    answer: 0,
  },
  {
    kind: "ความรู้",
    q: "สัตว์เลี้ยงลูกด้วยนมที่บินได้คือ?",
    choices: ["ค้างคาว", "นกกระจอ��", "ผีเสื้อ", "นกเพนกวิน"],
    answer: 0,
  },
];

function shuffleChoices(p: Puzzle): Puzzle {
  const pairs = p.choices.map((c, i) => ({ c, ok: i === p.answer }));
  pairs.sort(() => Math.random() - 0.5);
  return { ...p, choices: pairs.map((x) => x.c), answer: pairs.findIndex((x) => x.ok) };
}

function mathPuzzle(level: number): Puzzle {
  const a = 2 + Math.floor(Math.random() * (6 + level * 4));
  const b = 2 + Math.floor(Math.random() * (6 + level * 3));
  const roll = Math.random();
  let text = "";
  let ans = 0;

  if (roll < 0.5) {
    ans = a + b;
    text = `${a} + ${b}`;
  } else if (roll < 0.8) {
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    ans = hi - lo;
    text = `${hi} - ${lo}`;
  } else {
    ans = a * b;
    text = `${a} × ${b}`;
  }

  const set = new Set<number>([ans]);
  while (set.size < 4) {
    const v = Math.max(0, ans + Math.floor(Math.random() * 11) - 5);
    set.add(v === ans ? ans + 3 : v);
  }
  const arr = [...set].sort(() => Math.random() - 0.5);
  return {
    kind: "โจทย์คณิต",
    q: `${text} = ?`,
    choices: arr.map(String),
    answer: arr.indexOf(ans),
  };
}

function randomPuzzle(level: number): Puzzle {
  if (Math.random() < 0.55) return mathPuzzle(level);
  return shuffleChoices(BANK[Math.floor(Math.random() * BANK.length)]);
}

export default function MysteryBox() {
  const [phase, setPhase] = useState<"idle" | "playing" | "over">("idle");
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [streak, setStreak] = useState(0);
  const [opened, setOpened] = useState(false);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  function start() {
    setPhase("playing");
    setLevel(1);
    setScore(0);
    setLives(3);
    setStreak(0);
    setOpened(false);
    setPicked(null);
    setPuzzle(randomPuzzle(1));
  }

  function choose(i: number) {
    if (!puzzle || picked !== null) return;
    setPicked(i);
    const ok = i === puzzle.answer;

    if (ok) {
      setScore((s) => s + 10 + streak * 3);
      setStreak((s) => s + 1);
    } else {
      setLives((l) => l - 1);
      setStreak(0);
    }

    window.setTimeout(() => {
      if (!ok && lives - 1 <= 0) {
        setPhase("over");
        return;
      }
      const nextLevel = ok ? Math.min(9, level + 1) : level;
      setLevel(nextLevel);
      setPuzzle(randomPuzzle(nextLevel));
      setOpened(false);
      setPicked(null);
    }, 900);
  }

  return (
    <div className="mb">
      <div className="mb-hud">
        <div className="mb-stat">
          <b>{score}</b>
          <span>คะแนน</span>
        </div>
        <div className="mb-stat">
          <b>{"❤".repeat(Math.max(0, lives)) || "—"}</b>
          <span>ชีวิต</span>
        </div>
        <div className="mb-stat">
          <b>×{(1 + streak * 0.3).toFixed(1)}</b>
          <span>คอมโบ</span>
        </div>
      </div>

      {phase === "idle" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            🎁
          </div>
          <h2>Mystery Box</h2>
          <p>
            เปิดกล่องสุ่มเจอโจทย์คณิต ปริศนา และความรู้ ตอบถูกสะสมคะแนน ตอบผิดเสียหัวใจ
          </p>
          <button className="btn primary" type="button" onClick={start}>
            เปิดกล่องแรก
          </button>
        </div>
      )}

      {phase === "playing" && puzzle && (
        <div className="mb-panel">
          <span className="mb-kind">{puzzle.kind}</span>

          {!opened ? (
            <>
              <div className="mb-box" aria-hidden="true">
                🎁
              </div>
              <button className="btn primary" type="button" onClick={() => setOpened(true)}>
                เปิดกล่อง
              </button>
            </>
          ) : (
            <>
              <div className="mb-q mb-q-text">{puzzle.q}</div>
              <div className="mb-choices">
                {puzzle.choices.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`mb-choice ${
                      picked !== null
                        ? i === puzzle.answer
                          ? "right"
                          : i === picked
                            ? "wrong"
                            : ""
                        : ""
                    }`}
                    onClick={() => choose(i)}
                    disabled={picked !== null}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {phase === "over" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            💀
          </div>
          <h2>จบแล้ว!</h2>
          <div className="mb-result">
            <b>{score}</b> คะแนน
          </div>
          <button className="btn primary" type="button" onClick={start}>
            เล่นใหม่
          </button>
        </div>
      )}
    </div>
  );
}
