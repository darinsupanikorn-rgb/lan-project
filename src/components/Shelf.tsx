"use client";

import { useScrollDots } from "@/components/useScrollDots";

export default function Shelf({ children }: { children: React.ReactNode }) {
  const { attach, pages, active, atEnd, update, goTo } = useScrollDots();

  return (
    <div className={`h-scroll ${atEnd ? "at-end" : ""}`}>
      <div className="shelf" ref={attach} onScroll={update}>
        {children}
      </div>

      <div className="h-fade" aria-hidden="true" />

      {pages > 1 && (
        <div className="h-dots" role="tablist" aria-label="เลื่อนดูรายการ">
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
    </div>
  );
}
