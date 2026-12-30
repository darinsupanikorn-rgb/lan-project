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

/**
 * แอดมินที่รับข้อความจากปุ่ม "ติดต่อแอดมิน":
 * บัญชีที่อีเมลตรงกับ env CONTACT_ADMIN_EMAIL → คนแรกใน ADMIN_USERNAMES → ADMIN_EMAILS → role='admin'
 * คืนเฉพาะ id/username (ห้ามส่งอีเมลแอดมินออกไปหน้าเว็บ)
 */
export async function getContactAdmin(): Promise<{ id: string; username: string } | null> {
  const { db } = await import("./db");
  const names = (process.env.ADMIN_USERNAMES ?? "").trim() ? adminUsernames() : [];
  const find = (where: string, value: string) =>
    db
      .prepare(`SELECT id, username FROM users WHERE ${where} AND COALESCE(banned, 0) = 0 ORDER BY created_at LIMIT 1`)
      .get<{ id: string; username: string }>(value);

  const contact = (process.env.CONTACT_ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (contact) {
    const row = await find("lower(email) = ?", contact);
    if (row) return row;
  }
  for (const n of names) {
    const row = await find("lower(username) = ?", n);
    if (row) return row;
  }
  for (const e of adminEmails()) {
    const row = await find("lower(email) = ?", e);
    if (row) return row;
  }
  return (await find("role = ?", "admin")) ?? (names.length ? null : ((await find("lower(username) = ?", "solodev")) ?? null));
}

/** แอดมินกับผู้ใช้คุยกันได้โดยไม่ต้องติดตาม: แอดมินทักใครก็ได้ · ผู้ใช้ตอบแอดมินที่ทักมาก่อนได้ */
export async function adminChatAllowed(meId: string, otherId: string): Promise<boolean> {
  const { db } = await import("./db");
  const rows = await db
    .prepare("SELECT id, username, role, email FROM users WHERE id = ANY(?)")
    .all<{ id: string; username: string; role: string | null; email: string | null }>([meId, otherId]);
  if (isAdminUser(rows.find((r) => r.id === meId))) return true;
  if (!isAdminUser(rows.find((r) => r.id === otherId))) return false;
  return Boolean(
    await db.prepare("SELECT 1 AS x FROM messages WHERE from_id = ? AND to_id = ? LIMIT 1").get(otherId, meId),
  );
}

/** รายการชื่อแอดมินแบบ SQL literal (ผ่านการกรอง regex แล้ว ปลอดภัยต่อการฝังในสตริง SQL) */
export function adminSqlList(): string {
  return adminUsernames().map((n) => `'${n}'`).join(",");
}
