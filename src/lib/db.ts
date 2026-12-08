import { Pool, types } from "pg";

// COUNT(*) เป็น bigint → ให้ pg คืนเป็น number (โค้ดเดิมใช้ตัวเลข)
types.setTypeParser(20, (v: string) => parseInt(v, 10));

/*
 * ชั้นข้อมูล: Supabase Postgres (แทน SQLite เดิม)
 * ตั้งค่าใน .env → SUPABASE_DB_URL
 * API ของ wrapper ยังเป็น prepare().get/all/run เหมือนเดิม แต่เป็น async ทั้งหมด
 */

declare global {
  var __silaPool: Pool | undefined;
}

const connectionString = process.env.SUPABASE_DB_URL ?? process.env.DATABASE_URL ?? "";

const pool =
  globalThis.__silaPool ??
  new Pool({
    connectionString,
    ssl:
      connectionString && !/localhost|127\.0\.0\.1/.test(connectionString)
        ? { rejectUnauthorized: false }
        : undefined,
    max: 10,
  });

if (process.env.NODE_ENV !== "production") globalThis.__silaPool = pool;

type Row = Record<string, unknown>;

/* แปลง ? → $1, $2 … ให้ SQL เดิมใช้ได้กับ Postgres */
function toPg(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export const db = {
  prepare(sql: string) {
    const text = toPg(sql);
    return {
      get: async <T = Row>(...args: unknown[]): Promise<T | undefined> => {
        const r = await pool.query(text, args);
        return r.rows[0] as T | undefined;
      },
      all: async <T = Row>(...args: unknown[]): Promise<T[]> => {
        const r = await pool.query(text, args);
        return r.rows as T[];
      },
      run: async (...args: unknown[]) => {
        const r = await pool.query(text, args);
        return { changes: r.rowCount ?? 0 };
      },
    };
  },
  exec: async (sql: string) => {
    await pool.query(toPg(sql));
  },
};

export const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
