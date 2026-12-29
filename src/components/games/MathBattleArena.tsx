"use client";

import Link from "@/components/Link";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import MathBattle from "@/components/games/MathBattle";
import type { MbDifficulty } from "@/lib/mathQuestions";
import {
  createRoomAction,
  joinRoomAction,
  startRoomAction,
  submitRoomScoreAction,
} from "@/app/play/math-battle/actions";
import type { MbRoom } from "@/lib/mathBattle";

type Me = { id: string; username: string; name: string };

const DIFFS: { key: MbDifficulty; label: string; note: string }[] = [
  { key: "easy", label: "ง่าย", note: "เลขเล็ก บวก ลบ คูณ" },
  { key: "medium", label: "กลาง", note: "มีหาร ตัวเลขโตขึ้น" },
  { key: "hard", label: "ยาก", note: "เลขใหญ่ ต้องคิดไว" },
];

const DIFF_LABEL: Record<MbDifficulty, string> = { easy: "ง่าย", medium: "กลาง", hard: "ยาก" };

export default function MathBattleArena({
  me,
  room,
  error,
}: {
  me: Me | null;
  room: MbRoom | null;
  error?: string;
}) {
  const [diff, setDiff] = useState<MbDifficulty>("medium");
  const [live, setLive] = useState<MbRoom | null>(room);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);

  // อัปเดตห้องจากเซิร์ฟเวอร์ทุก 1.5 วิ (จนจบเกม)
  useEffect(() => {
    if (!live || live.status === "done") return;
    const code = live.code;
    const t = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/mb-room/${code}`, { cache: "no-store" });
        const j = await res.json();
        if (!j.error) setLive(j as MbRoom);
      } catch {
        /* ignore */
      }
    }, 1500);
    return () => window.clearInterval(t);
  }, [live]);

  async function copyLink(code: string) {
    try {
      await navigator.clipboard.writeText(`${location.origin}/play/math-battle?room=${code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }

  async function handleFinish(r: { score: number; correct: number }) {
    if (!live || sent) return;
    setSent(true);
    await submitRoomScoreAction(live.id, r.score, r.correct);
  }

  /* ---------------- เมนู ---------------- */
  if (!live) {
    return (
      <div className="mb-lobby">
        {error === "slow" && <div className="alert bad">สร้างหรือเข้าห้องถี่เกินไป รอสักครู่แล้วลองใหม่</div>}
        {error === "room" && <div className="alert bad">ไม่พบห้องนี้ หรือห้องเต็มแล้ว</div>}

        <div className="mb-diffs" role="radiogroup" aria-label="ระดับความยาก">
          {DIFFS.map((d) => (
            <button
              key={d.key}
              type="button"
              className={`mb-diff ${diff === d.key ? "on" : ""}`}
              onClick={() => setDiff(d.key)}
              aria-pressed={diff === d.key}
            >
              <b>{d.label}</b>
              <span>{d.note}</span>
            </button>
          ))}
        </div>

        <MathBattle difficulty={diff} key={diff} />

        <div className="mb-online">
          <h2>แข่งออนไลน์ในแอป</h2>
          <p>สร้างห้องแล้วชวนเพื่อนมาแข่ง 60 วินาที ใครได้คะแนนมากกว่าชนะ</p>

          {me ? (
            <div className="mb-online-actions">
              <form action={createRoomAction}>
                <input type="hidden" name="difficulty" value={diff} />
                <button className="btn primary" type="submit">
                  สร้างห้องแข่ง
                </button>
              </form>

              <form action={joinRoomAction} className="mb-join">
                <input
                  name="code"
                  placeholder="รหัสห้อง เช่น AB3CD"
                  maxLength={5}
                  aria-label="รหัสห้อง"
                />
                <button className="btn" type="submit">
                  เข้าห้อง
                </button>
              </form>
            </div>
          ) : (
            <Link className="btn primary" href="/login?next=/play/math-battle">
              เข้าสู่ระบบเพื่อแข่งออนไลน์
            </Link>
          )}
        </div>
      </div>
    );
  }

  /* ---------------- ในห้อง ---------------- */
  const isHost = me?.id === live.host.id;
  const opponent = isHost ? live.guest : live.host;

  return (
    <div className="mb-room">
      <div className="mb-room-head">
        <div>
          <span className="mb-room-k">ห้องแข่ง · ระดับ {DIFF_LABEL[live.difficulty]}</span>
          <b className="mb-room-code">{live.code}</b>
        </div>

        <div className="mb-room-players">
          <span className="mb-player">
            <Avatar user={live.host} />
            {live.host.name}
          </span>
          <span className="mb-vs">vs</span>
          <span className="mb-player">
            {live.guest ? (
              <>
                <Avatar user={live.guest} />
                {live.guest.name}
              </>
            ) : (
              "รอผู้เล่น…"
            )}
          </span>
        </div>
      </div>

      {live.status === "waiting" && (
        <div className="mb-panel">
          <div className="mb-big" aria-hidden="true">
            ⏳
          </div>
          <h2>รอผู้เล่น…</h2>
          <p>ส่งรหัสหรือลิงก์ห้องให้เพื่อนในแอปมากดเข้าห้อง</p>

          <button className="btn" type="button" onClick={() => copyLink(live.code)}>
            {copied ? "คัดลอกแล้ว ✓" : "คัดลอกลิงก์ห้อง"}
          </button>

          {isHost && live.guest && (
            <form action={startRoomAction}>
              <input type="hidden" name="code" value={live.code} />
              <button className="btn primary" type="submit">
                เริ่มแข่ง
              </button>
            </form>
          )}

          {!isHost && <p className="mb-best">รอเจ้าของห้องกดเริ่มแข่ง…</p>}
        </div>
      )}

      {live.status === "playing" && (
        <>
          <div className="mb-racebar">
            <span>
              แข่งกับ <b>{opponent?.name ?? "คู่แข่ง"}</b>
            </span>
            <span>60 วินาที · คะแนนมากกว่าชนะ</span>
          </div>

          <MathBattle
            key={live.id}
            seed={live.seed}
            difficulty={live.difficulty}
            endsAt={live.endsAt}
            autoStart
            onFinish={handleFinish}
          />
        </>
      )}

      {live.status === "done" &&
        (() => {
          const sorted = [...live.players].sort(
            (a, b) => b.score - a.score || b.correct - a.correct,
          );
          const tie = sorted.length > 1 && sorted[0].score === sorted[1].score;
          const winner = tie ? null : sorted[0];

          return (
            <div className="mb-panel">
              <div className="mb-big" aria-hidden="true">
                {winner ? "🏆" : "🤝"}
              </div>
              <h2>{winner ? `${winner.user.name} ชนะ!` : "เสมอ!"}</h2>

              <div className="mb-result-list">
                {sorted.map((p, i) => (
                  <div className={`mb-result-row ${i === 0 ? "top" : ""}`} key={p.user.id}>
                    <Avatar user={p.user} />
                    <b>{p.user.name}</b>
                    <span>
                      {p.score} คะแนน · ถูก {p.correct} ข้อ
                    </span>
                  </div>
                ))}
              </div>

              {live.players.length < 2 && (
                <p className="mb-best">คู่แข่งยังไม่ส่งผล — แสดงเท่าที่มี</p>
              )}

              <div className="mb-again">
                <Link className="btn primary" href="/play/math-battle">
                  เล่นใหม่
                </Link>
                <Link className="btn" href="/p/math-battle">
                  ดูโปรเจค
                </Link>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
