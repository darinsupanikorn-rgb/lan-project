import { createTranslator, LANG_COOKIE, type Dict } from "./core";

type T = (text: string) => string;
type RequestStore = { type: string; cookies?: { get?: (name: string) => { value: string } | undefined } };

let english: T | null = null;

/**
 * ตัวแปลของคำขอ/หน้าปัจจุบัน — null = ภาษาไทย (ไม่ต้องแปล)
 *
 * ฝั่งเซิร์ฟเวอร์อ่านคุกกี้แบบ sync จาก request store ของ Next เพราะ jsx() เรียก await cookies() ไม่ได้
 * เป็นโมดูลภายในของ Next: อัปเกรด Next แล้วต้องรัน docs/qa/check-i18n.mjs (ถ้าอ่านไม่ได้จะกลับเป็นไทย ไม่พัง)
 */
export function currentTranslator(): T | null {
  if (typeof window !== "undefined") {
    if (!window.__lanEn) return null;
    return (english ??= createTranslator(window.__lanEn));
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external") as {
    workUnitAsyncStorage?: { getStore(): RequestStore | undefined };
  };
  const store = workUnitAsyncStorage?.getStore();
  if (store?.type !== "request" || store.cookies?.get?.(LANG_COOKIE)?.value !== "en") return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (english ??= createTranslator(require("./en.json") as Dict));
}
