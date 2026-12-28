"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ProjectView } from "@/lib/queries";
import { thaiNum } from "@/components/Brand";

const INTERVAL_MS = 5000;

/**
 * สไลด์แนะนำโปรเจค ข้างฟอร์มเข้าสู่ระบบ/สมัคร (จอคอม)
 * เปลี่ยนเองทุก 5 วิ · กดจุดเลือกเองได้ · หยุดเมื่อเครื่องตั้ง "ลดการเคลื่อนไหว"
 */
export default function AuthShowcase({ projects }: { projects: ProjectView[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (projects.length < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % projects.length);
    }, INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [projects.length, paused]);

  if (!projects.length) return null;

  return (
    <aside
      className="auth-showcase"
      aria-label="โปรเจคบนลาน"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="as-head">
        <span className="as-kicker">
          <span className="as-dot" aria-hidden="true" />
          ที่รวมโปรเจคคนไทย
        </span>
        <h2>
          มีปัญหา หรือมีทางแก้
          <br />
          ก็มาที่ลาน
        </h2>
      </div>

      <div className="as-stage">
        {projects.map((p, i) => (
          <Link
            key={p.slug}
            href={`/p/${p.slug}`}
            className={`as-slide${i === index ? " is-on" : ""}`}
            aria-hidden={i === index ? undefined : true}
            tabIndex={i === index ? undefined : -1}
          >
            <span className={`as-cover ${p.gradient}`}>
              {p.coverUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={p.coverUrl} alt="" loading={i === 0 ? "eager" : "lazy"} />
              ) : (
                <span className="as-cover-text">{p.title}</span>
              )}
            </span>
            <span className="as-info">
              <span className="as-num">{thaiNum(i + 1)}</span>
              <span className="as-meta">
                <small>{p.category}</small>
                <b>{p.title}</b>
                <span className="as-problem">
                  {p.problem?.trim() ? (
                    <>
                      <em>แก้ปัญหา:</em> {p.problem.trim()}
                    </>
                  ) : (
                    p.tagline
                  )}
                </span>
              </span>
            </span>
          </Link>
        ))}
      </div>

      {projects.length > 1 && (
        <div className="as-dots">
          {projects.map((p, i) => (
            <button
              key={p.slug}
              type="button"
              className={i === index ? "on" : ""}
              aria-label={`โปรเจคที่ ${i + 1}: ${p.title}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => setIndex(i)}
            />
          ))}
        </div>
      )}
    </aside>
  );
}
