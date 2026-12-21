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
  otherId,
  initial,
  other,
}: {
  to: string;
  otherId?: string;
  initial: ChatMessage[];
  other: OtherAvatar;
}) {
  const [serverMsgs, setServerMsgs] = useState<ChatMessage[]>(initial);
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const lastAtRef = useRef<string>(initial[initial.length - 1]?.at ?? "");

  useEffect(() => {
    lastAtRef.current = serverMsgs[serverMsgs.length - 1]?.at ?? "";
  }, [serverMsgs]);

  const messages = useMemo(() => [...serverMsgs, ...pending], [serverMsgs, pending]);

  const load = useCallback(
    async (incremental = true): Promise<{ messages: ChatMessage[]; incremental: boolean } | null> => {
      try {
        const qs = new URLSearchParams();
        if (otherId) qs.set("otherId", otherId);
        else qs.set("username", to);
        if (incremental && lastAtRef.current) {
          qs.set("after", lastAtRef.current);
        }
        const res = await fetch(`/api/chat/messages?${qs.toString()}`, { cache: "no-store" });
        if (!res.ok) return null;
        const data = (await res.json()) as { messages?: ChatMessage[]; incremental?: boolean };
        if (!Array.isArray(data.messages)) return null;
        return { messages: data.messages, incremental: Boolean(data.incremental) };
      } catch {
        return null;
      }
    },
    [to, otherId],
  );

  const applyLoaded = useCallback(
    (payload: { messages: ChatMessage[]; incremental: boolean } | null) => {
      if (!payload) return;
      if (!payload.incremental) {
        setServerMsgs((prev) => (sameList(prev, payload.messages) ? prev : payload.messages));
        return;
      }
      if (payload.messages.length === 0) return;
      setServerMsgs((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const added = payload.messages.filter((m) => !seen.has(m.id));
        return added.length ? [...prev, ...added] : prev;
      });
    },
    [],
  );

  // เลื่อนลงล่างสุดเมื่อมีข้อความใหม่
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  // poll เฉพาะข้อความใหม่ทุก 4 วิ (เฉพาะตอนแท็บมองเห็น)
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== "visible" || inFlight.current) return;
      inFlight.current = true;
      const payload = await load(true);
      inFlight.current = false;
      applyLoaded(payload);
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
  }, [load, applyLoaded]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = inputRef.current;
    const body = (input?.value ?? "").trim();
    if (!body) return;
    if (input) input.value = "";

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
    // ไม่ await: ข้อความแสดงแล้ว บันทึกเบื้องหลังแล้วดึงเฉพาะข้อความใหม่มาเติมทันที
    void sendMessageAction(fd)
      .then(async () => {
        const payload = await load(true);
        applyLoaded(payload);
        setPending((p) => p.filter((x) => x.id !== temp.id));
      })
      .catch(() => {
        setPending((p) => p.filter((x) => x.id !== temp.id));
      });
  }

  return (
    <>
      <div className="chat-thread" ref={threadRef}>
        {messages.length === 0 && <p className="empty chat-empty">ยังไม่มีข้อความ — เริ่มทักได้เลย</p>}

        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || dayKey(new Date(prev.at)) !== dayKey(new Date(m.at));
          const showAvatar = !m.mine && (newDay || Boolean(prev?.mine));
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="chat-day" role="separator">
                  <span>{dayLabel(m.at)}</span>
                </div>
              )}
              <div className={`bubble-line ${m.mine ? "mine" : ""}`}>
                {!m.mine &&
                  (showAvatar ? (
                    <Avatar user={other} className="av chat-av" />
                  ) : (
                    <span className="chat-av-ghost" aria-hidden="true" />
                  ))}
                <div className="bubble-wrap">
                  <div className="chat-bubble">{m.body}</div>
                  <span className="bubble-time">
                    {m.id.startsWith("tmp-") ? "กำลังส่ง…" : timeHM(m.at)}
                  </span>
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input
          ref={inputRef}
          className="chat-input"
          name="body"
          required
          maxLength={1000}
          placeholder="ข้อความ"
          autoComplete="off"
          enterKeyHint="send"
        />
        <button className="chat-send" type="submit" aria-label="ส่งข้อความ">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 3 10.5 13.5" />
            <path d="M21 3l-6.5 18-4-7.5L3 9.5z" />
          </svg>
        </button>
      </form>
    </>
  );
}
