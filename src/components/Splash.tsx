"use client";

import { useEffect, useState } from "react";

const KEY = "silanakhon-splash";

/**
 * Splash ตอนเปิดแอป: จรวดกระดาษวาดเส้นบินเฉียงขึ้น
 * - แสดงครั้งเดียวต่อ session (จำใน sessionStorage)
 * - CSS ซ่อนเองถ้าเคยเห็นแล้ว หรือผู้ใช้ตั้ง "ลดการเคลื่อนไหว"
 */
export default function Splash() {
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    try {
      // เห็น splash ไปแล้วใน session นี้ (เช่น component remount ตอนเปลี่ยนหน้า) — ไม่โชว์ซ้ำ
      if (sessionStorage.getItem(KEY)) {
        // CSS (html[data-splash="seen"] .splash) ซ่อน splash ทันที ไม่ต้อง setState
        document.documentElement.dataset.splash = "seen";
        return;
      }
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    const t1 = window.setTimeout(() => setDone(true), 700);
    const t2 = window.setTimeout(() => setGone(true), 1150);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  if (gone) return null;

  return (
    <div
      className={`splash ${done ? "done" : ""}`}
      style={done ? { pointerEvents: "none" } : undefined}
      onClick={() => {
        setDone(true);
        window.setTimeout(() => setGone(true), 350);
      }}
      aria-hidden="true"
    >
      <div className="splash-in">
        <svg className="splash-art" viewBox="0 0 230 180" fill="none">
          {/* เส้นทางจรวด — บินเฉียงจากล่างซ้ายขึ้นขวา */}
          <path
            className="sp-trail"
            d="M14 160 C 48 154, 76 140, 96 120"
            pathLength={1}
          />

          {/* ประกาย */}
          <path className="sp-spark sp-spark-1" d="M186 34 v14 M179 41 h14" />
          <path className="sp-spark sp-spark-2" d="M42 52 v10 M37 57 h10" />

          {/* จรวดกระดาษ — เอียงตามเส้นทาง */}
          <g className="sp-rocket">
            <g transform="rotate(32 112 82)">
              <path className="sp-fill" d="M112 24 C 125 38, 130 60, 128 82 L 112 82 Z" />
              <path className="sp-line" d="M96 82 L72 106 L96 100" />
              <path className="sp-line" d="M128 82 L152 106 L128 100" />
              <path
                className="sp-line sp-body"
                d="M112 24 C 125 38, 130 60, 128 82 L 96 82 C 94 60, 99 38, 112 24 Z"
              />
              <circle className="sp-line" cx="112" cy="54" r="8" />
              <path className="sp-crease" d="M112 24 L112 82" />
              <path className="sp-crease" d="M96 82 L112 62 L128 82" />
              <path className="sp-crease" d="M112 24 L103 44 M112 24 L121 44" />
              <path className="sp-line" d="M100 94 L124 94" />
              <path className="sp-flame" d="M104 102 C 106 112, 110 116, 112 121 C 114 116, 118 112, 120 102" />
            </g>
          </g>
        </svg>

        <div className="splash-brand">Lan Project</div>
        <div className="splash-sub">space ของ นักพัฒนา และคนทั่วไป</div>
        <div className="splash-bar"><span style={{ animationDuration: "0.65s" }} /></div>
      </div>
    </div>
  );
}
