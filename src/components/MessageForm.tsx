"use client";

import { useRef, useTransition } from "react";
import { sendMessageAction } from "@/app/actions";

export default function MessageForm({ to }: { to: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();

  return (
    <form
      ref={formRef}
      className="chat-form"
      action={(fd) => {
        start(async () => {
          await sendMessageAction(fd);
          formRef.current?.reset();
        });
      }}
    >
      <input type="hidden" name="to" value={to} />
      <input
        className="chat-input"
        name="body"
        required
        maxLength={1000}
        placeholder="พิมพ์ข้อความ…"
        autoComplete="off"
      />
      <button className="btn primary" type="submit" disabled={pending}>
        {pending ? "…" : "ส่ง"}
      </button>
    </form>
  );
}
