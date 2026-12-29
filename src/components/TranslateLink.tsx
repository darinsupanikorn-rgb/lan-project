import { currentTranslator } from "@/i18n/current";

/** ลิงก์ "แปล" ใต้ข้อความที่คนละภาษากับหน้าเว็บ (เปิด Google แปลภาษา เฉพาะเมื่อกด) */
export default function TranslateLink({ text }: { text: string }) {
  const english = currentTranslator() !== null;
  const thai = (text.match(/[\u0E00-\u0E7F]/g) ?? []).length;
  const words = text.replace(/https?:\/\/\S+/g, "").match(/\p{L}/gu)?.length ?? 0;
  const foreign = english ? thai > 0 : words > 3 && thai === 0;
  if (!foreign) return null;

  const url = new URL("https://translate.google.com/");
  url.search = new URLSearchParams({ sl: "auto", tl: english ? "en" : "th", op: "translate", text: text.slice(0, 1500) }).toString();
  return (
    <a className="tr-link" href={url.toString()} target="_blank" rel="noopener noreferrer">
      แปลข้อความนี้
    </a>
  );
}
