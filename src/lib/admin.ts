/**
 * ผู้ดูแลระบบ (moderation): คอลัมน์ users.role เป็นบทบาทโปรไฟล์ (viewer/developer/both)
 * ไม่ใช่สิทธิ์แอดมิน — จึงกำหนดแอดมินจาก env ADMIN_USERNAMES / ADMIN_EMAILS (คั่นด้วยจุลภาค)
 * ค่าเริ่มต้นเมื่อไม่ตั้ง env คือ "solodev" และยอมรับ role='admin' ในอนาคตด้วย
 */

export function adminUsernames(): string[] {
  const raw = (process.env.ADMIN_USERNAMES ?? "").trim();
  const names = (raw ? raw.split(",") : ["solodev"])
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9_]{3,24}$/.test(s));
  return names.length ? [...new Set(names)] : ["solodev"];
}

export function adminEmails(): string[] {
  const raw = (process.env.ADMIN_EMAILS ?? "").trim();
  if (!raw) return [];
  return [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)),
    ),
  ];
}

export function isAdminUser(
  user: { username: string; role?: string | null; email?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  if ((user.role ?? "") === "admin") return true;
  if (adminUsernames().includes(user.username.toLowerCase())) return true;
  const email = (user.email ?? "").trim().toLowerCase();
  return email !== "" && adminEmails().includes(email);
}

/**
 * เช็คจาก session จริง: ใช้ email ของผู้ใช้ปัจจุบันด้วย (UserView ไม่มี email เพราะถูกส่งไปหน้า
 * โปรไฟล์สาธารณะของคนอื่นได้ จึงดึงเฉพาะที่นี่)
 */
export async function isAdminSessionUser(
  user: { id: string; username: string; role?: string | null; email?: string | null } | null | undefined,
): Promise<boolean> {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  if (adminEmails().length === 0) return false;
  // getCurrentUser() โหลดด้วย ownSettings=true จึงมี user.email มาแล้ว ไม่ต้องยิง DB ซ้ำ
  if (typeof user.email === "string") return false;
  const { db } = await import("./db");
  const row = await db.prepare("SELECT email FROM users WHERE id = ?").get<{ email: string | null }>(user.id);
  return isAdminUser({ username: user.username, role: user.role, email: row?.email });
}

/** รายการชื่อแอดมินแบบ SQL literal (ผ่านการกรอง regex แล้ว ปลอดภัยต่อการฝังในสตริง SQL) */
export function adminSqlList(): string {
  return adminUsernames().map((n) => `'${n}'`).join(",");
}
