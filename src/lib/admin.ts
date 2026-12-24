/**
 * ผู้ดูแลระบบ (moderation):
 * - ยึดสิทธิ์จากฐานข้อมูลเป็นหลัก (`users.is_admin = true` หรือ `users.role = 'admin'`)
 * - หากตั้ง `ADMIN_EMAILS` ใน env จะอนุญาตเฉพาะบัญชีที่ยืนยันอีเมลแล้วเท่านั้น (`email_verified = true`)
 * - ห้ามให้สิทธิ์แอดมินจากอีเมลที่ยังไม่ยืนยัน หรือจากชื่อผู้ใช้ที่ใครก็สมัครซ้ำได้เด็ดขาด
 */

const SAFE_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function adminEmails(): string[] {
  const raw = (process.env.ADMIN_EMAILS ?? "").trim();
  if (!raw) return [];
  return [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => SAFE_EMAIL_RE.test(s)),
    ),
  ];
}

export type AdminCheckInput = {
  username?: string;
  role?: string | null;
  isAdmin?: boolean | null;
  is_admin?: boolean | number | null;
  email?: string | null;
  emailVerified?: boolean | null;
  email_verified?: boolean | number | null;
};

function isTruthyFlag(value: boolean | number | null | undefined): boolean {
  return value === true || value === 1;
}

export function isAdminUser(user: AdminCheckInput | null | undefined): boolean {
  if (!user) return false;
  if (isTruthyFlag(user.isAdmin) || isTruthyFlag(user.is_admin)) return true;
  if ((user.role ?? "") === "admin") return true;

  const verified = isTruthyFlag(user.emailVerified) || isTruthyFlag(user.email_verified);
  if (!verified) return false;

  const email = (user.email ?? "").trim().toLowerCase();
  return email !== "" && adminEmails().includes(email);
}

/**
 * เช็คสิทธิ์แอดมินของผู้ใช้ใน session ปัจจุบัน:
 * - `getCurrentUser()` โหลดด้วย `ownSettings = true` จึงมี `isAdmin`, `email`, `emailVerified` ครบโดยไม่ต้องยิง DB ซ้ำ
 * - หากส่งออบเจ็กต์ย่อที่ยังไม่มีฟิลด์ดังกล่าว จะดึงค่าจาก DB เพื่อยืนยัน `is_admin` และ `email_verified`
 */
export async function isAdminSessionUser(
  user: (AdminCheckInput & { id: string }) | null | undefined,
): Promise<boolean> {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  if (
    typeof user.isAdmin === "boolean" &&
    typeof user.email === "string" &&
    typeof user.emailVerified === "boolean"
  ) {
    return false;
  }
  const { db } = await import("./db");
  const row = await db
    .prepare(
      `SELECT role,
              coalesce(is_admin, false) AS is_admin,
              email,
              coalesce(email_verified, false) AS email_verified
       FROM users
       WHERE id = ?`,
    )
    .get<{
      role: string | null;
      is_admin: boolean | number | null;
      email: string | null;
      email_verified: boolean | number | null;
    }>(user.id);
  return isAdminUser(row);
}

/** เงื่อนไข SQL สำหรับตรวจแอดมิน (ผ่าน SAFE_EMAIL_RE แล้ว ไม่มีอักขระพิเศษหรือ quote) */
export function adminSqlCondition(alias = "u"): string {
  const emails = adminEmails();
  const base = `coalesce(${alias}.is_admin, false) = true OR coalesce(${alias}.role, '') = 'admin'`;
  if (emails.length === 0) return `(${base})`;
  const list = emails.map((e) => `'${e}'`).join(",");
  return `(${base} OR (coalesce(${alias}.email_verified, false) = true AND lower(coalesce(${alias}.email, '')) IN (${list})))`;
}
