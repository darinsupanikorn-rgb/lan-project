"use client";

import { useEffect, useRef } from "react";

export type SketchKind = "underline" | "circle" | "arrow" | "star" | "wave";

const SHAPES: Record<SketchKind, { viewBox: string; paths: string[] }> = {
  underline: {
    viewBox: "0 0 240 18",
    paths: ["M4 9 L236 9"],
  },
  circle: {
    viewBox: "0 0 220 96",
    paths: [
      "M108 7 C 160 3, 208 22, 205 48 C 202 74, 150 90, 100 88 C 52 86, 8 68, 13 43 C 18 20, 62 9, 116 8",
    ],
  },
  arrow: {
    viewBox: "0 0 96 64",
    paths: ["M6 54 C 28 48, 54 32, 76 12", "M76 12 L58 16", "M76 12 L73 30"],
  },
  star: {
    viewBox: "0 0 64 64",
    paths: ["M32 6 L39 24 L58 25 L43 37 L48 56 L32 45 L16 56 L21 37 L6 25 L25 24 Z"],
  },
  wave: {
    viewBox: "0 0 220 24",
    paths: [
      "M4 14 C 18 4, 32 24, 46 14 C 60 4, 74 24, 88 14 C 102 4, 116 24, 130 14 C 144 4, 158 24, 172 14 C 186 4, 200 24, 216 14",
    ],
  },
};

/**
 * Sketch — ลายเส้นภาพวาดที่ค่อย ๆ เขียนตัวเองเมื่อเข้ามาในจอ
 * ใช้ pathLength=1 เพื่อให้ dash animation ใช้ได้กับทุกเส้นโดยไม่ต้องวัดความยาว
 */
export default function Sketch({
  kind = "underline",
  className = "",
  delay = 0,
  strokeWidth = 2.2,
}: {
  kind?: SketchKind;
  className?: string;
  delay?: number;
  strokeWidth?: number;
}) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--sk-delay", `${delay}ms`);

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      el.classList.add("draw");
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          el.classList.add("draw");
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [delay]);

  const shape = SHAPES[kind];

  return (
    <svg
      ref={ref}
      className={`sketch sketch-${kind} ${className}`}
      viewBox={shape.viewBox}
      fill="none"
      aria-hidden="true"
    >
      {shape.paths.map((d, i) => (
        <path
          key={i}
          d={d}
          pathLength={1}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ "--sk-i": i } as React.CSSProperties}
        />
      ))}
    </svg>
  );
}
