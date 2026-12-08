"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ProjectView } from "@/lib/queries";
import Avatar from "@/components/Avatar";

const INTERVAL_MS = 4500;
const RESUME_AFTER_TOUCH_MS = 7000;

export default function HeroCarousel({ items }: { items: ProjectView[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const pausedRef = useRef(false);
  const resumeTimer = useRef<number | null>(null);

  function goTo(i: number) {
    const track = trackRef.current;
    if (!track) return;
    const next = (i + items.length) % items.length;
    track.scrollTo({ left: next * track.clientWidth });
    setIndex(next);
  }

  function onScroll() {
    const track = trackRef.current;
    if (!track) return;
    const i = Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
    if (i >= 0 && i < items.length) setIndex(i);
  }

  /* เลื่อนอัตโนมัติ — หยุดชั่วคราวเมื่อ hover/แตะ แล้วกลับมาเอง */
  useEffect(() => {
    if (!items.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const tick = window.setInterval(() => {
      if (pausedRef.current) return;
      if (document.hidden) return;
      const track = trackRef.current;
      if (!track || track.clientWidth === 0) return;

      const current = Math.round(track.scrollLeft / track.clientWidth);
      const next = (current + 1) % items.length;
      track.scrollTo({ left: next * track.clientWidth });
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
  }

  function resumeSoon(ms = 0) {
    if (resumeTimer.current) window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => {
      pausedRef.current = false;
    }, ms);
  }

  if (!items.length) return null;

  return (
    <div
      className="hero-carousel"
      onPointerDown={pause}
      onTouchStart={pause}
      onTouchEnd={() => resumeSoon(RESUME_AFTER_TOUCH_MS)}
    >
      <div className="hero-track" ref={trackRef} onScroll={onScroll}>
        {items.map((p) => {
          const dev = p.author;
          return (
            <section className="hero" key={p.slug}>
              <div className="hero-in">
                <div className="eyebrow">★ ผลงานเด่นประจำสัปดาห์</div>
                <h1>{p.title}</h1>
                <p className="what">{p.tagline}</p>
                <div className="actions">
                  <Link className="btn primary" href={`/p/${p.slug}`}>
                    ลองใช้เลย
                  </Link>
                  <Link className="btn ghost" href={`/p/${p.slug}`}>
                    ดูรายละเอียด
                  </Link>
                  <span className="by">
                    <Avatar user={dev} />
                    โดย {dev.name}
                  </span>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      <button
        type="button"
        className="hero-arrow left"
        aria-label="ก่อนหน้า"
        onClick={() => {
          pause();
          goTo(index - 1);
          resumeSoon(RESUME_AFTER_TOUCH_MS);
        }}
      >
        ‹
      </button>
      <button
        type="button"
        className="hero-arrow right"
        aria-label="ถัดไป"
        onClick={() => {
          pause();
          goTo(index + 1);
          resumeSoon(RESUME_AFTER_TOUCH_MS);
        }}
      >
        ›
      </button>

      <div className="hero-dots">
        {items.map((p, i) => (
          <button
            key={p.slug}
            type="button"
            className={`hero-dot ${i === index ? "on" : ""}`}
            aria-label={`ไปที่ ${p.title}`}
            onClick={() => {
              pause();
              goTo(i);
              resumeSoon(RESUME_AFTER_TOUCH_MS);
            }}
          />
        ))}
      </div>
    </div>
  );
}
