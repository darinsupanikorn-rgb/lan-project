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
// CA ของ Supabase (Dashboard → Settings → Database → Download certificate) — ตั้งเมื่อไรก็ตรวจ cert จริง
const dbCa = process.env.SUPABASE_DB_CA?.replace(/\\n/g, "\n").trim();

function createPool() {
  const p = new Pool({
    connectionString,
    ssl: connectionString && !/localhost|127\.0\.0\.1/.test(connectionString)
      ? dbCa
        ? { ca: dbCa, rejectUnauthorized: true } // ตรวจ certificate จริง (กัน MITM)
        : { rejectUnauthorized: false }          // ยังไม่ตั้ง SUPABASE_DB_CA — พฤติกรรมเดิม
      : undefined,
    // Serverless (Vercel): ใช้ transaction-mode pooler (:6543) ซึ่ง multiplex หลาย client
    // ไปยัง server connection ชุดเล็กได้ — pool ต่อ instance ระดับนี้ปลอดภัย
    // (ต่างจาก session-mode :5432 ที่โควตา client รวมมีแค่ pool_size เดียว)
    max: 5,
    idleTimeoutMillis: 10_000,
    // เดิมไม่มี timeout: pooler ไม่ว่าง/query ค้าง = request ค้างจนถึง timeout ของ platform
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
  });
  // error ของ idle client ไม่มีใคร await — ถ้าไม่ดักไว้จะกลายเป็น unhandled 'error' แล้ว process ตาย
  p.on("error", (err) => {
    console.error("pg pool idle client error:", err.message);
  });
  return p;
}

// cache pool ไว้บน globalThis ทุก env (prod ด้วย) — reload ของ module จะไม่สร้าง pool ซ้อน
const pool = globalThis.__silaPool ?? createPool();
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
