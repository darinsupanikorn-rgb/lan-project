"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { askAiPreviewAction } from "@/app/actions";

type PreviewProject = {
  slug: string;
  title: string;
  tagline: string;
  category: string;
  authorName: string;
};
type PreviewReply = {
  text: string;
  projects: PreviewProject[];
  href?: string;
  hrefLabel?: string;
  options?: { label: string; q: string }[];
};
type Turn = { q: string; reply: PreviewReply | null; error?: boolean };

export default function AiGuestChat({
  suggestions,
  notes,
}: {
  suggestions: string[];
  notes: Record<string, string>;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState(false);
  const latestRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    latestRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, pending]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || pending) return;
    setPending(true);
    setTurns((t) => [...t, { q, reply: null }]);
    try {
      const reply = await askAiPreviewAction(q);
      setTurns((t) => t.map((turn, i) => (i === t.length - 1 ? { q, reply } : turn)));
    } catch {
      setTurns((t) =>
        t.map((turn, i) =>
          i === t.length - 1
            ? { q, reply: { text: "ถามไม่สำเร็จในตอนนี้ ลองอีกครั้งนะครับ", projects: [] }, error: true }
            : turn,
        ),
      );
    } finally {
      setPending(false);
    }
  }

  const hasThread = turns.length > 0;

  return (
    <>
      {!hasThread && (
        <section className="ai-hero">
          <p className="ai-hello">สวัสดีครับ 👋 อยากให้ช่วยอะไร?</p>
          <div className="ai-cards">
            {suggestions.map((s) => (
              <button
                className="ai-card"
                type="button"
                key={s}
                onClick={() => void ask(s)}
                disabled={pending}
              >
                <b>{s}</b>
                <span>{notes[s] ?? "ถามผู้ช่วย"}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {hasThread && (
        <div className="ai-thread">
          {turns.map((turn, i) => (
            <div key={i} style={{ display: "contents" }}>
              <div className="ai-bubble me">{turn.q}</div>
              <div className="ai-bubble bot">
                <span className="ai-who">
                  <i className="ai-mini" aria-hidden="true">✦</i> ผู้ช่วย
                </span>
                <p>{turn.reply ? turn.reply.text : "กำลังคิด…"}</p>

                {turn.reply && turn.reply.projects.length > 0 && (
                  <div className="ai-projects">
                    {turn.reply.projects.map((p) => (
                      <Link className="ai-project" href={`/p/${p.slug}`} key={p.slug}>
                        <b>{p.title}</b>
                        <span>{p.tagline}</span>
                        <em>
                          โดย {p.authorName} · {p.category}
                        </em>
                      </Link>
                    ))}
                  </div>
                )}

                {turn.reply?.href &&
                  (turn.reply.href.endsWith(".md") ? (
                    <a className="btn soft ai-go" href={turn.reply.href} download>
                      {turn.reply.hrefLabel ?? "ไปต่อ"} ↓
                    </a>
                  ) : (
                    <Link className="btn soft ai-go" href={turn.reply.href}>
                      {turn.reply.hrefLabel ?? "ไปต่อ"} →
                    </Link>
                  ))}

                {turn.reply && turn.reply.options && turn.reply.options.length > 0 && (
                  <div className="ai-opts">
                    {turn.reply.options.map((o) => (
                      <button
                        className="q-chip"
                        type="button"
                        key={o.q}
                        onClick={() => void ask(o.q)}
                        disabled={pending}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          <div id="latest" ref={latestRef} />
        </div>
      )}

      <div className="ai-composer">
        <form
          className="ai-form"
          action={(fd) => void ask(String(fd.get("q") ?? ""))}
        >
          <input
            name="q"
            placeholder="พิมพ์คำถามของคุณ… เช่น “ลงโปรเจคยังไง”"
            aria-label="ถามผู้ช่วย"
            autoComplete="off"
            enterKeyHint="send"
          />
          <button className="btn primary ai-send" type="submit" disabled={pending}>
            {pending ? "กำลังถาม…" : "ถาม"}
          </button>
        </form>
        <p className="ai-hint">ดูประวัติย้อนหลังได้เมื่อเข้าสู่ระบบ</p>
      </div>
    </>
  );
}
