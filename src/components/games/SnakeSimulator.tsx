"use client";

import { useEffect, useState } from "react";

const SIZE = 16;

type Pt = { x: number; y: number };
type Phase = "idle" | "playing" | "over";
type State = { snake: Pt[]; food: Pt; dir: Pt; queue: Pt[]; score: number; phase: Phase };

function newFood(snake: Pt[]): Pt {
  const free: Pt[] = [];
  for (let x = 0; x < SIZE; x++) {
    for (let y = 0; y < SIZE; y++) {
      if (!snake.some((p) => p.x === x && p.y === y)) free.push({ x, y });
    }
  }
  return free[Math.floor(Math.random() * free.length)] ?? { x: 0, y: 0 };
}

function initState(): State {
  const snake = [
    { x: 8, y: 8 },
    { x: 7, y: 8 },
    { x: 6, y: 8 },
  ];
  // ตำแหน่งเริ่มต้นต้องนิ่ง (สุ่มตอนกดเริ่มแทน) กัน hydration mismatch
  return { snake, food: { x: 12, y: 8 }, dir: { x: 1, y: 0 }, queue: [], score: 0, phase: "idle" };
}

function pushDir(s: State, d: Pt): State {
  const last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
  if (d.x === -last.x && d.y === -last.y) return s;
  if (d.x === last.x && d.y === last.y) return s;
  return { ...s, queue: [...s.queue, d].slice(-3) };
}

function step(s: State): State {
  if (s.phase !== "playing") return s;

  const d = s.queue.length ? s.queue[0] : s.dir;
  const queue = s.queue.slice(1);
  const head = s.snake[0];
  const nh = { x: head.x + d.x, y: head.y + d.y };

  const hitWall = nh.x < 0 || nh.y < 0 || nh.x >= SIZE || nh.y >= SIZE;
  const hitSelf = s.snake.slice(0, -1).some((p) => p.x === nh.x && p.y === nh.y);
  if (hitWall || hitSelf) return { ...s, phase: "over", dir: d, queue };

  const eat = nh.x === s.food.x && nh.y === s.food.y;
  const snake = [nh, ...(eat ? s.snake : s.snake.slice(0, -1))];

  return {
    ...s,
    snake,
    dir: d,
    queue,
    score: eat ? s.score + 1 : s.score,
    food: eat ? newFood(snake) : s.food,
  };
}

const KEYS: Record<string, Pt> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
};

export default function SnakeSimulator() {
  const [g, setG] = useState<State>(initState);

  const speed = Math.max(90, 190 - g.score * 8);

  useEffect(() => {
    if (g.phase !== "playing") return;
    const id = window.setInterval(() => setG(step), speed);
    return () => window.clearInterval(id);
  }, [g.phase, speed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = KEYS[e.key] ?? KEYS[e.key.toLowerCase()];
      if (!d) return;
      e.preventDefault();
      setG((s) => pushDir(s, d));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function start() {
    const base = initState();
    setG({ ...base, food: newFood(base.snake), phase: "playing" });
  }

  const head = g.snake[0];
  const bodySet = new Set(g.snake.map((p) => `${p.x}-${p.y}`));

  return (
    <div className="snake">
      <div className="snake-hud">
        <div className="mb-stat">
          <b>{g.score}</b>
          <span>คะแนน</span>
        </div>
        <div className="mb-stat">
          <b>{g.snake.length}</b>
          <span>ความยาว</span>
        </div>
        <div className="mb-stat">
          <b>{Math.round(1000 / speed)}</b>
          <span>ช่อง/วินาที</span>
        </div>
      </div>

      <div className="snake-board-wrap">
        <div className="snake-board" aria-label="กระดานเกมงู">
          {Array.from({ length: SIZE * SIZE }).map((_, i) => {
            const x = i % SIZE;
            const y = Math.floor(i / SIZE);
            const isHead = head.x === x && head.y === y;
            const isBody = bodySet.has(`${x}-${y}`);
            const isFood = g.food.x === x && g.food.y === y;
            return (
              <div
                key={i}
                className={`snake-cell ${isBody ? "body" : ""} ${isHead ? "head" : ""} ${isFood ? "food" : ""}`}
              >
                {isFood ? "🍎" : ""}
              </div>
            );
          })}
        </div>

        {g.phase !== "playing" && (
          <div className="snake-overlay">
            <div className="snake-card">
              <div className="mb-big" aria-hidden="true">
                🐍
              </div>
              <h2>{g.phase === "idle" ? "งูซิมูเลเตอร์" : "ชนแล้ว!"}</h2>
              <p>
                {g.phase === "idle"
                  ? "บังคับงูกินแอปเปิลให้ยาวขึ้น อย่าชนขอบหรือตัวเอง"
                  : `ได้ ${g.score} คะแนน · ยาว ${g.snake.length} ช่อง`}
              </p>
              <button className="btn primary" type="button" onClick={start}>
                {g.phase === "idle" ? "เริ่มเลื้อย" : "เล่นใหม่"}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="snake-pad" aria-label="ปุ่มบังคับทิศทาง">
        <button type="button" className="snake-btn up" onClick={() => setG((s) => pushDir(s, KEYS.ArrowUp))} aria-label="ขึ้น">
          ▲
        </button>
        <button type="button" className="snake-btn left" onClick={() => setG((s) => pushDir(s, KEYS.ArrowLeft))} aria-label="ซ้าย">
          ◀
        </button>
        <button type="button" className="snake-btn down" onClick={() => setG((s) => pushDir(s, KEYS.ArrowDown))} aria-label="ลง">
          ▼
        </button>
        <button type="button" className="snake-btn right" onClick={() => setG((s) => pushDir(s, KEYS.ArrowRight))} aria-label="ขวา">
          ▶
        </button>
      </div>

      <p className="mb-best">ใช้ปุ่มลูกศร / WASD หรือกดปุ่มด้านบน (มือถือ)</p>
    </div>
  );
}
