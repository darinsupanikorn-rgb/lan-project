"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ProjectView } from "@/lib/queries";
import { sizedMediaUrl } from "@/lib/media";
import Avatar from "@/components/Avatar";

const AUTOPLAY_MS = 4500;

export default function HeroCarousel({ items }: { items: ProjectView[] }) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pointerDown, setPointerDown] = useState(false);
  const paused = hovered || focused || pointerDown;

  const project = items[index] ?? items[0];

  // อัตโนมัติเลื่อนสไลด์ทุก ~4.5 วิ — หยุดเมื่อ hover/focus/กดค้างอยู่/แท็บซ่อน/ลดการเคลื่อนไหว
  // (เปลี่ยน index ด้วยตนเองจะสร้าง timer ใหม่โดยอัตโนมัติจาก dependency)
  useEffect(() => {
    if (items.length <= 1 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setIndex((i) => (i + 1) % items.length);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(id);
  }, [paused, index, items.length]);

  if (!project) return null;

  const go = (next: number) => setIndex(((next % items.length) + items.length) % items.length);

  return (
    <section
      className="hero-carousel featured-project"
      aria-label="ผลงานน่าสนใจ"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      onPointerDown={() => setPointerDown(true)}
      onPointerUp={() => setPointerDown(false)}
      onPointerCancel={() => setPointerDown(false)}
      onPointerLeave={() => setPointerDown(false)}
    >
      <div className={`hero${project.coverUrl ? " hero-with-cover" : ""}`}>
        {project.coverUrl && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            className="hero-cover-img"
            src={sizedMediaUrl(project.coverUrl, 1280)}
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            decoding="async"
          />
        )}
        <div className="hero-in featured-copy" aria-live="polite" aria-atomic="true">
          <div className="hero-text">
            <h1>{project.title}</h1>
            <p className="what">{project.tagline}</p>
          </div>
          <div className="actions">
            <Link className="btn primary" href={`/p/${project.slug}`}>ดูโปรเจค</Link>
            <Link className="by" href={`/u/${project.author.username}`}>
              <Avatar user={project.author} />
              โดย {project.author.name}
            </Link>
          </div>
        </div>
        {items.length > 1 && (
          <div className="hero-navigation">
            <button className="hero-arrow left" type="button" aria-label="ผลงานก่อนหน้า" onClick={() => go(index - 1)}>‹</button>
            <button className="hero-arrow right" type="button" aria-label="ผลงานถัดไป" onClick={() => go(index + 1)}>›</button>
            <div className="hero-dots">
              {items.map((item, i) => (
                <button key={item.slug} type="button" className={`hero-dot ${i === index ? "on" : ""}`} aria-label={`ดูผลงาน ${item.title}`} aria-pressed={i === index} onClick={() => go(i)} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
