/**
 * ผู้ใช้สมมติ/ทดสอบที่ยังไม่ถูกลบออกจาก DB จริง
 *
 * ต้นทาง: 5 บัญชีที่สร้างตอนต้นโปรเจค (naphat, kant, mintdev, pom, arm)
 * การลบถาวรทำได้ด้วย `supabase/cleanup-test-users.sql` (รันใน Supabase SQL Editor)
 * ระหว่างนี้ซ่อนจากรายการ/ค้นหาสาธารณะ เพื่อไม่ให้ปนกับผู้ใช้จริง
 *
 * ตั้งเพิ่ม/แก้ได้ผ่าน env `HIDDEN_USERNAMES` (คั่นด้วยจุลภาค)
 */
export function hiddenUsernames(): string[] {
  const raw = (process.env.HIDDEN_USERNAMES ?? "naphat,kant,mintdev,pom,arm").trim();
  if (!raw) return [];
  return [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[a-z0-9_]{3,24}$/.test(s)),
    ),
  ].slice(0, 50);
}
