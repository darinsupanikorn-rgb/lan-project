/*
 * วันที่แบบ YYYY-MM-DD ตามเวลาไทย
 * เซิร์ฟเวอร์จริงใช้เวลา UTC — ถ้าใช้ new Date() ตรง ๆ ช่วงเที่ยงคืนถึง 7 โมงเช้าจะได้ "เมื่อวาน"
 */

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

/** เวลาไทยในรูป Date ที่ต้องอ่านด้วยเมธอด getUTC* เท่านั้น */
export function bangkokNow(at = Date.now()): Date {
  return new Date(at + BANGKOK_OFFSET_MS);
}

export function bangkokToday(): string {
  return bangkokNow().toISOString().slice(0, 10);
}

/** รูปแบบถูกและมีจริงในปฏิทิน (31 ก.พ. = ไม่ผ่าน) */
export function isRealDay(value: string): boolean {
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function formatDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("th-TH", { ...options, timeZone: "UTC" });
}
