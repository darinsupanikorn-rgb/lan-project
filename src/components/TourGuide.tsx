"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BrandSeal, thaiNum } from "@/components/Brand";
import { TOUR_OPEN_EVENT } from "@/lib/tour";

/**
 * ทัวร์นำทางแบบมาสคอตเดินไปชี้เป้าต่าง ๆ ในหน้าเว็บ
 * - แต่ละขั้นผูกกับ element ที่มี data-tour="<target>"
 * - มีสปอตไลต์เจาะช่องรอบเป้า + มาสคอตเดิน (transition) ไปพร้อมข้อความ
 * - แสดงครั้งแรกครั้งเดียว (localStorage) หรือบังคับเปิดด้วย ?tour=1
 */

export type TourStep = {
  target: string;
  kind: "girl" | "boy";
  title: string;
  body: string;
};

const STORAGE_KEY = "silanakhon-tour-v1";
const MASCOT = 76;
const GAP = 12;
const PAD = 12;

type Rect = { top: number; left: number; width: number; height: number };
type Size = { w: number; h: number };
type Side = "above" | "below";

const selector = (id: string) => `[data-tour="${id}"]`;

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/** ตำแหน่งกล่องมาสคอต+ข้อความ เทียบกับช่องสปอตไลต์ (คำนวณล้วน ทดสอบได้) */
function computeBox(hole: Rect, size: Size, vp: Size, gap = GAP, pad = PAD) {
  const spaceBelow = vp.h - (hole.top + hole.height);
  const spaceAbove = hole.top;
  const fitsBelow = spaceBelow >= size.h + gap + pad;
  const fitsAbove = spaceAbove >= size.h + gap + pad;
  const side: Side = fitsBelow || (!fitsAbove && spaceBelow >= spaceAbove) ? "below" : "above";
  const top = clamp(
    side === "below" ? hole.top + hole.height + gap : hole.top - gap - size.h,
    pad,
    Math.max(pad, vp.h - size.h - pad),
  );
  const left = clamp(
    hole.left + hole.width / 2 - size.w / 2,
    pad,
    Math.max(pad, vp.w - size.w - pad),
  );
  return { side, top, left };
}

export default function TourGuide({ steps }: { steps: TourStep[] }) {
  // true หลัง hydrate เท่านั้น (กัน SSR/hydration ไม่ตรงกันเรื่อง document/window)
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [index, setIndex] = useState(-1);
  const [hole, setHole] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState<Size | null>(null);
  const [size, setSize] = useState<Size>({ w: 360, h: 120 });
  const boxRef = useRef<HTMLDivElement>(null);

  /** หา step ถัดไป (ทิศ +1) หรือก่อนหน้า (-1) ที่มี element อยู่จริงในหน้า */
  const resolve = useCallback(
    (from: number, dir: 1 | -1 = 1): number => {
      for (let i = from; i >= 0 && i < steps.length; i += dir) {
        if (document.querySelector(selector(steps[i].target))) return i;
      }
      return -1;
    },
    [steps],
  );

  const finish = useCallback(() => {
    setIndex(-1);
    try {
      localStorage.setItem(STORAGE_KEY, "done");
    } catch {
      // localStorage ถูกปิด → แค่ไม่จำ
    }
  }, []);

  /** ปิดชั่วคราว (Esc/คลิกพื้นหลัง) — ไม่จำ จะได้เปิดใหม่ครั้งถัดไปได้ */
  const dismiss = useCallback(() => setIndex(-1), []);

  const next = useCallback(() => {
    const n = resolve(index + 1);
    if (n < 0) finish();
    else setIndex(n);
  }, [index, resolve, finish]);

  const back = useCallback(() => {
    const p = resolve(index - 1, -1);
    if (p >= 0) setIndex(p);
  }, [index, resolve]);

  // ไม่เปิดเองอัตโนมัติแล้ว (เดิมเด้งทับหน้าตอนเข้าเว็บครั้งแรก) — เปิดเมื่อกดปุ่ม ? หรือมี ?tour=1 เท่านั้น
  useEffect(() => {
    if (!mounted) return;
    const force = new URLSearchParams(window.location.search).get("tour") === "1";
    if (!force) return;
    const first = resolve(0);
    if (first < 0) return;
    const timer = setTimeout(() => setIndex(first), 300);
    return () => clearTimeout(timer);
  }, [mounted, resolve]);

  // เปิดทัวร์ซ้ำจากปุ่มภายนอกได้ (เช่น ? บน topbar)
  useEffect(() => {
    const onOpen = () => {
      const first = resolve(0);
      if (first >= 0) setIndex(first);
    };
    window.addEventListener(TOUR_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(TOUR_OPEN_EVENT, onOpen);
  }, [resolve]);

  // วัดตำแหน่งเป้า + ติดตามการเลื่อนจอ/เปลี่ยนขนาดจอ
  useEffect(() => {
    if (index < 0) return;
    const step = steps[index];
    let raf = 0;

    const measure = () => {
      const el = document.querySelector(selector(step.target)) as HTMLElement | null;
      if (!el) {
        setIndex(-1);
        return;
      }
      const r = el.getBoundingClientRect();
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setHole({ top: r.top, left: r.left, width: r.width, height: r.height });
    };

    const el = document.querySelector(selector(step.target)) as HTMLElement | null;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < PAD || r.bottom > window.innerHeight - PAD) {
        el.scrollIntoView({ block: "center", inline: "nearest" });
      }
    }
    raf = requestAnimationFrame(measure);

    const onMove = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, { capture: true });
    };
  }, [index, steps]);

  // วัดขนาดกล่องจริงเมื่อข้อความ/ตำแหน่งเปลี่ยน (ResizeObserver → setState ได้โดยไม่ผิดกฎ effect)
  useEffect(() => {
    const el = boxRef.current;
    if (index < 0 || !el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r) return;
      setSize((prev) =>
        Math.abs(prev.w - r.width) > 1 || Math.abs(prev.h - r.height) > 1
          ? { w: r.width, h: r.height }
          : prev,
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, hole]);

  // แป้นพิมพ์: Esc ปิด, ← → เดินหน้า/ถอยหลัง
  useEffect(() => {
    if (index < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, dismiss, next, back]);

  if (!mounted || index < 0 || !hole || !viewport) return null;

  const step = steps[index];
  const geom = computeBox(hole, size, viewport);

  return createPortal(
    <>
      <div className="tour-blocker" onClick={dismiss} />
      <div
        className="tour-hole"
        style={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height }}
      />
      <div
        ref={boxRef}
        className={`tour-box side-${geom.side}`}
        style={{ top: geom.top, left: geom.left }}
        role="dialog"
        aria-modal="true"
        aria-label="ทัวร์นำทาง Lan Project"
      >
        {/* ยังไม่มีภาพมาสคอตจริง → ใช้ตราวงกลม "ลาน." ของแบรนด์เป็นคนนำทัวร์ */}
        <div className="tour-mascot tour-seal" style={{ width: MASCOT, height: MASCOT }}>
          <BrandSeal size={MASCOT} id="tour" />
        </div>
        <div className="tour-bubble">
          <div className="tour-kicker">
            <span className="tour-dot" aria-hidden="true" />
            ทัวร์ลาน
            <span className="tour-step">{thaiNum(index + 1)} / {thaiNum(steps.length)}</span>
          </div>
          <div className="tour-progress" aria-hidden="true">
            <span style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
          </div>
          <h3 aria-live="polite">{step.title}</h3>
          <p>{step.body}</p>
          <div className="tour-controls">
            <button className="btn ghost" type="button" onClick={back} disabled={resolve(index - 1, -1) < 0}>
              ก่อนหน้า
            </button>
            <button className="btn ghost" type="button" onClick={finish}>
              ข้าม
            </button>
            <button className="btn primary" type="button" onClick={next}>
              {resolve(index + 1) < 0 ? "จบ" : "ถัดไป"}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
