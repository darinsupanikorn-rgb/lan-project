import "./server-only";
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

/*
 * แปลง ? → $1, $2 … ให้ SQL เดิมใช้ได้กับ Postgres อย่างปลอดภัย:
 * ข้าม single-quoted literal ('...'), double-quoted identifier ("..."),
 * dollar-quoted string ($$...$$ / $tag$...$tag$), และ SQL comment (--..., /*...*\/)
 */
export function toPg(sql: string): { text: string; count: number } {
  let out = "";
  let count = 0;
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];

    // Single-quoted literal: '...' (พร้อม '' escape)
    if (ch === "'") {
      let end = i + 1;
      while (end < len) {
        if (sql[end] === "'") {
          if (sql[end + 1] === "'") {
            end += 2;
            continue;
          }
          end++;
          break;
        }
        end++;
      }
      out += sql.slice(i, end);
      i = end;
      continue;
    }

    // Double-quoted identifier: "..." (พร้อม "" escape)
    if (ch === '"') {
      let end = i + 1;
      while (end < len) {
        if (sql[end] === '"') {
          if (sql[end + 1] === '"') {
            end += 2;
            continue;
          }
          end++;
          break;
        }
        end++;
      }
      out += sql.slice(i, end);
      i = end;
      continue;
    }

    // Line comment: -- ...\n
    if (ch === "-" && sql[i + 1] === "-") {
      const nl = sql.indexOf("\n", i + 2);
      if (nl === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, nl + 1);
      i = nl + 1;
      continue;
    }

    // Block comment: /* ... */
    if (ch === "/" && sql[i + 1] === "*") {
      const close = sql.indexOf("*/", i + 2);
      if (close === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, close + 2);
      i = close + 2;
      continue;
    }

    // Dollar-quoted string: $$...$$ หรือ $tag$...$tag$
    if (ch === "$") {
      const m = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (m) {
        const tag = m[0];
        const close = sql.indexOf(tag, i + tag.length);
        if (close === -1) {
          out += sql.slice(i);
          break;
        }
        out += sql.slice(i, close + tag.length);
        i = close + tag.length;
        continue;
      }
    }

    if (ch === "?") {
      out += `$${++count}`;
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return { text: out, count };
}

function assertParamCount(expected: number, actual: number) {
  if (expected !== actual) {
    throw new Error(`SQL parameter count mismatch: expected ${expected}, received ${actual}`);
  }
}

function database(client: Pool | PoolClient) {
  function prepare(sql: string) {
    const { text, count } = toPg(sql);
    return {
      get: async <T = Row>(...args: unknown[]): Promise<T | undefined> => {
        assertParamCount(count, args.length);
        const r = await client.query(text, args);
        return r.rows[0] as T | undefined;
      },
      all: async <T = Row>(...args: unknown[]): Promise<T[]> => {
        assertParamCount(count, args.length);
        const r = await client.query(text, args);
        return r.rows as T[];
      },
      run: async (...args: unknown[]) => {
        assertParamCount(count, args.length);
        const r = await client.query(text, args);
        return { changes: r.rowCount ?? 0 };
      },
    };
  }
  async function exec(sql: string) {
    const { text, count } = toPg(sql);
    assertParamCount(count, 0);
    await client.query(text);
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
