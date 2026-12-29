/*
 * ระบบสองภาษา (ไทย → อังกฤษ)
 *
 * โค้ดทั้งเว็บเขียนข้อความเป็นภาษาไทยตามเดิม ไม่ต้องเรียก t() เอง: tsconfig ตั้ง jsxImportSource มาที่ src/i18n
 * ทำให้ทุก element ผ่าน translateProps() ก่อนวาด ถ้าผู้ใช้เลือกอังกฤษ ข้อความที่มีใน en.json จะถูกแทนที่
 * ข้อความที่ไม่มีในพจนานุกรม (รวมทั้งเนื้อหาที่ผู้ใช้เขียน) แสดงตามต้นฉบับ
 *
 * ภาษามาจากคุกกี้ lan_lang · ฝั่งเบราว์เซอร์ใช้ window.__lanEn ที่ layout ฝังมาเฉพาะตอนเลือกอังกฤษ (คนใช้ไทยไม่ต้องโหลด)
 */

export type Dict = Record<string, string>;

declare global {
  interface Window {
    __lanEn?: Dict;
  }
}

export const LANG_COOKIE = "lan_lang";

const THAI = /[\u0E00-\u0E7F]/;
const PROPS = ["placeholder", "title", "aria-label", "alt", "label"] as const;
const MONTHS: Dict = {
  "ม.ค.": "Jan", "ก.พ.": "Feb", "มี.ค.": "Mar", "เม.ย.": "Apr", "พ.ค.": "May", "มิ.ย.": "Jun",
  "ก.ค.": "Jul", "ส.ค.": "Aug", "ก.ย.": "Sep", "ต.ค.": "Oct", "พ.ย.": "Nov", "ธ.ค.": "Dec",
};
const DATE = /^(\d{1,2}) (\S+\.\S+\.)(?: (25)?(\d\d))?( \d{1,2}:\d{2})?$/;
const THAI_DIGITS = /[\u0E50-\u0E59]/g;

/** สร้างตัวแปลจากพจนานุกรม · คีย์ที่มีตัวแปรคั่น: {#0} = ตัวเลข เช่น "{#0} วันที่แล้ว", {0} = ข้อความใดก็ได้ */
export function createTranslator(dict: Dict): (text: string) => string {
  const patterns: [RegExp, string][] = [];
  for (const [th, en] of Object.entries(dict)) {
    if (!/\{#?\d\}/.test(th)) continue;
    const source = th.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{#\d\}/g, "([\\d.,:]+)").replace(/\{\d\}/g, "(.+?)");
    patterns.push([new RegExp(`^${source}$`), en]);
  }
  const seen = new Map<string, string>();

  const lookup = (raw: string): string => {
    if (Object.hasOwn(dict, raw)) return dict[raw];
    // เลขไทยล้วน หรือเลขไทยในข้อความที่รู้จัก เช่น "๑๓ โปรเจค" · เนื้อหาผู้ใช้คงเดิมเพราะไม่ตรงกับคีย์ใด
    const key = raw.replace(THAI_DIGITS, (c) => String(c.charCodeAt(0) - 0x0e50));
    if (!THAI.test(key)) return key;
    if (Object.hasOwn(dict, key)) return dict[key];
    if (key.startsWith("· ")) {
      const rest = key.slice(2);
      const out = lookup(rest);
      return out === rest ? raw : `· ${out}`;
    }
    const d = DATE.exec(key);
    if (d && MONTHS[d[2]]) return `${d[1]} ${MONTHS[d[2]]}${d[4] ? ` ${2500 + Number(d[4]) - 543}` : ""}${d[5] ?? ""}`;
    // ข้อความยาวเกินนี้เป็นเนื้อหาผู้ใช้ ไม่ใช่ข้อความหน้าเว็บ
    if (key.length > 160) return raw;
    for (const [re, en] of patterns) {
      const m = re.exec(key);
      if (m) return en.replace(/\{(\d)\}/g, (_, i) => m[Number(i) + 1] ?? "");
    }
    return raw;
  };

  return (text) => {
    const hit = seen.get(text);
    if (hit !== undefined) return hit;
    const key = text.replace(/\s+/g, " ").trim();
    const out = lookup(key);
    const result = out === key ? text : `${/^\s/.test(text) ? " " : ""}${out}${/\s$/.test(text) ? " " : ""}`;
    if (seen.size > 5000) seen.clear();
    seen.set(text, result);
    return result;
  };
}

/** แปลข้อความใน props ของ element เดียว (ลูกที่เป็นข้อความ + placeholder/title/aria-label/alt/label) */
export function translateProps(
  type: unknown,
  props: Record<string, unknown>,
  t: (text: string) => string,
): Record<string, unknown> {
  let out: Record<string, unknown> | null = null;
  const set = (name: string, value: unknown) => {
    out ??= { ...props };
    out[name] = value;
  };
  const one = (v: unknown) => (typeof v === "string" && THAI.test(v) ? t(v) : v);

  const { children } = props;
  if (typeof children === "string") {
    const next = one(children);
    if (next !== children) {
      set("children", next);
      // <option> ที่ไม่มี value จะส่งข้อความที่เห็นเข้าฟอร์ม → ตรึงค่าเดิมไว้
      if (type === "option" && props.value === undefined) set("value", children);
    }
  } else if (Array.isArray(children) && children.some((c) => typeof c === "string" && THAI.test(c))) {
    set("children", children.map(one));
  }
  for (const name of PROPS) {
    const v = props[name];
    const next = one(v);
    if (next !== v) set(name, next);
  }
  return out ?? props;
}
