import { db } from "./db";
import { adminEmails, adminUsernames } from "./admin";

/**
 * รายชื่อผู้ใช้ทั้งหมดสำหรับหน้า /admin/users (เฉพาะแอดมิน)
 * ค้นหาได้จาก ชื่อ / username / อีเมล · กรองได้: ทั้งหมด / แอดมิน / ถูกระงับ
 */

export type AdminUserRow = {
  id: string;
  username: string;
  name: string;
  initial: string;
  avatar: [string, string];
  avatarUrl: string;
  email: string;
  banned: boolean;
  isAdmin: boolean;
  google: boolean;
  projects: number;
  followers: number;
  createdAt: string;
};

export type AdminUsersResult = {
  rows: AdminUserRow[];
  total: number;
  page: number;
  pages: number;
};

const PAGE_SIZE = 30;

export async function listUsersForAdmin(
  opts: { q?: string; page?: number; filter?: string } = {},
): Promise<AdminUsersResult> {
  const q = (opts.q ?? "").trim().toLowerCase().slice(0, 80);
  const filter = opts.filter === "admin" || opts.filter === "banned" ? opts.filter : "all";
  const page = Math.max(1, Math.floor(Number(opts.page) || 1));

  const where: string[] = [];
  const args: unknown[] = [];

  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    where.push(
      "(lower(u.username) LIKE ? ESCAPE '\\' OR lower(u.name) LIKE ? ESCAPE '\\' OR lower(coalesce(u.email, '')) LIKE ? ESCAPE '\\')",
    );
    args.push(like, like, like);
  }

  if (filter === "banned") {
    where.push("coalesce(u.banned, 0) <> 0");
  }

  if (filter === "admin") {
    const names = adminUsernames();
    const emails = adminEmails();
    const parts: string[] = ["coalesce(u.role, '') = 'admin'"];
    if (names.length) {
      parts.push(`lower(u.username) IN (${names.map(() => "?").join(",")})`);
      args.push(...names);
    }
    if (emails.length) {
      parts.push(`lower(coalesce(u.email, '')) IN (${emails.map(() => "?").join(",")})`);
      args.push(...emails);
    }
    where.push(`(${parts.join(" OR ")})`);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [countRow, rows] = await Promise.all([
    db.prepare(`SELECT count(*) AS n FROM users u ${whereSql}`).get<{ n: number }>(...args),
    db
      .prepare(
        `SELECT u.id, u.username, u.name, u.initial,
                coalesce(u.avatar_a, '#1a6ef5') AS avatar_a,
                coalesce(u.avatar_b, '#0f9d58') AS avatar_b,
                coalesce(u.avatar_url, '') AS avatar_url,
                coalesce(u.email, '') AS email,
                coalesce(u.banned, 0) AS banned,
                coalesce(u.role, '') AS role,
                coalesce(u.social_google, 0) AS social_google,
                u.created_at,
                (SELECT count(*) FROM projects p WHERE p.author_id = u.id) AS projects,
                (SELECT count(*) FROM follows f WHERE f.following_id = u.id) AS followers
         FROM users u ${whereSql}
         ORDER BY u.created_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all<{
        id: string; username: string; name: string; initial: string;
        avatar_a: string; avatar_b: string; avatar_url: string;
        email: string; banned: number | boolean; role: string; social_google: number;
        created_at: string; projects: number; followers: number;
      }>(...args, PAGE_SIZE, (page - 1) * PAGE_SIZE),
  ]);

  const adminNames = new Set(adminUsernames());
  const adminEmailSet = new Set(adminEmails());
  const total = Number(countRow?.n ?? 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return {
    total,
    page,
    pages,
    rows: rows.map((r) => ({
      id: r.id,
      username: r.username,
      name: r.name,
      initial: r.initial,
      avatar: [r.avatar_a, r.avatar_b],
      avatarUrl: r.avatar_url,
      email: r.email,
      banned: Boolean(r.banned),
      isAdmin:
        r.role === "admin" ||
        adminNames.has(r.username.toLowerCase()) ||
        (r.email !== "" && adminEmailSet.has(r.email.toLowerCase())),
      google: Number(r.social_google) === 1,
      projects: Number(r.projects),
      followers: Number(r.followers),
      createdAt: r.created_at,
    })),
  };
}
