import { Pool, types, type PoolClient } from "pg";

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
    // Serverless (Vercel): ใช้ transaction-mode pooler (:6543) ซึ่ง multiplex หลาย client
    // ไปยัง server connection ชุดเล็กได้ — pool ต่อ instance ระดับนี้ปลอดภัย
    // (ต่างจาก session-mode :5432 ที่โควตา client รวมมีแค่ pool_size เดียว)
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    keepAlive: true,
  });

globalThis.__silaPool = pool;

type Row = Record<string, unknown>;

/* แปลง ? → $1, $2 … ให้ SQL เดิมใช้ได้กับ Postgres */
function toPg(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function database(client: Pool | PoolClient) {
  function prepare(sql: string) {
    const text = toPg(sql);
    return {
      get: async <T = Row>(...args: unknown[]): Promise<T | undefined> => {
        const r = await client.query(text, args);
        return r.rows[0] as T | undefined;
      },
      all: async <T = Row>(...args: unknown[]): Promise<T[]> => {
        const r = await client.query(text, args);
        return r.rows as T[];
      },
      run: async (...args: unknown[]) => {
        const r = await client.query(text, args);
        return { changes: r.rowCount ?? 0 };
      },
    };
  }
  async function exec(sql: string) {
    await client.query(toPg(sql));
  }
  return { prepare, exec };
}

export const db = database(pool);

export async function transaction<T>(work: (tx: typeof db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(database(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
