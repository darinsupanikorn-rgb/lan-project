"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Avatar from "@/components/Avatar";
import { sendMessageAction } from "@/app/actions";

export type ChatMessage = { id: string; body: string; at: string; mine: boolean };
type OtherAvatar = { initial: string; avatar: [string, string]; avatarUrl: string };

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return "วันนี้";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(y)) return "เมื่อวาน";
  return d.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

function timeHM(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.`;
}

const sameList = (a: ChatMessage[], b: ChatMessage[]) =>
  a.length === b.length && a.every((m, i) => m.id === b[i]?.id && m.body === b[i]?.body);

/**
 * ห้องแชทแบบ optimistic + poll เบา ๆ:
 * - กดส่ง → ข้อความขึ้นทันที (ไม่รอ server) แล้วบันทึกเบื้องหลัง
 * - หลังบันทึกสำเร็จ ดึงรายการจริงจาก /api/chat/messages มาแทน (ได้ id จริง + สถานะส่งแล้ว)
 * - ดึงข้อความใหม่ทุก 4 วิ ขณะเปิดหน้าอยู่ (เห็นข้อความที่อีกฝ่ายส่งมาโดยไม่ต้องรีโหลด)
 */
export default function ChatRoom({
  to,
  initial,
  other,
  starters,
  locked,
}: {
  to: string;
  initial: ChatMessage[];
  other: OtherAvatar;
  /** ข้อความตั้งต้นให้แตะ ตอนยังไม่มีข้อความ */
  starters?: string[];
  /** อ่านได้แต่ยังตอบไม่ได้: แสดงสิ่งนี้แทนช่องพิมพ์ */
  locked?: React.ReactNode;
}) {
  const [serverMsgs, setServerMsgs] = useState<ChatMessage[]>(initial);
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [failed, setFailed] = useState("");

  const messages = useMemo(() => [...serverMsgs, ...pending], [serverMsgs, pending]);

  const load = useCallback(async (): Promise<ChatMessage[] | null> => {
    try {
      const res = await fetch(`/api/chat/messages?username=${encodeURIComponent(to)}`, { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as { messages?: ChatMessage[] };
      return Array.isArray(data.messages) ? data.messages : null;
    } catch {
      return null;
    }
  }, [to]);

  // เลื่อนลงล่างสุดเมื่อมีข้อความใหม่
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  // poll ข้อความใหม่ทุก 4 วิ (เฉพาะตอนแท็บมองเห็น)
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== "visible" || inFlight.current) return;
      inFlight.current = true;
      const list = await load();
      inFlight.current = false;
      if (list) setServerMsgs((prev) => (sameList(prev, list) ? prev : list));
    };
    const id = window.setInterval(() => void tick(), 4000);
    const onVis = () => void tick();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [load]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = inputRef.current;
    const body = (input?.value ?? "").trim();
    if (!body) return;
    if (input) input.value = "";
    setFailed("");

    const temp: ChatMessage = {
      id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      body,
      at: new Date().toISOString(),
      mine: true,
    };
    setPending((p) => [...p, temp]);

    const fd = new FormData();
    fd.set("to", to);
    fd.set("body", body);
    // ไม่ await: ข้อความแสดงแล้ว บันทึกเบื้องหลังแล้วค่อยดึงรายการจริงมาแทน
    const giveBack = (reason: string) => {
      setPending((p) => p.filter((x) => x.id !== temp.id));
      setFailed(reason);
      // คืนข้อความให้แก้/ส่งใหม่ ถ้ายังไม่ได้พิมพ์อะไรต่อ
      if (inputRef.current && !inputRef.current.value) inputRef.current.value = body;
    };
    void sendMessageAction(fd)
      .then(async (sent) => {
        if (!sent?.ok) {
          giveBack(sent?.slow ? "ส่งถี่เกินไป รอสักครู่แล้วลองใหม่" : "ส่งไม่ได้ อีกฝ่ายอาจปิดรับข้อความจากคุณ");
          return;
        }
        const list = await load();
        if (list) setServerMsgs(list);
        setPending((p) => p.filter((x) => x.id !== temp.id));
      })
      .catch(() => giveBack("ส่งไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่"));
  }

  return (
    <>
      <div className="chat-thread" ref={threadRef}>
        {messages.length === 0 && (
          <div className="cr-start">
            <Avatar user={other} className="cx-av" />
            <p>{starters ? "มีอะไรให้แอดมินช่วย?" : "เริ่มทักได้เลย"}</p>
            {starters?.map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => {
                  if (!inputRef.current) return;
                  inputRef.current.value = `${t}: `;
                  inputRef.current.focus();
                }}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || dayKey(new Date(prev.at)) !== dayKey(new Date(m.at));
          const next = messages[i + 1];
          // ข้อความติดกันของคนเดียวกันภายใน 5 นาที = กลุ่มเดียว บอกเวลาครั้งเดียวท้ายกลุ่ม
          const joins = (a?: ChatMessage, b?: ChatMessage) =>
            Boolean(a && b && a.mine === b.mine && dayKey(new Date(a.at)) === dayKey(new Date(b.at)) && Date.parse(b.at) - Date.parse(a.at) < 300_000);
          const first = !joins(prev, m);
          const last = !joins(m, next);
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="chat-day" role="separator">
                  <span>{dayLabel(m.at)}</span>
                </div>
              )}
              <div className={`bubble-line ${m.mine ? "mine" : ""} ${first ? "first" : ""} ${last ? "last" : ""}`}>
                {!m.mine &&
                  (first ? (
                    <Avatar user={other} className="cx-av chat-av" />
                  ) : (
                    <span className="chat-av-ghost" aria-hidden="true" />
                  ))}
                <div className="bubble-wrap">
                  <div className="chat-bubble">{m.body}</div>
                  {(last || m.id.startsWith("tmp-")) && (
                    <span className="bubble-time">
                      {m.id.startsWith("tmp-") ? "กำลังส่ง…" : timeHM(m.at)}
                    </span>
                  )}
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>
      {failed && (
        <p className="cr-failed" role="alert">
          {failed}
        </p>
      )}
      {locked ?? <form className="chat-form" onSubmit={submit}>
        <input
          ref={inputRef}
          className="chat-input"
          name="body"
          required
          maxLength={1000}
          placeholder="พิมพ์ข้อความ"
          aria-label="พิมพ์ข้อความ"
          autoComplete="off"
          enterKeyHint="send"
        />
        <button className="chat-send" type="submit" aria-label="ส่งข้อความ">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 3 10.5 13.5" />
            <path d="M21 3l-6.5 18-4-7.5L3 9.5z" />
          </svg>
        </button>
      </form>}
    </>
  );
}
