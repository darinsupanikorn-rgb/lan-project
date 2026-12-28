/**
 * CoverArt — ภาพปกสำรอง สำหรับโปรเจคที่ยังไม่มีรูปปก
 * แบบเรียบ: พื้นสีอ่อน + ชื่อโปรเจคตัวใหญ่ตรงกลาง
 * (เดิมเป็น "หน้าจอแอปปลอม" ที่วาดด้วย CSS ซึ่งดูซ้ำกันหมดทุกใบ)
 */

// แปลงข้อความเป็นตัวเลข เพื่อให้โปรเจคเดิมได้สีเดิมทุกครั้ง
function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 9973;
  return h;
}

export default function CoverArt({ seed, title = "" }: { seed: string; title?: string }) {
  const hue = hashSeed(seed) % 360;

  return (
    <div className="cover-plain" style={{ "--art-h": hue } as React.CSSProperties} aria-hidden="true">
      <span>{title}</span>
    </div>
  );
}
