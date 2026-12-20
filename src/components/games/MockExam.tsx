"use client";

import { useState } from "react";

type Q = { prompt: string; answer: string; choices: string[]; source: string };

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* คำที่เอามาเป็นคำตอบได้: ภาษาอังกฤษ/รุ่น/ตัวเลข */
function extractTerms(text: string): string[] {
  const m = text.match(/[A-Za-z][A-Za-z0-9+#.-]{2,}|\d+(?:[.,]\d+)?/g) ?? [];
  return [...new Set(m)];
}

/**
 * สร้างข้อสอบแบบเติมคำจากเนื้อหาที่ผู้ใช้ใส่
 * - เลือกคำสำคัญ/ตัวเลข/คำอังกฤษจากแต่ละบรรทัด
 * - ตัวเลือกผิดมาจากคำอื่นในเนื้อหาเดียวกัน
 */
function generate(content: string, count: number): Q[] {
  const lines = content
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 12);

  const allTerms = extractTerms(content);
  const wordPool = lines
    .flatMap((l) => l.split(/\s+/))
    .map((w) => w.replace(/[.,;:!?()"']/g, ""))
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w));

  const pool = [...new Set([...allTerms, ...wordPool])];
  const qs: Q[] = [];
  const usedPrompts = new Set<string>();

  for (const line of lines) {
    if (qs.length >= count) break;

    const inLine = extractTerms(line);
    const longestWord = line
      .split(/\s+/)
      .map((w) => w.replace(/[.,;:!?()"']/g, ""))
      .filter((w) => w.length >= 4 && !/^\d+$/.test(w))
      .sort((a, b) => b.length - a.length)[0];

    const answer = inLine[0] ?? longestWord;
    if (!answer || !line.includes(answer)) continue;

    const prompt = line.replace(answer, "____");
    if (usedPrompts.has(prompt)) continue;
    usedPrompts.add(prompt);

    const distractors = shuffle(pool.filter((t) => t !== answer)).slice(0, 3);
    if (distractors.length < 3) continue;

    qs.push({
      prompt,
      answer,
      choices: shuffle([answer, ...distractors]),
      source: line,
    });
  }

  return qs;
}

export default function MockExam() {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [count, setCount] = useState(5);
  const [note, setNote] = useState("");

  const [qs, setQs] = useState<Q[]>([]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [answers, setAnswers] = useState<(string | null)[]>([]);
  const [phase, setPhase] = useState<"form" | "exam" | "result">("form");
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  function build() {
    if (content.trim().length < 20) {
      setNote("ใส่เนื้อหาก่อนอย่างน้อย 20 ตัวอักษร");
      return;
    }
    const list = generate(content, count);
    if (!list.length) {
      setNote(
        "ยังสร้างข้อสอบจากเนื้อหานี้ไม่ได้ — ลองใส่บรรทัดที่มีคำศัพท์ ตัวเลข หรือคำภาษาอังกฤษ และมีอย่างน้อย 4 คำที่ต่างกัน",
      );
      return;
    }
    setNote(list.length < count ? `เนื้อหานี้สร้างได้ ${list.length} ข้อ` : "");
    setQs(list);
    setAnswers(Array(list.length).fill(null));
    setIdx(0);
    setPicked(null);
    setPhase("exam");
    setStartedAt(Date.now());
    setElapsed(0);
  }

  function choose(c: string) {
    if (picked) return;
    setPicked(c);
    setAnswers((a) => {
      const next = [...a];
      next[idx] = c;
      return next;
    });
  }

  function next() {
    if (idx + 1 >= qs.length) {
      setElapsed(Math.max(0, Math.round((Date.now() - startedAt) / 1000)));
      setPhase("result");
      return;
    }
    setIdx((i) => i + 1);
    setPicked(null);
  }

  function retry() {
    setAnswers(Array(qs.length).fill(null));
    setIdx(0);
    setPicked(null);
    setPhase("exam");
    setStartedAt(Date.now());
    setElapsed(0);
  }

  const score = answers.filter((a, i) => a === qs[i]?.answer).length;

  return (
    <div className="exam">
      {phase === "form" && (
        <div className="exam-form">
          {note && <div className="alert bad">{note}</div>}

          <label className="field">
            <span className="field-label">หัวข้อข้อสอบ (ไม่บังคับ)</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder="เช่น สรุปชีวะบทที่ 3"
            />
          </label>

          <label className="field">
            <span className="field-label">เนื้อหาที่จะออกข้อสอบ *</span>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={8}
              maxLength={8000}
              placeholder={"วางสรุป/โน้ตเรียนตรงนี้…\nตัวอย่าง:\nDNA เก็บสารพันธุกรรม\nไมโทคอนเดรียสร้าง ATP\nน้ำเดือดที่ 100 องศา"}
            />
          </label>

          <div className="exam-row">
            <label className="field">
              <span className="field-label">จำนวนข้อ</span>
              <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[5, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} ข้อ
                  </option>
                ))}
              </select>
            </label>
            <button className="btn primary" type="button" onClick={build}>
              สร้างข้อสอบ
            </button>
          </div>

          <p className="mb-best">
            ระบบสร้างข้อสอบแบบเติมคำจากเนื้อหาของคุณเอง (ไม่ส่งข้อมูลออกนอกเครื่อง)
          </p>
        </div>
      )}

      {phase === "exam" && qs[idx] && (
        <div className="mb-panel exam-card">
          <span className="mb-kind">
            {title ? title + " · " : ""}ข้อ {idx + 1} / {qs.length}
          </span>

          <div className="exam-prompt">{qs[idx].prompt}</div>

          <div className="mb-choices one-col">
            {qs[idx].choices.map((c) => (
              <button
                key={c}
                type="button"
                className={`mb-choice text ${picked ? (c === qs[idx].answer ? "right" : c === picked ? "wrong" : "") : ""}`}
                onClick={() => choose(c)}
                disabled={Boolean(picked)}
              >
                {c}
              </button>
            ))}
          </div>

          {picked && (
            <div className={`mb-verdict ${picked === qs[idx].answer ? "ok" : "bad"}`}>
              {picked === qs[idx].answer
                ? "ถูกต้อง!"
                : `ยังไม่ถูก — คำตอบคือ ${qs[idx].answer}`}
            </div>
          )}

          <button className="btn primary" type="button" onClick={next} disabled={!picked}>
            {idx + 1 >= qs.length ? "ดูผลสอบ" : "ข้อถัดไป"}
          </button>
        </div>
      )}

      {phase === "result" && (
        <div className="exam-result">
          <div className="mb-panel">
            <div className="mb-big" aria-hidden="true">
              {score === qs.length ? "🏆" : score >= qs.length / 2 ? "👍" : "📚"}
            </div>
            <h2>
              ได้ {score} / {qs.length}
            </h2>
            <p>ใช้เวลา {elapsed} วินาที</p>
            <div className="mb-again">
              <button className="btn primary" type="button" onClick={retry}>
                ทำอีกครั้ง
              </button>
              <button className="btn" type="button" onClick={() => setPhase("form")}>
                สร้างใหม่
              </button>
            </div>
          </div>

          <div className="exam-review">
            {qs.map((q, i) => (
              <div
                className={`exam-rev ${answers[i] === q.answer ? "ok" : "bad"}`}
                key={i}
              >
                <b>
                  ข้อ {i + 1}: {answers[i] === q.answer ? "ถูก" : "ผิด"}
                </b>
                <p>{q.prompt}</p>
                <span>
                  คำตอบของคุณ: {answers[i] ?? "ไม่ได้ตอบ"} · เฉลย: <em>{q.answer}</em>
                </span>
                <span className="exam-src">จากเนื้อหา: {q.source}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
