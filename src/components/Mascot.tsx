"use client";

import { useState } from "react";

export type MascotKind = "girl" | "boy";

const SRC: Record<MascotKind, string> = {
  girl: "/mascots/lan-girl.png",
  boy: "/mascots/lan-boy.png",
};

const LABEL: Record<MascotKind, string> = {
  girl: "มาสคอตฝั่งคนดู",
  boy: "มาสคอตฝั่งนักพัฒนา",
};

/**
 * มาสคอตคู่หูของ Lan Project (ภาพวาดโดยเจ้าของ)
 * ถ้ายังไม่มีไฟล์ภาพ จะแสดงหน้าแทนแบบวาดเส้นให้แทน ไม่พังทั้งหน้า
 */
export default function Mascot({ kind, size = 96, className }: {
  kind: MascotKind;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    // ยังไม่มีไฟล์ภาพจริง → วงจุดไข่ปลา + เงาคนกลาง (placeholder) ไม่วาดตัวละครขึ้นเอง
    return (
      <span
        className={`mascot mascot-fallback ${className ?? ""}`}
        data-kind={kind}
        style={{ width: size, height: size }}
        role="img"
        aria-label={LABEL[kind]}
      >
        <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="4 5" />
          <circle cx="24" cy="19.5" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12.5 40c1.6-6.2 5.8-9.2 11.5-9.2s9.9 3 11.5 9.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- ภาพประกอบโปร่งใสขนาดเล็ก ไม่ต้องใช้ optimizer
    <img
      className={`mascot ${className ?? ""}`}
      data-kind={kind}
      src={SRC[kind]}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}
