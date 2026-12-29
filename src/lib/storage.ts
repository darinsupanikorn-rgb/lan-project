/**
 * Supabase Storage (bucket ไพรเวท `media`) — อัปโหลด/ดึงไฟล์ผ่าน REST ด้วย service-role key
 * ใช้เมื่อมี SUPABASE_SERVICE_ROLE_KEY เท่านั้น (เช่นบน Vercel) นอกนั้นตกกลับไปไฟล์ในดิสก์ (dev)
 * ห้ามบันทึก/พิมพ์ค่า key ลง log
 */

const BUCKET = "media";

function storageBaseUrl(): string {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "").trim();
  return url.replace(/\/$/, "");
}

function serviceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
}

export function storageConfigured(): boolean {
  return Boolean(storageBaseUrl() && serviceRoleKey());
}

function headers() {
  const key = serviceRoleKey();
  return { apikey: key, Authorization: `Bearer ${key}` };
}

/** อัปโหลด object ที่ path เดิม (ชื่อไฟล์) — upsert ทับได้ · คืน true เมื่อสำเร็จ */
export async function uploadObject(
  name: string,
  data: Uint8Array | Buffer,
  contentType: string,
): Promise<boolean> {
  if (!storageConfigured()) return false;
  try {
    const res = await fetch(
      `${storageBaseUrl()}/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`,
      {
        method: "POST",
        headers: { ...headers(), "Content-Type": contentType, "x-upsert": "true" },
        body: data as BodyInit,
      },
    );
    if (!res.ok) {
      console.warn(`storage upload failed for ${name}: status ${res.status}`);
      return false;
    }
    return true;
  } catch {
    console.warn(`storage upload failed for ${name}: network error`);
    return false;
  }
}

/** เปิด object บางช่วงแบบ stream (ไม่โหลดทั้งไฟล์เข้าแรม) — ใช้กับวิดีโอ · range = "bytes=0-99" */
export async function openObject(name: string, range?: string): Promise<Response | null> {
  if (!storageConfigured()) return null;
  try {
    const res = await fetch(
      `${storageBaseUrl()}/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`,
      { headers: { ...headers(), ...(range ? { Range: range } : {}) }, cache: "no-store" },
    );
    return res.ok && res.body ? res : null;
  } catch {
    return null;
  }
}

/** ดาวน์โหลด object ตามชื่อไฟล์ — null ถ้าไม่มี/ไม่ได้ตั้งค่า storage */
export async function downloadObject(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!storageConfigured()) return null;
  try {
    const res = await fetch(
      `${storageBaseUrl()}/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`,
      { headers: headers() },
    );
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * สร้าง signed upload URL ให้เบราว์เซอร์อัปไฟล์ตรงขึ้น Storage ได้เอง
 * (ไฟล์ใหญ่ไม่ต้องผ่าน Vercel Function ซึ่งรับ request ได้ไม่เกิน 4.5 MB)
 * คืน URL เต็มสำหรับ PUT — null ถ้าไม่ได้ตั้งค่า storage หรือสร้างไม่สำเร็จ
 */
export async function createSignedUploadUrl(name: string): Promise<string | null> {
  if (!storageConfigured()) return null;
  try {
    const res = await fetch(
      `${storageBaseUrl()}/storage/v1/object/upload/sign/${BUCKET}/${encodeURIComponent(name)}`,
      { method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: "{}" },
    );
    if (!res.ok) {
      console.warn(`storage sign-upload failed for ${name}: status ${res.status}`);
      return null;
    }
    const data = (await res.json()) as { url?: string };
    if (!data.url || !data.url.startsWith("/")) return null;
    return `${storageBaseUrl()}/storage/v1${data.url}`;
  } catch {
    console.warn(`storage sign-upload failed for ${name}: network error`);
    return null;
  }
}

/** ขนาดไฟล์ (ไบต์) ใน Storage — null ถ้าไม่มีไฟล์ */
export async function objectSize(name: string): Promise<number | null> {
  if (!storageConfigured()) return null;
  const objectUrl = `${storageBaseUrl()}/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`;
  try {
    const head = await fetch(objectUrl, { method: "HEAD", headers: headers() });
    if (head.status === 404 || head.status === 400) return null;
    const len = Number(head.headers.get("content-length"));
    if (head.ok && Number.isFinite(len) && len > 0) return len;
  } catch {
    /* ลองดาวน์โหลดจริงด้านล่าง */
  }
  const data = await downloadObject(name);
  return data ? data.length : null;
}

/** ลบไฟล์ใน Storage — best-effort · คืน true เมื่อ Storage ตอบสำเร็จ */
export async function deleteObject(name: string): Promise<boolean> {
  if (!storageConfigured()) return false;
  try {
    const res = await fetch(`${storageBaseUrl()}/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`, {
      method: "DELETE",
      headers: headers(),
    });
    return res.ok;
  } catch {
    return false; /* ไม่เป็นไร */
  }
}

export type StorageObject = { name: string; createdAt: string; size: number | null };

const LIST_LIMIT = 100;
const LIST_MAX_PAGES = 100; // เพดานกันลูป: สูงสุด 10,000 ไฟล์

/**
 * list ไฟล์ทั้งหมดใน bucket แบบครบทุกหน้า (pagination)
 * - error หน้าไหน = throw ทันที (ไม่คืนผลบางส่วน)
 * - เกินเพดานหน้า = throw (ไม่ตัดเงียบ ๆ)
 */
export async function listStorageObjects(): Promise<StorageObject[]> {
  if (!storageConfigured()) throw new Error("storage not configured");
  const out: StorageObject[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < LIST_MAX_PAGES; page++) {
    const res = await fetch(`${storageBaseUrl()}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({
        prefix: "",
        limit: LIST_LIMIT,
        offset: page * LIST_LIMIT,
        sortBy: { column: "name", order: "asc" },
      }),
    });
    if (!res.ok) throw new Error(`storage list failed (status ${res.status})`);
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) throw new Error("storage list failed (unexpected response)");
    for (const raw of rows) {
      const o = raw as { name?: unknown; created_at?: unknown; metadata?: { size?: unknown } | null };
      if (typeof o?.name !== "string" || !o.name || seen.has(o.name)) continue;
      seen.add(o.name);
      out.push({
        name: o.name,
        createdAt: typeof o.created_at === "string" ? o.created_at : "",
        size: typeof o.metadata?.size === "number" ? o.metadata.size : null,
      });
    }
    if (rows.length < LIST_LIMIT) return out;
  }
  throw new Error("storage list exceeded page cap");
}
