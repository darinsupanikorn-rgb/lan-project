"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * ScrollReveal — เผยเนื้อหาเมื่อเลื่อนมาถึง
 * - สแกนเฉพาะตอนเปลี่ยนหน้า (pathname) ใน requestAnimationFrame เดียว (ไม่ติด MutationObserver ทั้ง body ตลอดเวลา)
 * - ของที่อยู่ในจอตอนโหลด: แสดงทันที (ไม่กระพริบ)
 */
export default function ScrollReveal() {
  const pathname = usePathname();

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

    const raf = window.requestAnimationFrame(() => {
      const elements = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]:not(.in)"));
      const vhLimit = window.innerHeight * 0.92;
      // อ่านตำแหน่งทั้งหมดรวดเดียวก่อนเขียน DOM เพื่อกัน Forced Synchronous Reflow
      const measurements = elements.map((el) => {
        const inCarousel = Boolean(el.closest(".shelf") || el.closest(".cat-track"));
        const rect = inCarousel ? null : el.getBoundingClientRect();
        return { el, inCarousel, rect };
      });

      for (const { el, inCarousel, rect } of measurements) {
        if (inCarousel || (rect && rect.top < vhLimit && rect.bottom > 0)) {
          el.classList.add("in");
          continue;
        }
        const group = el.parentElement;
        const idx = group
          ? Array.from(group.children)
              .filter((c) => c instanceof HTMLElement && c.hasAttribute("data-reveal"))
              .indexOf(el)
          : 0;
        el.style.setProperty("--rd", `${Math.min(Math.max(idx, 0), 6) * 70}ms`);
        el.classList.add("armed");
        io.observe(el);
      }
    });

    return () => {
      window.cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [pathname]);

  return null;
}
