/**
 * กติกาเดียวสำหรับ path ปลายทางภายในเว็บ (กัน open redirect)
 * - ต้องเริ่มด้วย "/" เดี่ยว (ไม่ใช่ "//" ซึ่งเบราว์เซอร์ตีความเป็น protocol-relative)
 * - ห้ามมี backslash (Chrome ตีความ "/\evil.com" เป็น "//evil.com" → ออกนอกเว็บ)
 * - ห้ามมี whitespace/control chars (เช่น "\t", "\r", "\n" ที่อาจถูกตัดทิ้งหรือใช้ split URL)
 */
export function isSafeLocalPath(value: string): boolean {
  return /^\/(?!\/)/.test(value) && !/[\\\s\u0000-\u001f\u007f]/.test(value);
}

/** คืน path เดิมถ้าปลอดภัย ไม่งั้นคืน "" */
export function safeLocalPath(value: string | null | undefined): string {
  const t = value ?? "";
  return isSafeLocalPath(t) ? t : "";
}

/** ชื่อเดิมที่ใช้กับ OAuth (คงไว้เพื่อความเข้ากันได้) */
export function sanitizeNext(target: string | null | undefined): string {
  return safeLocalPath(target);
}
