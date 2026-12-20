"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const EVENT = "sila:login-required";

/** เรียกจากปุ่มที่ต้องเข้าสู่ระบบก่อน (ถูกใจ/ติดตาม/รีโพสต์/คอมเมนต์ ฯลฯ) */
export function requireLogin(next: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<{ next: string }>(EVENT, { detail: { next } }));
}

export default function LoginRequiredModal() {
  const [next, setNext] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ next?: string }>).detail;
      setNext(detail?.next && detail.next.startsWith("/") ? detail.next : "/");
    };
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
  }, []);

  if (!next) return null;

  return (
    <div className="login-modal-overlay" onClick={() => setNext(null)}>
      <div
        className="login-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="เข้าสู่ระบบเพื่อใช้ฟีเจอร์นี้"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>เข้าสู่ระบบเพื่อใช้ฟีเจอร์นี้</h2>
        <p>กดถูกใจ ติดตาม รีโพสต์ หรือแสดงความคิดเห็นได้ทันทีหลังเข้าสู่ระบบ</p>
        <div className="login-modal-actions">
          <Link
            className="btn primary"
            href={`/login?next=${encodeURIComponent(next)}`}
            onClick={() => setNext(null)}
          >
            เข้าสู่ระบบ
          </Link>
          <button className="btn ghost" type="button" onClick={() => setNext(null)}>
            ปิด
          </button>
        </div>
      </div>
    </div>
  );
}
