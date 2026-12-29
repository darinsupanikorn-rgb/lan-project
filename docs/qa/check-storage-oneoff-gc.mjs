// E2E test for scripts/storage-orphans-gc.mjs (one-off approved-list GC script).
// Uses a disposable embedded Postgres cluster + in-process mock Supabase Storage REST server.
// Never touches production DB/Storage (script runs with --env <empty file> and explicit local env vars).
// Run: SILA_QA_TOOLS=<dir with embedded-postgres> node docs/qa/check-storage-oneoff-gc.mjs
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { pathToFileURL, fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const qaToolsRequire = createRequire(path.join(process.env.SILA_QA_TOOLS || '.', 'package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(qaToolsRequire.resolve('embedded-postgres')));

async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

/* ---------- mock Supabase Storage ---------- */
const mock = {
  objects: new Map(), // name -> { data: Buffer, created_at: string }
  deletes: [],
  listCalls: 0,
  failDownload: new Set(),
  failList: false,
  onDelete: null, // async hook(name)
};
const mockServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const send = (code, obj) => {
    const t = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(t) });
    res.end(t);
  };

  if (req.method === 'POST' && url.pathname === '/storage/v1/object/list/media') {
    mock.listCalls++;
    if (mock.failList) return send(500, { error: 'mock list fail' });
    const opts = JSON.parse(body.toString('utf8') || '{}');
    const limit = Number(opts.limit) || 100;
    const offset = Number(opts.offset) || 0;
    const names = [...mock.objects.keys()].sort();
    const page = names.slice(offset, offset + limit);
    return send(200, page.map((n) => ({ name: n, created_at: mock.objects.get(n).created_at, metadata: { size: mock.objects.get(n).data.length } })));
  }
  const m = url.pathname.match(/^\/storage\/v1\/object\/media\/(.+)$/);
  if (m) {
    const name = decodeURIComponent(m[1]);
    if (req.method === 'GET') {
      if (mock.failDownload.has(name)) return send(500, { error: 'mock download fail' });
      const o = mock.objects.get(name);
      if (!o) return send(404, { error: 'not found' });
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      return res.end(o.data);
    }
    if (req.method === 'DELETE') {
      if (mock.onDelete) await mock.onDelete(name);
      mock.deletes.push(name);
      if (!mock.objects.has(name)) return send(404, { error: 'not found' });
      mock.objects.delete(name);
      return send(200, { message: 'ok' });
    }
  }
  send(404, { error: 'unknown route' });
});

/* ---------- helpers ---------- */
const scriptPath = path.join(REPO, 'scripts', 'storage-orphans-gc.mjs');
let mockBase = '';
let dbUrl = '';
let emptyEnvFile = '';

async function runScript(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, '--env', emptyEnvFile, ...args], {
      cwd: REPO,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        NEXT_PUBLIC_SUPABASE_URL: mockBase,
        SUPABASE_URL: mockBase,
        SUPABASE_SERVICE_ROLE_KEY: 'qa-local-service-key',
        SUPABASE_DB_URL: dbUrl,
        DATABASE_URL: dbUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function parseJsonOut(stdout) {
  const i = stdout.indexOf('{');
  assert.ok(i >= 0, `expected JSON in stdout: ${stdout.slice(0, 300)}`);
  // script prints final JSON object (possibly followed by other logs on dry-run: strip trailing lines after last '}')
  const j = stdout.lastIndexOf('}');
  return JSON.parse(stdout.slice(i, j + 1));
}

const OLD = new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString();
function put(name, data = Buffer.from('data-of-' + name)) {
  mock.objects.set(name, { data, created_at: OLD });
  return data;
}

let client;

async function cleanupApproved(tmp) {
  await rm(tmp, { recursive: true, force: true });
}

try {
  /* ---------- DB + schema ---------- */
  const dbPort = await freePort();
  const dbPassword = randomBytes(24).toString('hex');
  const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), 'sila-oneoff-')), 'pg');
  const cluster = new EmbeddedPostgres({
    databaseDir, port: dbPort, user: 'qa', password: dbPassword, persistent: false, autoRehydrateSymlinks: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {},
  });
  await cluster.initialise();
  await cluster.start();
  client = cluster.getPgClient();
  await client.connect();

  const mockPort = await freePort();
  mockBase = `http://127.0.0.1:${mockPort}`;
  dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
  await new Promise((resolve) => mockServer.listen(mockPort, '127.0.0.1', resolve));

  const workDir = await mkdtemp(path.join(tmpdir(), 'sila-oneoff-work-'));
  emptyEnvFile = path.join(workDir, 'empty.env');
  await writeFile(emptyEnvFile, '');

  try {
    await client.query('create role anon; create role authenticated; create role service_role');
    for (const file of ['schema.sql', 'auth-sessions.sql']) {
      await client.query(await readFile(path.join(REPO, 'supabase', file), 'utf8'));
    }
    await client.query(`insert into users(id,username,name,initial,created_at,password_hash) values
      ('u1','u1','u1','U','2026-01-01',''),('u2','u2','u2','U','2026-01-01','')`);

    const h = randomBytes(4).toString('hex');
    const ref = {
      avatar: `image-ravatar-${h}.png`,
      cover: `image-rcover-${h}.png`,
      pcover: `image-rpcover-${h}.png`,
      pvideo: `video-rpvideo-${h}.mp4`,
      gal: `image-rgal-${h}.png`,
      review: `image-rreview-${h}.png`,
    };
    for (const n of Object.values(ref)) put(n);
    await client.query("update users set avatar_url=$1, cover_url=$2 where id='u1'", [`/uploads/${ref.avatar}`, `/uploads/${ref.cover}`]);
    await client.query(
      `insert into projects (id, slug, author_id, title, tagline, category, published_at, updated_at, cover_url, video_url, gallery)
       values ('p1','p1','u1','P1','t','c','2026-01-01','2026-01-01',$1,$2,$3)`,
      [`/uploads/${ref.pcover}`, `/uploads/${ref.pvideo}`, JSON.stringify([`/uploads/${ref.gal}`])],
    );
    await client.query(
      `insert into profile_reviews (id, target_id, author_id, stars, body, image_url, created_at)
       values ('r1','u2','u1',5,'ok',$1,'2026-01-01')`,
      [`/uploads/${ref.review}`],
    );

    // approved candidates + non-approved orphan + fresh orphan
    const ap1 = `image-ap1-${h}.png`;
    const ap2 = `image-ap2-${h}.png`;
    const ap3 = `video-ap3-${h}.mp4`;
    const lateRef = `image-late-${h}.png`;
    const notApproved = `image-notapp-${h}.png`;
    const freshOrphan = `image-fresh-${h}.png`;
    const approvedBufs = new Map();
    for (const n of [ap1, ap2, ap3, lateRef, notApproved]) approvedBufs.set(n, put(n));
    mock.objects.set(freshOrphan, { data: Buffer.from('fresh'), created_at: new Date().toISOString() });

    const approvedFile = path.join(workDir, 'approved.txt');

    /* 1) dry-run default: no flags */
    let res = await runScript([]);
    assert.equal(res.code, 0, `dry-run default exit 0: ${res.stderr}`);
    let out = parseJsonOut(res.stdout);
    assert.equal(out.mode, 'dry-run');
    assert.deepEqual(out.candidateNames.slice().sort(), [ap1, ap2, ap3, lateRef, notApproved].sort(), 'default dry-run lists all old unreferenced image-/video- orphans only');
    assert.equal(mock.deletes.length, 0, 'dry-run default deletes 0 files');
    console.log('PASS one-off dry-run default: lists only old unreferenced image-/video- candidates, 0 deleted');

    /* 2) dry-run with --approved: never touches unapproved, reports skipped reasons, no backup dir created */
    const bDir1 = path.join(workDir, 'backup-should-not-exist');
    await writeFile(approvedFile, `# Owner approved list\n${ap1}\n${ref.pcover}\n${ref.review}\nimage-does-not-exist.png\n`);
    res = await runScript(['--approved', approvedFile, '--backup-dir', bDir1]);
    assert.equal(res.code, 0, `dry-run approved exit 0: ${res.stderr}`);
    out = parseJsonOut(res.stdout);
    assert.deepEqual(out.candidateNames, [ap1]);
    const skipReasons = Object.fromEntries(out.approvedSkipped.map((s) => [s.name, s.reason]));
    assert.equal(skipReasons[ref.pcover], 'referenced');
    assert.equal(skipReasons[ref.review], 'referenced');
    assert.equal(skipReasons['image-does-not-exist.png'], 'not-in-bucket');
    assert.equal(mock.deletes.length, 0, 'dry-run --approved deletes 0');
    assert.equal(existsSync(bDir1), false, 'dry-run never creates backup dir');
    console.log('PASS one-off dry-run with --approved: only approved+unreferenced listed, skips referenced/missing, no backup written');

    /* 3) safety refusals: --apply missing flags / backup inside repo / bad names */
    res = await runScript(['--apply']);
    assert.notEqual(res.code, 0, '--apply without --approved refused');
    assert.equal(mock.deletes.length, 0);

    res = await runScript(['--apply', '--approved', approvedFile]);
    assert.notEqual(res.code, 0, '--apply without --backup-dir refused');
    assert.equal(mock.deletes.length, 0);

    const insideRepoDir = path.join(REPO, 'data', 'gc-backup-should-not-create');
    res = await runScript(['--apply', '--approved', approvedFile, '--backup-dir', insideRepoDir]);
    assert.notEqual(res.code, 0, 'backup-dir inside repo refused');
    assert.equal(existsSync(insideRepoDir), false, 'inside-repo backup dir never created');
    assert.equal(mock.deletes.length, 0);

    await writeFile(approvedFile, `${ap1}\nstatic-foo.png\n`);
    const bDirBad = path.join(workDir, 'backup-bad-names');
    res = await runScript(['--apply', '--approved', approvedFile, '--backup-dir', bDirBad]);
    assert.notEqual(res.code, 0, 'non-managed name in approved list refused');
    assert.equal(existsSync(bDirBad), false);

    await writeFile(approvedFile, `${ap1}\n../evil.png\n`);
    res = await runScript(['--apply', '--approved', approvedFile, '--backup-dir', bDirBad]);
    assert.notEqual(res.code, 0, 'traversal name refused');
    assert.equal(mock.deletes.length, 0, 'all refusal cases delete 0 files');
    console.log('PASS one-off safety refusals (missing approved/backup, repo-local backup, non-managed or traversal names) — 0 deleted');

    /* 4) backup failure → 0 deletes, manifest.json NOT written */
    const failBk = `image-failbk-${h}.png`;
    const goodOther = `image-goodother-${h}.png`;
    put(failBk);
    put(goodOther);
    const approvedFail = path.join(workDir, 'approved-fail.txt');
    await writeFile(approvedFail, `${goodOther}\n${failBk}\n`);
    mock.failDownload.add(failBk);
    const bDirFail = path.join(workDir, 'backup-fail');
    res = await runScript(['--apply', '--approved', approvedFail, '--backup-dir', bDirFail]);
    assert.notEqual(res.code, 0, 'apply aborts non-zero when a backup download fails');
    assert.equal(mock.deletes.length, 0, 'backup failure deletes 0 files');
    assert.equal(existsSync(path.join(bDirFail, 'manifest.json')), false, 'manifest not written on failed backup');
    assert.ok(mock.objects.has(goodOther) && mock.objects.has(failBk), 'both candidates still in bucket');
    mock.failDownload.delete(failBk);
    console.log('PASS one-off aborts with 0 deletions if any backup download fails');

    /* 5) apply with approved list (JSON array format): deletes ONLY approved, skips referenced/missing, per-file re-check */
    const approvedJson = path.join(workDir, 'approved.json');
    const applyTargets = [ap1, ap2, ap3, lateRef];
    await writeFile(approvedJson, JSON.stringify([...applyTargets, ref.avatar, 'image-missing-1234.png'], null, 2));

    // lateRef becomes referenced AFTER backup but BEFORE its turn to delete (simulated via hook on ap1 delete? plan order follows approved array; lateRef is 4th)
    // Trigger the DB reference insert when the FIRST approved object is deleted so later per-file checks catch it.
    let hooked = false;
    mock.onDelete = async (name) => {
      if (!hooked && name === ap1) {
        hooked = true;
        await client.query("update users set avatar_url=$1 where id='u2'", [`/uploads/${lateRef}`]);
      }
    };

    const bDirOk = path.join(workDir, 'backup-ok');
    const deletesBeforeApply = mock.deletes.length;
    res = await runScript(['--apply', '--approved', approvedJson, '--backup-dir', bDirOk]);
    assert.equal(res.code, 0, `approved apply exit 0: ${res.stdout}\n${res.stderr}`);
    out = parseJsonOut(res.stdout);
    assert.equal(out.mode, 'apply');
    assert.deepEqual(out.deletedNames.slice().sort(), [ap1, ap2, ap3].sort(), 'deleted exactly the approved unreferenced files (minus late-ref)');
    const delNew = mock.deletes.slice(deletesBeforeApply);
    assert.deepEqual(delNew.sort(), [ap1, ap2, ap3].sort(), 'Storage DELETE called only for those names');

    const reasons = Object.fromEntries(out.skipped.map((s) => [s.name, s.reason]));
    assert.equal(reasons[ref.avatar], 'referenced-at-scan');
    assert.equal(reasons['image-missing-1234.png'], 'not-in-bucket');
    assert.equal(reasons[lateRef], 'referenced-at-delete-time', 'per-file re-check caught reference added after scan/backup');

    assert.ok(!mock.objects.has(ap1) && !mock.objects.has(ap2) && !mock.objects.has(ap3), 'deleted objects gone from bucket');
    assert.ok(mock.objects.has(lateRef), 'late-referenced object still in bucket');
    assert.ok(mock.objects.has(notApproved), 'non-approved orphan never deleted');
    assert.ok(mock.objects.has(freshOrphan), 'fresh orphan never touched by approved mode');
    for (const n of Object.values(ref)) assert.ok(mock.objects.has(n), `referenced object kept: ${n}`);

    // backup files + sha256 verify
    const manifest = JSON.parse(await readFile(path.join(bDirOk, 'manifest.json'), 'utf8'));
    assert.equal(manifest.length, applyTargets.length, 'all planned candidates backed up (including late-ref)');
    for (const entry of manifest) {
      const onDisk = await readFile(path.join(bDirOk, 'files', entry.name));
      const sha = crypto.createHash('sha256').update(onDisk).digest('hex');
      assert.equal(sha, entry.sha256, `manifest sha256 matches backup of ${entry.name}`);
      assert.deepEqual(onDisk, approvedBufs.get(entry.name), `backup bytes identical to original bucket bytes for ${entry.name}`);
    }
    assert.ok(existsSync(path.join(bDirOk, 'result.json')));
    console.log('PASS one-off apply: backs up with verified sha256 first, deletes only approved names, per-file ref re-check keeps newly referenced file');

    /* 6) all abort paths in cron storage-gc are covered by check-storage-cleanup.mjs; here check DB error abort in one-off */
    // duplicate approved apply against same backup dir refused (never overwrite existing backup) — use a non-empty plan
    const approvedFresh = path.join(workDir, 'approved-fresh.txt');
    await writeFile(approvedFresh, `${goodOther}\n`);
    const deletesBeforeOverwrite = mock.deletes.length;
    res = await runScript(['--apply', '--approved', approvedFresh, '--backup-dir', bDirOk]);
    assert.notEqual(res.code, 0, 'existing backup dir refused when there is a non-empty plan (no overwrite)');
    assert.equal(mock.deletes.length, deletesBeforeOverwrite, '0 deleted when refused due to existing backup dir');
    assert.ok(mock.objects.has(goodOther), 'candidate still in bucket');
    console.log('PASS one-off refuses to overwrite an existing backup directory (0 deleted)');

    // referenced = 0 → abort
    await client.query("update users set avatar_url='', cover_url=''");
    await client.query("update projects set cover_url='', video_url='', gallery='[]'");
    await client.query("update profile_reviews set image_url=''");
    const deletesBeforeZero = mock.deletes.length;
    res = await runScript(['--approved', approvedJson]);
    assert.notEqual(res.code, 0, 'referenced=0 dry-run aborts non-zero');
    res = await runScript(['--apply', '--approved', approvedJson, '--backup-dir', path.join(workDir, 'backup-zero')]);
    assert.notEqual(res.code, 0, 'referenced=0 apply aborts non-zero');
    assert.equal(mock.deletes.length, deletesBeforeZero);
    assert.equal(existsSync(path.join(workDir, 'backup-zero')), false);
    console.log('PASS one-off aborts with 0 deletions when referenced=0');

    await cleanupApproved(workDir);
    await client.end();
    await new Promise((resolve) => mockServer.close(resolve));
    await cluster.stop().catch(() => {});
    console.log('\nALL ONE-OFF STORAGE GC CHECKS PASSED');
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
    try { await client.end(); } catch { /* ignore */ }
    try { await cluster.stop(); } catch { /* ignore */ }
    try { mockServer.close(); } catch { /* ignore */ }
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
} catch (e) {
  console.error(e);
  process.exitCode = 1;
}
