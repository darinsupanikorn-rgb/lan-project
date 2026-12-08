"use client";

import Link from "next/link";
import CatArt from "@/components/CatArt";
import Sketch from "@/components/Sketch";
import { useScrollDots } from "@/components/useScrollDots";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";

export type CatItem = {
  label: string;
  count: number;
  cls: string;
  href: string;
};

export default function CategoryRail({ items }: { items: CatItem[] }) {
  const { attach, page, pages, active, update, goTo } = useScrollDots();

  return (
    <section className="cat-sec">
      <div className="sec-head">
        <h2>
          <span className="idx">01</span>เลือกหมวดหมู่
          <Sketch kind="underline" className="sk-head" delay={120} />
        </h2>
        <Link className="more" href="/search">
          ดูทั้งหมด ›
        </Link>
      </div>

      <div className="cat-wrap">
        <button
          className="cat-arrow left"
          onClick={() => page(-1)}
          aria-label="เลื่อนซ้าย"
          type="button"
        >
          ‹
        </button>

        <div className="cat-track" ref={attach} onScroll={update}>
          {items.map((c) => {
            const img = CATEGORY_IMAGES[c.label];
            return (
              <Link key={c.label} href={c.href} className={`catcard ${c.cls}`} data-reveal>
                {img ? (
                  <span
                    className="cat-bg"
                    style={{ backgroundImage: `url(${img})` }}
                    aria-hidden="true"
                  />
                ) : (
                  <CatArt category={c.label} />
                )}
                <span className="catcard-count">{c.count}</span>
                <span className="catcard-label">{c.label}</span>
              </Link>
            );
          })}
        </div>

        <button
          className="cat-arrow right"
          onClick={() => page(1)}
          aria-label="เลื่อนขวา"
          type="button"
        >
          ›
        </button>
      </div>

      {pages > 1 && (
        <div className="h-dots cat-dots">
          {Array.from({ length: pages }).map((_, i) => (
            <button
              key={i}
              type="button"
              className={`h-dot ${i === active ? "on" : ""}`}
              aria-label={`ไปหน้าที่ ${i + 1}`}
              onClick={() => goTo(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
