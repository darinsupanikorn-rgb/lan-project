/**
 * สัปดาห์ ISO (จันทร์–อาทิตย์) สำหรับข่าวและมินิเกมรายสัปดาห์
 */

export function weekId(d = new Date()): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function mondayOf(d = new Date()): Date {
  const day = d.getDay() || 7;
  const monday = new Date(d);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(d.getDate() - day + 1);
  return monday;
}

export function weekLabel(d = new Date()): string {
  const mon = mondayOf(d);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const f = (x: Date) =>
    x.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
  return `${f(mon)} – ${f(sun)}`;
}

/** วันที่ของวันในสัปดาห์นี้ (1 = จันทร์) เวลา 09:00 */
export function dayThisWeek(day: number, d = new Date()): string {
  const mon = mondayOf(d);
  const target = new Date(mon);
  target.setDate(mon.getDate() + (day - 1));
  target.setHours(9, 0, 0, 0);
  return target.toISOString();
}
