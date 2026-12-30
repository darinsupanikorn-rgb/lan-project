"use client";

import { useRouter } from "next/navigation";

/** ปุ่มย้อนกลับ — ใช้ประวัติเบราว์เซอร์ ถ้าไม่มีก็ไปหน้าแรก */
export default function BackButton({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();

  return (
    <button
      className="back-btn"
      type="button"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push(fallback);
      }}
    >
      <span aria-hidden="true">←</span> <span className="back-txt">ย้อนกลับ</span>
    </button>
  );
}
