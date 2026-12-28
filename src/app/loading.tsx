"use client";

import { useEffect } from "react";

/*
 * หน้าโหลดชั่วคราว (loading UI)
 * Next.js จะโชว์อันนี้ "ทันที" ที่ผู้ใช้กดลิงก์ ระหว่างรอเซิร์ฟเวอร์ส่งหน้าจริงมา
 * ผู้ใช้จะเห็นว่ามีอะไรเกิดขึ้น แทนที่จะคิดว่าเว็บค้าง
 */
export default function Loading() {
  // เลื่อนกลับขึ้นบนสุดก่อน ไม่งั้นกล่องเทาจะโผล่กลางจอ (ตรงที่ผู้ใช้เลื่อนค้างไว้)
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <main className="page-loading" aria-busy="true" aria-label="กำลังโหลด">
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      <div className="sk-grid">
        {[1, 2, 3, 4].map((i) => (
          <div className="sk sk-card" key={i} />
        ))}
      </div>
    </main>
  );
}
