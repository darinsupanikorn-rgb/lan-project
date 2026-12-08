"use client";

import { useEffect, useState } from "react";
import { makeQuestion, type MathQuestion } from "@/lib/mathQuestions";

const ROOMS = 3;
const PER_ROOM = 2;

function fmt(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

export default function EscapeRoom() {
  const [phase, setPhase] = useState<"idle" | "playing" | "won">("idle");
  const [room, setRoom] = useState(1);
  const [solved, setSolved] = useState(0);
  const [q, setQ] = useState<MathQuestion | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [doorOpen, setDoorOpen] = useState(false);

  useEffect(() => {
    if (phase !== "playing") return;
    const t = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - startedAt) / 1000)),
      500,
    );
    return () => window.clearInterval(t);
  }, [phase, startedAt]);

  function start() {
    setPhase("playing");
    setRoom(1);
    setSolved(0);
    setDoorOpen(false);
    setPicked(null);
    setStartedAt(Date.now());
    setElapsed(0);
    setQ(makeQuestion(1, "medium", Math.random));
  }

  function choose(i: number) {
    if (!q || picked !== null || doorOpen) return;
    setPicked(i);

    if (i === q.answer) {
      const nextSolved = solved + 1;
      setSolved(nextSolved);

      window.setTimeout(() => {
        setPicked(null);

        if (nextSolved >= PER_ROOM) {
          setDoorOpen(true);
          window.setTimeout(() => {
            if (room >= ROOMS) {
              setPhase("won");
              return;
            }
            setRoom((r) => r + 1);
            setSolved(0);
            setDoorOpen(false);
            setQ(makeQuestion(room + 1, "medium", Math.random));
          }, 900);
        } else {
          setQ(makeQuestion(room, "medium", Math.random));
        }
      }, 450);
    } else {
      window.setTimeout(() => setPicked(null), 550);
    }
  }

  return (
    <div className="mb">
      <div className="mb-hud">
        <div className="mb-stat">
          <b>
            {room}/{ROOMS}
          </b>
          <span>ห้อง</span>
        </div>
        <div className="mb-stat">
          <b>
            {solved}/{PER_ROOM}
          </b>
          <span>ไขแล้ว</span>
        </div>
        <div className="mb-stat">
          <b>{fmt(elapsed)}</b>
          <span>เวลา</span>
        </div>
      </div>

      {phase === "idle" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            🗝️
          </div>
          <h2>Escape Room คณิต</h2>
          <p>ไขปริศนาคณิตห้องละ 2 ข้อเพื่อเปิดประตู ผ่านให้ครบ 3 ห้อง</p>
          <button className="btn primary" type="button" onClick={start}>
            เริ่มหนี
          </button>
        </div>
      )}

      {phase === "playing" && q && (
        <div className={`mb-panel ${doorOpen ? "mb-door-open" : ""}`}>
          <div className="mb-door" aria-hidden="true">
            {doorOpen ? "🚪✨" : "🚪🔒"}
          </div>
          <span className="mb-kind">
            ห้อง {room} · ไขแล้ว {solved}/{PER_ROOM}
          </span>
          <div className="mb-q">{q.text} = ?</div>
          <div className="mb-choices">
            {q.choices.map((c) => (
              <button
                key={c}
                type="button"
                className={`mb-choice ${
                  picked !== null
                    ? c === q.answer
                      ? "right"
                      : c === picked
                        ? "wrong"
                        : ""
                    : ""
                }`}
                onClick={() => choose(c)}
                disabled={picked !== null || doorOpen}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {phase === "won" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            🏆
          </div>
          <h2>หนีออกมาได้!</h2>
          <p>ใช้เวลาทั้งหมด {fmt(elapsed)}</p>
          <button className="btn primary" type="button" onClick={start}>
            เล่นใหม่
          </button>
        </div>
      )}
    </div>
  );
}
