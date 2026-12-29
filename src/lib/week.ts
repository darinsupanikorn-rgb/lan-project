import { addDays, bangkokNow, formatDay } from "./day";

/**
 * สัปดาห์ ISO (จันทร์–อาทิตย์ ตามเวลาไทย) สำหรับข่าวและมินิเกมรายสัปดาห์
 */

export function weekId(at = new Date()): string {
  const date = new Date(`${bangkokNow(at.getTime()).toISOString().slice(0, 10)}T00:00:00Z`);
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** วันจันทร์ของสัปดาห์นั้น (YYYY-MM-DD) */
export function mondayOf(at = new Date()): string {
  const local = bangkokNow(at.getTime());
  return addDays(local.toISOString().slice(0, 10), 1 - (local.getUTCDay() || 7));
}

export function weekLabel(at = new Date()): string {
  const monday = mondayOf(at);
  const f = (day: string) => formatDay(day, { day: "numeric", month: "short" });
  return `${f(monday)} – ${f(addDays(monday, 6))}`;
}

/** วันที่ของวันในสัปดาห์นี้ (1 = จันทร์) เวลา 09:00 น. เวลาไทย */
export function dayThisWeek(day: number, at = new Date()): string {
  return new Date(`${addDays(mondayOf(at), day - 1)}T09:00:00+07:00`).toISOString();
}
