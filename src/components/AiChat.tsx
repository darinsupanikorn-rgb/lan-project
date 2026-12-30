"use client";

import Link from "@/components/Link";
import { useEffect, useRef, useState } from "react";
import { askAiAction, clearAiAction, type AiAnswer } from "@/app/actions";
import { AiIntro, AiMark } from "@/components/Brand";

export type AiTurn = { id: string; q: string; answer: AiAnswer | null; failed?: boolean };

const FAILED = "ส่งคำถามไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง";

/** แชทบอทตัวเดียวใช้ทั้งผู้เยี่ยมชมและสมาชิก (สมาชิกได้ประวัติเดิมมาใน initial) */
export default function AiChat({
  initial,
  suggestions,
  saved,
}: {
  initial: AiTurn[];
  suggestions: { q: string; note: string }[];
  /** true = ประวัติถูกเก็บไว้ในบัญชี */
  saved: boolean;
}) {
  const [turns, setTurns] = useState(initial);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const count = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && turns.length) el.scrollTo({ top: el.scrollHeight });
  }, [turns]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy.current) return;
    busy.current = true;
    setPending(true);
    if (inputRef.current) inputRef.current.value = "";

    // เรื่องที่คุยค้างอยู่ + โปรเจคที่แสดงไปแล้ว สำหรับ "มีอีกไหม"
    const lastTopic = turns.findLastIndex((t) => t.answer?.topic);
    const topic = turns[lastTopic]?.answer?.topic ?? "";
    const seen = lastTopic < 0 ? [] : turns.filter((t) => t.answer?.topic === topic).flatMap((t) => t.answer?.projects.map((p) => p.slug) ?? []);

    const id = `new-${++count.current}`;
    setTurns((list) => [...list.filter((t) => !t.failed), { id, q, answer: null }]);
    const answer = await askAiAction(q, { topic, seen }).catch(() => null);
    setTurns((list) => list.map((t) => (t.id === id ? { ...t, answer, failed: !answer } : t)));
    busy.current = false;
    setPending(false);
  }

  async function clear() {
    if (busy.current) return;
    if (saved) {
      try {
        await clearAiAction();
      } catch {
        return;
      }
    }
    setTurns([]);
  }

  return (
    <>
      <div className="chat-head ai-head">
        <Link href="/" className="chat-exit" aria-label="ออกจากแชทบอท">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span>กลับ</span>
        </Link>
        <AiMark size={40} className="ai-orb" />
        <div className="chat-head-meta">
          <div className="chat-head-name">แชทบอท</div>
          <div className="chat-head-handle">ช่วยหาแอปและวิธีใช้ลาน</div>
        </div>
        {turns.length > 0 && (
          <button className="ai-clear" type="button" onClick={() => void clear()} disabled={pending}>
            ล้างแชท
          </button>
        )}
      </div>

      <section className="chat-panel ai-panel">
        <div className="ai-scroll" ref={scrollRef}>
          {turns.length === 0 ? (
            <section className="ai-hero">
              <AiIntro />
              <div className="ai-cards">
                {suggestions.map((s) => (
                  <button className="ai-card" type="button" key={s.q} onClick={() => void ask(s.q)}>
                    <b>{s.q}</b>
                    <span>{s.note}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <div className="ai-thread" role="log" aria-live="polite">
              {turns.map((turn, i) => (
                <div className="ai-turn" key={turn.id}>
                  {turn.q && <div className="ai-bubble me">{turn.q}</div>}
                  <Answer
                    turn={turn}
                    last={i === turns.length - 1}
                    onAsk={(q) => void ask(q)}
                    disabled={pending}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="ai-composer">
          <form
            className="ai-form"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(inputRef.current?.value ?? "");
            }}
          >
            <input
              ref={inputRef}
              name="q"
              maxLength={240}
              placeholder="เล่าปัญหา หรือถามวิธีใช้"
              aria-label="ถามแชทบอท"
              autoComplete="off"
              enterKeyHint="send"
            />
            <button className="btn primary ai-send" type="submit" disabled={pending}>
              ส่ง
            </button>
          </form>
          <p className="ai-hint">
            {saved ? "ประวัติเก็บไว้ในบัญชีคุณ ล้างได้ทุกเมื่อ" : "ไม่ต้องสมัคร คุยได้เลย ปิดหน้านี้แล้วประวัติจะหาย"}
          </p>
        </div>
      </section>
    </>
  );
}

function Answer({
  turn,
  last,
  onAsk,
  disabled,
}: {
  turn: AiTurn;
  last: boolean;
  onAsk: (q: string) => void;
  disabled: boolean;
}) {
  const a = turn.answer;
  if (!a && !turn.failed) {
    return (
      <div className="ai-bubble bot ai-typing" aria-label="กำลังหาคำตอบ">
        <i />
        <i />
        <i />
      </div>
    );
  }
  if (!a) {
    return (
      <div className="ai-bubble bot" role="alert">
        <p>{FAILED}</p>
        <button className="btn soft ai-go" type="button" onClick={() => onAsk(turn.q)} disabled={disabled}>
          ลองใหม่
        </button>
      </div>
    );
  }
  return (
    <div className="ai-bubble bot">
      <p>{a.text}</p>
      {a.projects.length > 0 && (
        <div className="ai-projects">
          {a.projects.map((p) => (
            <Link className="ai-project" href={`/p/${p.slug}`} key={p.slug}>
              <b>{p.title}</b>
              <span>{p.tagline}</span>
              <em>
                {p.category} · โดย {p.authorName}
              </em>
            </Link>
          ))}
        </div>
      )}
      {a.href &&
        (a.href.endsWith(".md") ? (
          <a className="btn soft ai-go" href={a.href} download>
            {a.hrefLabel}
          </a>
        ) : (
          <Link className="btn soft ai-go" href={a.href}>
            {a.hrefLabel}
          </Link>
        ))}
      {last && a.options.length > 0 && (
        <div className="ai-opts">
          {a.options.map((o) => (
            <button className="q-chip" type="button" key={o.q} onClick={() => onAsk(o.q)} disabled={disabled}>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
