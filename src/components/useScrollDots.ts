"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * จุดบอกตำแหน่งของแถวที่เลื่อนแนวนอนได้
 * เก็บ element ไว้ใน state (ไม่ใช้ ref) เพื่อให้เข้ากับ React Compiler lint
 */
export function useScrollDots() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [pages, setPages] = useState(1);
  const [active, setActive] = useState(0);
  const [atEnd, setAtEnd] = useState(false);

  const update = useCallback(() => {
    if (!el) return;
    const pageW = el.clientWidth || 1;
    const total = Math.max(1, Math.round(el.scrollWidth / pageW));
    setPages(total);
    setActive(Math.min(total - 1, Math.round(el.scrollLeft / pageW)));
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 6);
  }, [el]);

  const attach = useCallback((node: HTMLDivElement | null) => {
    setEl(node);
  }, []);

  useEffect(() => {
    if (!el) return;
    const raf = requestAnimationFrame(update);
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [el, update]);

  const goTo = useCallback(
    (i: number) => {
      if (!el) return;
      el.scrollTo({ left: i * el.clientWidth });
    },
    [el],
  );

  const page = useCallback(
    (dir: number) => {
      if (!el) return;
      el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 240) });
    },
    [el],
  );

  return { attach, pages, active, atEnd, update, goTo, page };
}
