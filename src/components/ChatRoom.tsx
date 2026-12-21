"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Avatar from "@/components/Avatar";
import { sendMessageAction } from "@/app/actions";
import { timeAgo } from "@/lib/format";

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

/** ห้องแชทแบบ optimistic: ข้อความขึ้นทันทีตอนกดส่ง แล้วค่อยบันทึกเบื้องหลัง (ไม่ต้องรอ server) */
export default function ChatRoom({
  to,
  initial,
  other,
}: {
  to: string;
  initial: ChatMessage[];
  other: OtherAvatar;
}) {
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
                <div className={`bubble-row ${m.mine ? "mine" : ""}`}>
                  <div className="chat-bubble">{m.body}</div>
                  <div className="bubble-time">{m.id.startsWith("tmp-") ? "กำลังส่ง…" : timeAgo(m.at)}</div>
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
