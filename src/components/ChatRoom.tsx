"use client";

import { useEffect, useRef, useState } from "react";
import { sendMessageAction } from "@/app/actions";
import { timeAgo } from "@/lib/format";

export type ChatMessage = { id: string; body: string; at: string; mine: boolean };

/** ห้องแชทแบบ optimistic: ข้อความขึ้นทันทีตอนกดส่ง แล้วค่อยบันทึกเบื้องหลัง (ไม่ต้องรอ server) */
export default function ChatRoom({ to, initial }: { to: string; initial: ChatMessage[] }) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // เลื่อนลงล่างสุดเมื่อมีข้อความใหม่
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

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
    setMessages((m) => [...m, temp]);

    const fd = new FormData();
    fd.set("to", to);
    fd.set("body", body);
    // ไม่ await: ปล่อยให้บันทึกเบื้องหลัง ข้อความแสดงไปแล้ว
    void sendMessageAction(fd).catch(() => {});
  }

  return (
    <>
      <div className="chat-thread" ref={threadRef}>
        {messages.length === 0 && <p className="empty chat-empty">ยังไม่มีข้อความ — เริ่มทักได้เลย</p>}

        {messages.map((m) => (
          <div className={`bubble-row ${m.mine ? "mine" : ""}`} key={m.id}>
            <div className="chat-bubble">{m.body}</div>
            <div className="bubble-time">{m.id.startsWith("tmp-") ? "กำลังส่ง…" : timeAgo(m.at)}</div>
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <input
          ref={inputRef}
          className="chat-input"
          name="body"
          required
          maxLength={1000}
          placeholder="พิมพ์ข้อความ…"
          autoComplete="off"
        />
        <button className="btn primary" type="submit">
          ส่ง
        </button>
      </form>
    </>
  );
}
