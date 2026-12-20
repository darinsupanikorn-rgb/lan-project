"use client";

import { useEffect } from "react";

/**
 * ScrollReveal — เผยเนื้อหาเมื่อเลื่อนมาถึง
 * - ของที่อยู่ในจอตอนโหลด: แสดงทันที (ไม่กระพริบ)
 * - ของที่ยังไม่ถึง: ซ่อนแล้วค่อยเผยตอนเลื่อน
 * - รองรับเนื้อหาที่ stream เข้ามาทีหลัง
 */
export default function ScrollReveal() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce || !("IntersectionObserver" in window)) {
      document.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
        el.classList.add("in");
      });
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.04 },
    );

    const seen = new WeakSet<Element>();

    function register(el: HTMLElement) {
      if (seen.has(el)) return;
      seen.add(el);

      // การ์ดใน carousel แนวนอน: แสดงทันที
      if (el.closest(".shelf") || el.closest(".cat-track")) {
        el.classList.add("in");
        return;
      }

      const rect = el.getBoundingClientRect();
      const inViewport = rect.top < window.innerHeight * 0.92 && rect.bottom > 0;

      if (inViewport) {
        // อยู่ในจออยู่แล้ว — แสดงเลย ไม่ต้องรอ
        el.classList.add("in");
        return;
      }

      const group = el.parentElement;
      const idx = group
        ? Array.from(group.children).filter(
            (c) => c instanceof HTMLElement && c.hasAttribute("data-reveal"),
          ).indexOf(el)
        : 0;
      el.style.setProperty("--rd", `${Math.min(Math.max(idx, 0), 6) * 70}ms`);

      el.classList.add("armed");
      io.observe(el);
    }

    function scan(root: ParentNode) {
      if (root instanceof HTMLElement && root.matches("[data-reveal]")) register(root);
      root.querySelectorAll?.<HTMLElement>("[data-reveal]").forEach(register);
    }

    scan(document);

    const mo = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement) scan(node);
        });
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, []);

  return null;
}
