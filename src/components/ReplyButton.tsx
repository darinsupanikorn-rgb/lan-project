"use client";

/** ปุ่ม "ตอบกลับ" — ให้ฟอร์มคอมเมนต์หลักเข้าสู่โหมดตอบกลับความคิดเห็นนี้ */
export default function ReplyButton({ id, name }: { id: string; name: string }) {
  function onClick() {
    window.dispatchEvent(new CustomEvent("sila:reply", { detail: { id, name } }));
    document
      .querySelector(".cmt-input")
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  return (
    <button type="button" onClick={onClick} aria-label={`ตอบกลับความคิดเห็นของ ${name}`}>
      ตอบกลับ
    </button>
  );
}
