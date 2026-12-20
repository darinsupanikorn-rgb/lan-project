"use client";

import { useState } from "react";
import { ShareIcon } from "@/components/icons";

export default function ShareButton({ title }: { title: string }) {
  const [note, setNote] = useState<string | null>(null);

  function flash(text: string) {
    setNote(text);
    setTimeout(() => setNote(null), 2500);
  }

  async function onClick() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
    } catch {
      /* ผู้ใช้ยกเลิก — ไม่ต้องทำอะไร */
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("คัดลอกลิงก์แล้ว ✓");
    } catch {
      flash("คัดลอกไม่สำเร็จ — คัดลอกจากช่องที่อยู่เบราว์เซอร์แทนได้เลย");
    }
  }

  return (
    <span className="share-wrap">
      <button
        type="button"
        className="btn icon-only share-btn"
        title={note ?? "แชร์"}
        onClick={onClick}
        aria-label="แชร์โปรเจค"
      >
        {note ? "✓" : <ShareIcon />}
      </button>
      <span className="share-note" role="status" aria-live="polite">
        {note ?? ""}
      </span>
    </span>
  );
}
