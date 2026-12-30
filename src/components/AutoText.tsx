import TranslateLink from "@/components/TranslateLink";

/** ข้อความของผู้ใช้ที่แปลให้แล้ว พร้อมดูต้นฉบับ · ยังไม่มีคำแปล = ต้นฉบับกับลิงก์แปล */
export default function AutoText({ text, translated, className }: { text: string; translated: string | null; className?: string }) {
  if (!translated) {
    return (
      <>
        <p className={className}>{text}</p>
        <TranslateLink text={text} />
      </>
    );
  }
  return (
    <>
      <p className={className}>{translated}</p>
      <details className="tr-orig">
        <summary>แปลอัตโนมัติ · ดูต้นฉบับ</summary>
        <p className={className}>{text}</p>
      </details>
    </>
  );
}
