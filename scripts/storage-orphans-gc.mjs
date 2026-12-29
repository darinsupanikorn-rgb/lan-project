/**
 * One-off script: เก็บกวาดไฟล์กำพร้าใน Supabase Storage (bucket `media`) แบบอนุมัติรายชื่อ
 *
 * กฎเหล็ก (Owner-approved):
 * - ค่าเริ่มต้นเป็น DRY-RUN เสมอ (ไม่ลบ ไม่เขียนไฟล์ backup)
 * - --apply ทำได้ต่อเมื่อมี --approved <ไฟล์รายชื่อที่ Owner อนุมัติ> เท่านั้น
 *   ลบได้เฉพาะชื่อที่อยู่ในไฟล์นั้นเท่านั้น — ไฟล์กำพร้าอื่นที่ไม่ได้อนุมัติจะไม่ถูกลบแม้จะไม่มีแถวอ้างถึง
 * - ลบเฉพาะชื่อที่ขึ้นต้น image- หรือ video- และผ่านรูปแบบชื่อไฟล์ของระบบ
 * - ก่อนลบต้อง backup ไฟล์ทุกไฟล์ที่จะลบไปไว้นอก repo (--backup-dir) และตรวจ sha256 + ขนาดครบก่อนเริ่มลบ
 *   ถ้า backup ไม่สำเร็จแม้แต่ไฟล์เดียว → หยุดทันที ลบ 0 ไฟล์
 * - ก่อนลบแต่ละไฟล์ ต้องเช็ก ref ซ้ำใน DB 6 คอลัมน์อีกครั้งแบบ per-file — มีแถวอ้างถึง = ข้าม
 * - ตรวจผลการลบจาก bucket (list API) ไม่เชื่อ URL/CDN
 * - ไม่มี cap / ไม่ใช้ STORAGE_GC_MAX_DELETE / ไม่เรียก cron ?apply=1
 *
 * ใช้งาน:
 *   # dry-run (ดูรายการที่จะลบได้เฉพาะที่อนุมัติ)
 *   node scripts/storage-orphans-gc.mjs --approved approved.txt
 *   # dry-run สำรวจไฟล์กำพร้าทั้งหมดใน bucket (ไม่ลบ)
 *   node scripts/storage-orphans-gc.mjs
 *   # ลบจริง (ต้องอนุมัติรายชื่อก่อน + ระบุ backup-dir นอก repo)
 *   node scripts/storage-orphans-gc.mjs --apply --approved approved.txt --backup-dir C:/path/outside/repo/backup-1
 *
 * รูปแบบไฟล์ approved: ชื่อไฟล์อย่างละบรรทัด (หรือ JSON array ของชื่อ) — รองรับบรรทัดว่างและ # comment
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUCKET = "media";
const UPLOAD_PREFIX = "/uploads/";
const MANAGED_NAME = /^(image|video)-[a-z0-9-]+\.[a-z0-9]+$/i;
const GRACE_MS = 24 * 60 * 60 * 1000;
const LIST_LIMIT = 100;
const LIST_MAX_PAGES = 100;

/* ---------------- CLI args ---------------- */
function parseArgs(argv) {
  const out = { apply: false, approved: "", backupDir: "", envFile: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") out.apply = true;
    else if (a === "--approved") out.approved = argv[++i] ?? "";
    else if (a === "--backup-dir") out.backupDir = argv[++i] ?? "";
    else if (a === "--env") out.envFile = argv[++i] ?? "";
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return out;
}

function loadEnv(envFile) {
  const env = {};
  const file = envFile ? path.resolve(envFile) : path.join(REPO_ROOT, ".env");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const s = line.trim();
      if (!s || s.startsWith("#") || !s.includes("=")) continue;
      const i = s.indexOf("=");
      env[s.slice(0, i).trim()] = s.slice(i + 1).trim().replace(/^['"]|['"]$/g, "");
    }
  }
  // process.env ชนะไฟล์ .env (ให้ CI/สคริปต์ทดสอบ override ได้)
  return { ...env, ...process.env };
}

function abort(message, detail) {
  console.error(`[storage-orphans-gc] ABORT: ${message}`, detail ?? "");
  const err = new Error(message);
  err.isAbort = true;
  throw err;
}

function isManagedName(name) {
  return (
    typeof name === "string" &&
    (name.startsWith("image-") || name.startsWith("video-")) &&
    MANAGED_NAME.test(name)
  );
}

function assertSafeApprovedName(name) {
  if (typeof name !== "string" || !name || /[\\/\s\u0000-\u001F\u007F]/.test(name) || name.includes("..")) {
    abort("invalid file name in approved list", { name });
  }
  if (!isManagedName(name)) {
    abort("approved name is not a managed image-/video- upload name — refusing to run", { name });
  }
}

function parseApprovedFile(filePath) {
  if (!filePath) abort("--approved <file> is required (script deletes only explicitly approved names)");
  const full = path.resolve(filePath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) abort("approved file not found", { file: full });
  const raw = fs.readFileSync(full, "utf8").trim();
  let names = [];
  if (raw.startsWith("[")) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      abort("approved file is not valid JSON array", { file: full });
    }
    if (!Array.isArray(parsed)) abort("approved JSON must be an array of names");
    names = parsed;
  } else {
    names = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
  }
  if (names.length === 0) abort("approved list is empty — nothing approved to delete");
  const unique = new Set();
  for (const n of names) {
    assertSafeApprovedName(n);
    unique.add(n);
  }
  return [...unique];
}

function assertBackupDirOutsideRepo(backupDir) {
  if (!backupDir) abort("--backup-dir <dir outside repo> is required for --apply (must backup before delete)");
  const full = path.resolve(backupDir);
  const rel = path.relative(REPO_ROOT, full);
  if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
    abort("backup-dir must be OUTSIDE the repository", { backupDir: full });
  }
  return full;
}

/* ---------------- Storage REST (Supabase) ---------------- */
function makeStorage(sbUrl, serviceKey) {
  const base = sbUrl.replace(/\/$/, "");
  if (!base || !serviceKey) abort("SUPABASE storage URL / service role key not configured");
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };

  async function listAll() {
    const out = [];
    for (let page = 0; page < LIST_MAX_PAGES; page++) {
      let res;
      try {
        res = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            prefix: "",
            limit: LIST_LIMIT,
            offset: page * LIST_LIMIT,
            sortBy: { column: "name", order: "asc" },
          }),
        });
      } catch (e) {
        abort("storage list network error", e?.message ?? String(e));
      }
      if (!res.ok) abort("storage list failed", { status: res.status, page });
      let rows;
      try {
        rows = await res.json();
      } catch (e) {
        abort("storage list response not JSON", e?.message ?? String(e));
      }
      if (!Array.isArray(rows)) abort("storage list unexpected response (not array)");
      for (const r of rows) {
        if (r && typeof r.name === "string" && r.name) {
          out.push({ name: r.name, createdAt: typeof r.created_at === "string" ? r.created_at : "" });
        }
      }
      if (rows.length < LIST_LIMIT) return out;
    }
    abort("storage list exceeded page cap");
  }

  async function download(name) {
    const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`, { headers });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }

  async function remove(name) {
    const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${encodeURIComponent(name)}`, {
      method: "DELETE",
      headers,
    });
    return res.ok;
  }

  return { listAll, download, remove };
}

/* ---------------- DB references (6 columns, strict + per-file) ---------------- */
const REF_SQL = `SELECT (
    EXISTS (SELECT 1 FROM users WHERE avatar_url LIKE $1 OR cover_url LIKE $1)
    OR EXISTS (SELECT 1 FROM projects WHERE cover_url LIKE $1 OR video_url LIKE $1 OR jsonb_exists(gallery::jsonb, $2) OR gallery::text LIKE $1)
    OR EXISTS (SELECT 1 FROM profile_reviews WHERE image_url LIKE $1)
  ) AS ref`;

function makeRefs(client) {
  function parseGalleryStrict(raw, slug) {
    const text = (raw ?? "").trim();
    if (!text) return [];
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      abort("gallery JSON parse failed during reference scan — refusing to run", { slug });
    }
    if (!Array.isArray(parsed) || parsed.some((v) => typeof v !== "string")) {
      abort("gallery format invalid during reference scan — refusing to run", { slug });
    }
    return parsed;
  }

  function addUrl(set, value) {
    if (typeof value !== "string") return;
    const v = value.trim();
    let name = "";
    if (v.startsWith(UPLOAD_PREFIX)) name = v.slice(UPLOAD_PREFIX.length);
    else if (/^https?:\/\//i.test(v)) {
      try {
        const p = new URL(v).pathname;
        if (p.startsWith(UPLOAD_PREFIX)) name = p.slice(UPLOAD_PREFIX.length);
      } catch {
        return;
      }
    }
    if (!name) return;
    const cut = name.search(/[?#]/);
    if (cut >= 0) name = name.slice(0, cut);
    if (name && !/[\\/\u0000-\u001F\u007F]/.test(name)) set.add(name);
  }

  async function scanAllStrict() {
    const refs = new Set();
    try {
      for (const r of (await client.query("SELECT avatar_url, cover_url FROM users")).rows) {
        addUrl(refs, r.avatar_url);
        addUrl(refs, r.cover_url);
      }
      for (const r of (await client.query("SELECT slug, cover_url, video_url, gallery FROM projects")).rows) {
        addUrl(refs, r.cover_url);
        addUrl(refs, r.video_url);
        for (const u of parseGalleryStrict(r.gallery, r.slug)) addUrl(refs, u);
      }
      for (const r of (await client.query("SELECT image_url FROM profile_reviews")).rows) {
        addUrl(refs, r.image_url);
      }
    } catch (e) {
      if (e?.isAbort) throw e;
      abort("DB reference scan query failed — refusing to run", e?.message ?? String(e));
    }
    return refs;
  }

  /** เช็ก ref ซ้ำรายไฟล์ทันทีก่อนลบ — fail-closed: query พัง = ถือว่าถูกอ้างถึง (ไม่ลบ) */
  async function isReferencedNow(name) {
    const url = `${UPLOAD_PREFIX}${name}`;
    try {
      const r = await client.query(REF_SQL, [`%${url}%`, url]);
      return r.rows[0]?.ref === true;
    } catch (e) {
      console.error(`[storage-orphans-gc] ref re-check failed for ${name} — treating as referenced (fail-closed)`, e?.message ?? e);
      return true;
    }
  }

  return { scanAllStrict, isReferencedNow };
}

/* ---------------- main ---------------- */
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/storage-orphans-gc.mjs [--apply --approved <file> --backup-dir <dir outside repo>]");
    return 0;
  }

  // --apply ต้องมี approved + backup-dir ก่อนเชื่อม DB/Storage เลย
  const approvedNames = args.approved ? parseApprovedFile(args.approved) : null;
  if (args.apply && !approvedNames) abort("--apply requires --approved <file> with approved names");
  const backupDir = args.apply ? assertBackupDirOutsideRepo(args.backupDir) : args.backupDir ? assertBackupDirOutsideRepo(args.backupDir) : "";

  const env = loadEnv(args.envFile);
  const sbUrl = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "";
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";
  const dbUrl = env.SUPABASE_DB_URL || env.DATABASE_URL || "";
  if (!dbUrl) abort("SUPABASE_DB_URL not configured");
  const storage = makeStorage(sbUrl, serviceKey);

  const client = new pg.Client({
    connectionString: dbUrl,
    ssl: dbUrl && !/localhost|127\.0\.0\.1/.test(dbUrl) ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  try {
    const refsApi = makeRefs(client);

    // 1) list bucket ครบทุกหน้าก่อน (พัง = abort ไม่ทำอะไร)
    const listed = await storage.listAll();
    const listedNames = new Set(listed.map((o) => o.name));

    // 2) อ่าน referenced จาก DB 6 คอลัมน์ (strict)
    const refs = await refsApi.scanAllStrict();

    // 3) referenced = 0 → abort
    if (refs.size === 0) abort("reference scan found 0 referenced uploads — refusing to run (possible scan error)", { listed: listed.length });

    const summary = {
      mode: args.apply ? "apply" : "dry-run",
      listedInBucket: listed.length,
      referencedCount: refs.size,
      approvedProvided: Boolean(approvedNames),
    };

    if (!args.apply) {
      // DRY-RUN: ไม่ลบ ไม่สร้าง backup dir แม้แต่โฟลเดอร์เดียว
      let candidates = [];
      let approvedSkipped = [];
      if (approvedNames) {
        for (const name of approvedNames) {
          if (!listedNames.has(name)) approvedSkipped.push({ name, reason: "not-in-bucket" });
          else if (refs.has(name)) approvedSkipped.push({ name, reason: "referenced" });
          else candidates.push(name);
        }
      } else {
        const nowMs = Date.now();
        candidates = listed
          .filter((o) => isManagedName(o.name) && !refs.has(o.name))
          .filter((o) => {
            const t = Date.parse(o.createdAt || "");
            return Number.isFinite(t) && nowMs - t >= GRACE_MS;
          })
          .map((o) => o.name);
      }
      console.log(JSON.stringify({ ...summary, candidates: candidates.length, candidateNames: candidates, approvedSkipped }, null, 2));
      console.log("[storage-orphans-gc] dry-run complete — 0 files deleted, 0 backups written");
      return 0;
    }

    // APPLY: เฉพาะรายชื่อที่อนุมัติเท่านั้น — ยังไม่ลบจนกว่า backup จะสำเร็จครบทุกไฟล์
    const plan = [];
    const preSkipped = [];
    for (const name of approvedNames) {
      if (!listedNames.has(name)) preSkipped.push({ name, reason: "not-in-bucket" });
      else if (refs.has(name)) preSkipped.push({ name, reason: "referenced-at-scan" });
      else plan.push(name);
    }

    console.log(`[storage-orphans-gc] plan: ${plan.length} file(s) to backup then delete (approved=${approvedNames.length}, skipped before backup=${preSkipped.length})`);
    if (plan.length === 0) {
      console.log(JSON.stringify({ ...summary, deleted: 0, deletedNames: [], skipped: preSkipped }));
      return 0;
    }

    // 4) ต้อง backup ก่อนลบ — สร้างโฟลเดอร์ใหม่เท่านั้น กันทับข้อมูลเดิม
    if (fs.existsSync(backupDir)) abort("backup-dir already exists — refusing to overwrite an existing backup folder", { backupDir });
    const filesDir = path.join(backupDir, "files");
    fs.mkdirSync(filesDir, { recursive: true });

    const manifest = [];
    try {
      for (const name of plan) {
        const buf = await storage.download(name);
        if (!buf || buf.length === 0) abort("backup download failed (empty or non-OK response) — NO files deleted", { name });
        const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
        const dest = path.join(filesDir, name);
        fs.writeFileSync(dest, buf, { flag: "wx" });
        // ยืนยันไฟล์ backup บนดิสก์อ่านกลับได้และ sha256 ตรง
        const verifyBuf = fs.readFileSync(dest);
        const verifySha = crypto.createHash("sha256").update(verifyBuf).digest("hex");
        if (verifyBuf.length !== buf.length || verifySha !== sha256) {
          abort("backup verification mismatch — NO files deleted", { name });
        }
        manifest.push({ name, size: buf.length, sha256, backedUpAt: new Date().toISOString() });
      }
      fs.writeFileSync(path.join(backupDir, "manifest.json"), JSON.stringify(manifest, null, 2), { flag: "wx" });
    } catch (e) {
      if (e?.isAbort) throw e;
      abort("backup step threw an error — NO files deleted", e?.message ?? String(e));
    }

    // 5) backup สำเร็จครบทุกไฟล์แล้ว → ลบทีละไฟล์ โดยเช็ก ref ซ้ำก่อนลบแต่ละไฟล์เสมอ
    const deleted = [];
    const skipped = [...preSkipped];
    const deleteFailed = [];
    for (const name of plan) {
      const referencedNow = await refsApi.isReferencedNow(name);
      if (referencedNow) {
        skipped.push({ name, reason: "referenced-at-delete-time" });
        console.log(`[storage-orphans-gc] skip (referenced now, backup kept): ${name}`);
        continue;
      }
      const ok = await storage.remove(name);
      if (!ok) {
        deleteFailed.push(name);
        console.error(`[storage-orphans-gc] DELETE failed (backup kept): ${name}`);
        continue;
      }
      deleted.push(name);
      console.log(`[storage-orphans-gc] deleted (backed up): ${name}`);
    }

    // 6) ยืนยันการลบจาก bucket list จริง (ไม่ใช่ URL/CDN)
    const afterList = await storage.listAll();
    const afterSet = new Set(afterList.map((o) => o.name));
    const stillInBucket = deleted.filter((n) => afterSet.has(n));
    const result = {
      mode: "apply",
      backupDir,
      backedUp: manifest.length,
      deleted: deleted.length,
      deletedNames: deleted,
      skipped,
      deleteFailed,
      stillInBucketAfterDelete: stillInBucket,
      bucketCountAfter: afterList.length,
    };
    fs.writeFileSync(path.join(backupDir, "result.json"), JSON.stringify(result, null, 2), { flag: "wx" });
    console.log(JSON.stringify(result, null, 2));
    return stillInBucket.length > 0 || deleteFailed.length > 0 ? 1 : 0;
  } finally {
    await client.end().catch(() => {});
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((e) => {
    if (!e?.isAbort) console.error("[storage-orphans-gc] fatal error:", e?.message ?? e);
    process.exitCode = 1;
  });
