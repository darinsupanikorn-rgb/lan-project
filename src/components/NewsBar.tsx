"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { NewsItem } from "@/lib/queries";

const INTERVAL_MS = 5000;
const RESUME_AFTER_TOUCH_MS = 7000;

/**
 * NewsBar — สไลด์บาร์ข่าวประจำสัปดาห์ด้านบนหน้าแรก
 * เลื่อนเองทุก 5 วิ · แตะแล้วหยุดชั่วคราว 7 วิ · เคารพ "ลดการเคลื่อนไหว"
 */
export default function NewsBar({ items }: { items: NewsItem[] }) {
  const [index, setIndex] = useState(0);
  const pausedRef = useRef(false);
  const resumeTimer = useRef<number | null>(null);

  useEffect(() => {
    if (items.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const tick = window.setInterval(() => {
      if (pausedRef.current || document.hidden) return;
      setIndex((i) => (i + 1) % items.length);
    }, INTERVAL_MS);

    return () => window.clearInterval(tick);
  }, [items.length]);

  useEffect(() => {
    return () => {
      if (resumeTimer.current) window.clearTimeout(resumeTimer.current);
    };
  }, []);

  function pause() {
    pausedRef.current = true;
    if (resumeTimer.current) window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => {
      pausedRef.current = false;
    }, RESUME_AFTER_TOUCH_MS);
  }

  function goTo(i: number) {
    pause();
    setIndex((i + items.length) % items.length);
  }

  if (!items.length) return null;

  const active = items[Math.min(index, items.length - 1)];

  return (
    <div className="news-bar" aria-label="ข่าวประจำสัปดาห์">
      <span className="nb-tag">ข่าว</span>

      <div className="nb-viewport">
        <div
          className="nb-track"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {items.map((n) => (
            <Link className="nb-slide" href={n.href || "/news"} key={n.id}>
              <b>{n.title}</b>
              {n.body && <span>— {n.body}</span>}
            </Link>
          ))}
        </div>
      </div>

      {items.length > 1 && (
        <div className="nb-dots">
          {items.map((n, i) => (
            <button
              key={n.id}
              type="button"
              className={`nb-dot ${i === index ? "on" : ""}`}
              aria-label={`ข่าวที่ ${i + 1}: ${n.title}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      )}

      <Link className="nb-all" href="/news" title={`ดูข่าวทั้งหมด (${active?.week ?? ""})`}>
        ทั้งหมด
      </Link>
    </div>
  );
}
