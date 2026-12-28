"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";
import CatArt from "@/components/CatArt";

export type CatItem = { label: string; count: number; cls: string; href: string };

export default function CategoryRail({ items }: { items: CatItem[] }) {
  const [track, setTrack] = useState<HTMLDivElement | null>(null);
  const [stops, setStops] = useState([0]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!track) return;
    function measure() {
      if (!track) return;
      const cards = Array.from(track.children) as HTMLElement[];
      const first = cards[0];
      if (!first) return;
      const step = cards[1] ? cards[1].offsetLeft - first.offsetLeft : first.offsetWidth;
      const visible = Math.max(1, Math.floor((track.clientWidth + 16) / step));
      const max = Math.max(0, track.scrollWidth - track.clientWidth);
      const positions = [0];
      for (let i = visible; i < cards.length; i += visible) {
        const position = Math.min(max, cards[i].offsetLeft - first.offsetLeft);
        if (position > positions[positions.length - 1]) positions.push(position);
      }
      if (positions[positions.length - 1] < max) positions.push(max);
      setStops(positions);
      setActive(positions.reduce((best, value, i) => Math.abs(value - track.scrollLeft) < Math.abs(positions[best] - track.scrollLeft) ? i : best, 0));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    measure();
    return () => observer.disconnect();
  }, [track, items.length]);

  function goTo(page: number) {
    track?.scrollTo({ left: stops[Math.max(0, Math.min(stops.length - 1, page))], behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  if (!items.length) return null;
  return (
    <section className="category-gallery" aria-labelledby="category-title" data-tour="categories">
      <div className="sec-head">
        <h2 id="category-title">เลือกตามหมวดหมู่</h2>
        <Link className="more" href="/apps">ดูทั้งหมด ›</Link>
      </div>
      <div className="category-viewport">
        <button className="category-prev" type="button" aria-label="หมวดหมู่ก่อนหน้า" aria-controls="category-track" disabled={active === 0} onClick={() => goTo(active - 1)}><svg viewBox="0 0 24 32" aria-hidden="true"><path d="m19 3-13 13 13 13" /></svg></button>
        <div id="category-track" className="category-track" ref={setTrack} onScroll={() => {
          if (track) setActive(stops.reduce((best, value, i) => Math.abs(value - track.scrollLeft) < Math.abs(stops[best] - track.scrollLeft) ? i : best, 0));
        }}>
          {items.map((category, i) => (
            <Link className={`category-tile category-tone-${i % 5}`} href={category.href} key={category.label} aria-label={`${category.label} ${category.count} โปรเจค`}>
              {CATEGORY_IMAGES[category.label] ? (
                <Image
                  src={CATEGORY_IMAGES[category.label]}
                  alt=""
                  fill
                  sizes="(max-width: 700px) 46vw, (max-width: 1000px) 33vw, 25vw"
                />
              ) : <CatArt category={category.label} />}
              <span className="category-tint" aria-hidden="true" />
              <span className="category-name">{category.label}</span>
              {/* จำนวนโปรเจคในหมวด — โชว์เฉพาะบนมือถือ (ดู calm.css) */}
              <span className="category-count">{category.count} โปรเจค</span>
            </Link>
          ))}
        </div>
        <button className="category-next" type="button" aria-label="หมวดหมู่ถัดไป" aria-controls="category-track" disabled={active === stops.length - 1} onClick={() => goTo(active + 1)}><svg viewBox="0 0 24 32" aria-hidden="true"><path d="m5 3 13 13-13 13" /></svg></button>
      </div>
      {stops.length > 1 && <div className="category-pages" aria-label="หน้าหมวดหมู่">
        {stops.map((_, i) => <button key={i} type="button" aria-label={`หมวดหมู่หน้า ${i + 1}`} aria-current={i === active ? "true" : undefined} onClick={() => goTo(i)}><span /></button>)}
      </div>}
    </section>
  );
}
