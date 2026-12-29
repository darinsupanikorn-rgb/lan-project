import tls from "node:tls";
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

/**
 * ใบรับรอง Root CA อย่างเป็นทางการของ Supabase PostgreSQL / Supavisor Pooler (Supabase Root 2021 CA)
 * ฝังไว้คู่กับ tls.rootCertificates ของ Node เพื่อให้ตรวจใบรับรอง (rejectUnauthorized: true) ได้ทันที
 * บน Production โดยไม่ต้องพึ่งการวาง SUPABASE_DB_CA ด้วยมือ และยังรองรับ SUPABASE_DB_CA เพิ่มเติมเมื่อต้องการหมุน CA
 */
const SUPABASE_ROOT_2021_CA = [
  "-----BEGIN CERTIFICATE-----",
  "MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL",
  "BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l",
  "dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh",
  "c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow",
  "azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD",
  "YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug",
  "Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW",
  "QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q",
  "DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2",
  "GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi",
  "cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4",
  "O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt",
  "NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX",
  "uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt",
  "aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU",
  "tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b",
  "VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6",
  "jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx",
  "Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2",
  "CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P",
  "o/bKiIz+Fq8=",
  "-----END CERTIFICATE-----",
].join("\n");

const connectionString = process.env.SUPABASE_DB_URL ?? process.env.DATABASE_URL ?? "";
const dbCa = process.env.SUPABASE_DB_CA?.replace(/\\n/g, "\n").trim();

function buildSslConfig(): tls.ConnectionOptions {
  // บังคับตรวจใบรับรองจริงเสมอเพื่อป้องกัน MITM — ยอมให้ปิดการตรวจได้เฉพาะ non-production เท่านั้น
  if (process.env.NODE_ENV !== "production" && process.env.SUPABASE_DB_SSL_NO_VERIFY === "1") {
    return { rejectUnauthorized: false };
  }
  return {
    rejectUnauthorized: true,
    ca: [...tls.rootCertificates, SUPABASE_ROOT_2021_CA, ...(dbCa ? [dbCa] : [])],
  };
}

function createPool() {
  // แยก field ของ connection แทนการส่ง connectionString ดิบให้ pg ทั้งก้อน:
  // เพราะ pg-connection-string จะเขียนทับ config.ssl เป็น {} เมื่อ URL มี ?sslmode=... ทำให้ CA ของ Supabase หาย
  let poolFields: Record<string, unknown> = { connectionString };
  let ssl: tls.ConnectionOptions | undefined;
  try {
    const u = new URL(connectionString);
    const h = u.hostname.toLowerCase();
    const isLocal = h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
    poolFields = {
      host: u.hostname,
      port: Number(u.port || 5432),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: decodeURIComponent(u.pathname.replace(/^\//, "")),
    };
    ssl = isLocal ? undefined : buildSslConfig();
  } catch {
    // URL ว่าง/รูปแบบพิเศษ: ใช้พฤติกรรมเดิม (ไม่ตั้ง SSL override ทับ)
  }

  const p = new Pool({
    ...poolFields,
    ssl,
    // Serverless (Vercel): ใช้ transaction-mode pooler (:6543) ซึ่ง multiplex หลาย client
    // ไปยัง server connection ชุดเล็กได้ — pool ต่อ instance ระดับนี้ปลอดภัย
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    // server ต้องยกเลิก query ก่อน client timer เสมอ (query_timeout > statement_timeout) กัน false-failure ตอน COMMIT
    statement_timeout: 15_000,
    query_timeout: 20_000,
    keepAlive: true,
  });
  // error ของ idle client ไม่มีใคร await — ถ้าไม่ดักไว้จะกลายเป็น unhandled 'error' แล้ว process ตายทั้งเว็บ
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

/** Postgres ไม่รับอักขระ NUL ในข้อความ — ตัดทิ้งที่เดียว กัน URL อย่าง /p/%00 ทำหน้าเว็บตอบ 500 */
function clean(arg: unknown): unknown {
  if (typeof arg === "string") return arg.includes("\0") ? arg.replaceAll("\0", "") : arg;
  return Array.isArray(arg) ? arg.map(clean) : arg;
}

function database(client: Pool | PoolClient) {
  function prepare(sql: string) {
    const text = toPg(sql);
    return {
      get: async <T = Row>(...args: unknown[]): Promise<T | undefined> => {
        const r = await client.query(text, args.map(clean));
        return r.rows[0] as T | undefined;
      },
      all: async <T = Row>(...args: unknown[]): Promise<T[]> => {
        const r = await client.query(text, args.map(clean));
        return r.rows as T[];
      },
      run: async (...args: unknown[]) => {
        const r = await client.query(text, args.map(clean));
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
  let broken = false;
  // ขณะเบิก client ออกจาก pool ตัว pool.on("error") จะไม่ดัก socket error ของ client ตัวนี้
  // ต้องดักไว้เองและสั่ง client.release(true) เพื่อทำลาย connection ที่เสีย ไม่ส่งต่อให้คำขอถัดไป
  const onClientError = (err: Error) => {
    broken = true;
    console.error("pg active client error:", err.message);
  };
  client.on("error", onClientError);
  try {
    await client.query("BEGIN");
    const result = await work(database(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // ถ้าเกิด client read timeout แม้ query_timeout จะ > statement_timeout ให้ถือว่าสถานะ connection ไม่แน่ชัด
    // (COMMIT อาจไปถึง DB แล้ว) → ไม่คิว ROLLBACK ต่อท้าย ให้ release(true) ทำลาย socket ทิ้ง
    const msg = (error as Error | null)?.message ?? "";
    if (/Query read timeout/i.test(msg)) broken = true;
    try {
      if (!broken) await client.query("ROLLBACK");
    } catch {
      broken = true;
    }
    throw error;
  } finally {
    client.removeListener("error", onClientError);
    client.release(broken);
  }
}

export const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
