"use client";

import NextLink, { useLinkStatus } from "next/link";
import { useState, type ComponentProps } from "react";

/** แถบบาง ๆ บนสุดของจอระหว่างรอหน้าใหม่ — กดแล้วรู้ทันทีว่าติด */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className="nav-pending" aria-hidden="true" /> : null;
}

/**
 * ใช้แทน next/link ทั้งเว็บ: โหลดล่วงหน้าเฉพาะลิงก์ที่นิ้ว/เมาส์แตะแล้ว
 * ค่าเดิมของ Next โหลดล่วงหน้าทุกลิงก์ที่เห็นบนจอ = 24–45 คำขอต่อหน้า แย่งเน็ตมือถือและฐานข้อมูลจนหน่วง
 */
export default function Link({ prefetch, children, onPointerDown, onPointerEnter, ...rest }: ComponentProps<typeof NextLink>) {
  const [wanted, setWanted] = useState(false);
  return (
    <NextLink
      {...rest}
      prefetch={prefetch ?? (wanted ? null : false)}
      onPointerDown={(e) => {
        setWanted(true);
        onPointerDown?.(e);
      }}
      onPointerEnter={(e) => {
        setWanted(true);
        onPointerEnter?.(e);
      }}
    >
      {children}
      <Pending />
    </NextLink>
  );
}
