import { NextResponse } from "next/server";
import { deleteObject, listStorageObjects, storageConfigured } from "@/lib/storage";
import { isUploadReferenced, listReferencedUploadNames } from "@/lib/upload-refs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * เก็บกวาดไฟล์อัปโหลดกำพร้าใน Supabase Storage (bucket media)
 *
 * ลำดับบังคับ (หยุดทันทีถ้าข้อไหนพลาด — ไม่ลบอะไรเลย):
 *   1) list bucket ให้ครบทุกหน้า (pagination) — พังหน้าไหน = abort
 *   2) อ่าน referenced จาก DB 6 คอลัมน์ — พัง/parse ไม่ได้ = abort
 *   3) referenced = 0 → abort (กันสแกนพลาดแล้วลบทั้ง bucket)
 *   4) candidate เกินเพดาน (STORAGE_GC_MAX_DELETE, default 25) → abort (คืน candidateNames มาตรวจ แต่ลบ 0 ไฟล์)
 *
 * candidate = ชื่อขึ้นต้น image- หรือ video- · ไม่อยู่ใน referenced · เก่ากว่า 24 ชม.
 * default = dry-run · ?apply=1 = ลบจริง (เช็ก ref ซ้ำรายไฟล์ก่อนลบ)
 * cron ยังไม่ผูกใน vercel.json — รอ Owner อนุมัติรายการลบก่อน
 */
const GRACE_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_DELETE = 25;

function maxDelete(): number {
  const n = Number(process.env.STORAGE_GC_MAX_DELETE);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_MAX_DELETE;
}

function isCandidateName(name: string): boolean {
  return name.startsWith("image-") || name.startsWith("video-");
}

export async function GET(req: Request) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (secret) {
    if (req.headers.get("authorization") !== `Bearer ${secret}`) {
      console.error("storage-gc abort: unauthorized (missing or wrong bearer)");
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    console.error("storage-gc abort: CRON_SECRET not configured in production");
    return NextResponse.json({ error: "cron secret not configured" }, { status: 401 });
  }

  if (!storageConfigured()) {
    console.error("storage-gc abort: storage not configured");
    return NextResponse.json({ error: "storage not configured" }, { status: 503 });
  }

  const apply = new URL(req.url).searchParams.get("apply") === "1";

  // 1) list bucket ครบทุกหน้าก่อน
  let listed;
  try {
    listed = await listStorageObjects();
  } catch (e) {
    console.error("storage-gc abort: list bucket failed", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "list failed", detail: (e as Error).message }, { status: 500 });
  }

  // 2) แล้วค่อยอ่าน referenced จาก DB (6 คอลัมน์)
  let referenced: Set<string>;
  try {
    referenced = await listReferencedUploadNames();
  } catch (e) {
    console.error("storage-gc abort: reference scan/parse failed", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "reference scan failed", detail: (e as Error).message }, { status: 500 });
  }

  // 3) ไม่พบการอ้างอิงเลย = สแกนพลาดแน่นอน — ไม่ลบ
  if (referenced.size === 0) {
    console.error("storage-gc abort: referenced=0 (refusing to delete)", { listed: listed.length });
    return NextResponse.json(
      { error: "no referenced uploads found — refusing to delete", listed: listed.length },
      { status: 409 },
    );
  }

  // 4) candidate: image-/video- เท่านั้น · ไม่อยู่ใน referenced · เก่ากว่า grace (created_at ไม่มี/อ่านไม่ได้ = ข้าม)
  const nowMs = Date.now();
  const candidates: { name: string; createdAt: string; size: number | null }[] = [];
  let skippedNew = 0;
  for (const o of listed) {
    if (!isCandidateName(o.name) || referenced.has(o.name)) continue;
    const created = Date.parse(o.createdAt || "");
    if (!Number.isFinite(created) || nowMs - created < GRACE_MS) {
      skippedNew++;
      continue;
    }
    candidates.push(o);
  }

  // เกินเพดาน = หยุดทันที ไม่ลบแม้แต่ไฟล์เดียว (ส่ง candidateNames กลับไปให้ตรวจรายการได้ แต่ไม่ลบ)
  const cap = maxDelete();
  if (candidates.length > cap) {
    const candidateNames = candidates.map((c) => c.name);
    console.error("storage-gc abort: candidates exceed cap (refusing to delete)", {
      candidates: candidates.length,
      cap,
      listed: listed.length,
    });
    return NextResponse.json(
      {
        error: "candidates exceed cap — refusing to delete",
        listed: listed.length,
        referenced: referenced.size,
        candidates: candidates.length,
        candidateNames,
        cap,
      },
      { status: 409 },
    );
  }

  if (!apply) {
    return NextResponse.json({
      mode: "dry-run",
      listed: listed.length,
      referenced: referenced.size,
      candidates: candidates.length,
      candidateNames: candidates.map((c) => c.name),
      skippedNew,
      cap,
    });
  }

  // apply: เช็ก ref ซ้ำรายไฟล์ก่อนลบ แล้วยืนยันผลจาก list รอบใหม่ (ไม่เชื่อ URL/CDN)
  const deleted: string[] = [];
  const skipped: string[] = [];
  for (const c of candidates) {
    if (await isUploadReferenced(c.name)) {
      skipped.push(c.name);
      continue;
    }
    if (await deleteObject(c.name)) deleted.push(c.name);
    else skipped.push(c.name);
  }

  let remaining: string[] | null = null;
  try {
    const after = await listStorageObjects();
    const afterSet = new Set(after.map((o) => o.name));
    remaining = candidates.filter((c) => afterSet.has(c.name)).map((c) => c.name);
  } catch {
    /* list รอบตรวจสอบพัง — รายงาน deleted ตามที่ Storage ตอบ */
  }

  return NextResponse.json({
    mode: "apply",
    listed: listed.length,
    referenced: referenced.size,
    candidates: candidates.length,
    deleted: deleted.length,
    deletedNames: deleted,
    skipped,
    remaining,
  });
}
