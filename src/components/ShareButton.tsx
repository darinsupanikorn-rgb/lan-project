"use client";

import { useState } from "react";

export default function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);

  async function onClick() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ผู้ใช้ยกเลิก — ไม่ต้องทำอะไร */
    }
  }

  return (
    <button
      type="button"
      className="btn icon-only share-btn"
      title={copied ? "คัดลอกลิงก์แล้ว" : "แชร์"}
      onClick={onClick}
      aria-label="แชร์โปรเจค"
    >
      {copied ? "✓" : "↗"}
    </button>
  );
}
