// E2E verification of PR A review fixes (B1 login-ratelimit + B4 atomic-auth + B5 upload-limits + review fixes).
// Run against a build that has NEXT_PUBLIC_SUPABASE_URL baked to http://127.0.0.1:<QA_MOCK_PORT> (see PR notes),
// or run inside a staging dir — never against a build that points at production Storage.
// Requires `npm run build` + SILA_QA_TOOLS (embedded-postgres). Uses only disposable DB and local mock Storage.
import assert from 'node:assert/strict';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
import { readFile, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const repoRoot = process.cwd();
const qa = createRequire(path.resolve(process.env.SILA_QA_TOOLS ?? '.', 'package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(qa.resolve('embedded-postgres')));
const { Client: PgClient } = createRequire(path.join(repoRoot, 'package.json'))('pg');

async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const png = (n = 'a.png') => new File([PNG], n, { type: 'image/png' });

function makeJar() {
  const m = new Map();
  return {
    absorb(res) {
      for (const sc of res.headers.getSetCookie?.() ?? []) {
        const pair = sc.split(';')[0];
        const i = pair.indexOf('=');
        if (i > 0) m.set(pair.slice(0, i).trim(), pair.slice(i + 1));
      }
    },
    header() {
      return [...m.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    },
  };
}

function pickForm(html, marker) {
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0]);
  return typeof marker === 'function' ? forms.find(marker) : forms.find((f) => f.includes(marker));
}

/* ---------- mock Supabase Storage (in-process) ---------- */
const mock = { objects: new Map(), deletes: [] };
const mockServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const send = (code, obj) => {
    const t = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(t);
  };
  if (req.method === 'POST' && url.pathname === '/storage/v1/object/list/media') {
    const opts = JSON.parse(body.toString('utf8') || '{}');
    const limit = Number(opts.limit) || 100;
    const offset = Number(opts.offset) || 0;
    const names = [...mock.objects.keys()].sort();
    const page = names.slice(offset, offset + limit);
    return send(200, page.map((n) => ({
      name: n,
      created_at: mock.objects.get(n).created_at,
      metadata: { size: mock.objects.get(n).data.length },
    })));
  }
  const signMatch = url.pathname.match(/^\/storage\/v1\/object\/upload\/sign\/media\/(.+)$/);
  if (signMatch && req.method === 'POST') {
    const name = decodeURIComponent(signMatch[1]);
    return send(200, { url: `/object/upload/sign/media/${encodeURIComponent(name)}?token=mock` });
  }
  const m = url.pathname.match(/^\/storage\/v1\/object\/media\/(.+)$/);
  if (m) {
    const name = decodeURIComponent(m[1]);
    if (req.method === 'POST') {
      mock.objects.set(name, { data: body, created_at: new Date().toISOString() });
      return send(200, { Key: `media/${name}` });
    }
    if (req.method === 'HEAD') {
      const o = mock.objects.get(name);
      if (!o) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-length': String(o.data.length) });
      return res.end();
    }
    if (req.method === 'DELETE') {
      mock.deletes.push(name);
      mock.objects.delete(name);
      return send(200, { message: 'ok' });
    }
  }
  send(404, { error: 'not found' });
});

/* ---------- embedded Postgres ---------- */
const dbPort = await freePort();
const dbPassword = randomBytes(24).toString('hex');
const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), 'sila-pra-')), 'pg');
const cluster = new EmbeddedPostgres({
  databaseDir, port: dbPort, user: 'qa', password: dbPassword, persistent: false, autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {},
});
await cluster.initialise();
await cluster.start();
const client = cluster.getPgClient();
const q = (sql, params = []) => client.query(sql, params);
const count = async (sql, params = []) => Number((await q(sql, params)).rows[0].n);

const dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
const mockPort = Number(process.env.QA_MOCK_PORT) || (await freePort());
const mockBase = `http://127.0.0.1:${mockPort}`;

const uploadsDir = path.join(process.cwd(), 'data', 'uploads');
const hadUploadsDir = existsSync(uploadsDir);
const beforeFiles = new Set(hadUploadsDir ? readdirSync(uploadsDir) : []);

let serverA = null;
let serverB = null;
let lockClient = null;
let passCount = 0;
const pass = (msg) => { passCount++; console.log(`PASS ${msg}`); };

try {
  await client.connect();
  await q('create role anon; create role authenticated; create role service_role');
  for (const file of ['schema.sql', 'auth-sessions.sql']) await q(await readFile(`supabase/${file}`, 'utf8'));
  await q(`create table if not exists onboarding(user_id text primary key references users on delete cascade, done integer, interests text);
    create table if not exists blocks(blocker_id text, blocked_id text);
    alter table projects add column if not exists plays integer default 0`);

  /* --- [SQL] lockdown-app-tables.sql pre-check: missing table → clear error + full rollback --- */
  // ใส่สิทธิ์ปลอมให้ anon อ่าน users ก่อน: ถ้า script fail แล้ว revoke ยังไม่มีผล (rollback 100%) สิทธิ์ปลอมนี้ต้องยังอยู่
  await q('grant select on public.users to anon');
  const beforeAnon = await q("select has_table_privilege('anon','public.users','SELECT') as v");
  assert.equal(beforeAnon.rows[0].v, true);
  await q('alter table public.feedback rename to feedback_hidden_test');
  let lockErr = '';
  const cNeg = new PgClient({ connectionString: dbUrl });
  await cNeg.connect();
  try {
    await cNeg.query(await readFile('supabase/lockdown-app-tables.sql', 'utf8'));
  } catch (e) {
    lockErr = e.message;
  } finally {
    await cNeg.end();
  }
  assert.ok(/Missing tables before lockdown/.test(lockErr) && lockErr.includes('feedback'), `unexpected error: ${lockErr}`);
  const anonAfterFail = await q("select has_table_privilege('anon','public.users','SELECT') as v");
  assert.equal(anonAfterFail.rows[0].v, true, 'revoke from lockdown must not persist after pre-check failure (full rollback)');
  await q('alter table public.feedback_hidden_test rename to feedback');
  pass('lockdown pre-check: missing table reported clearly and transaction rolled back (0 partial changes)');

  /* --- seed users --- */
  const password = 'Qa-Review-Pass-99';
  const salt = randomBytes(16).toString('hex');
  const hash = salt + ':' + scryptSync(password, salt, 64).toString('hex');
  for (const u of ['victim', 'spool', 'up1', 'up2', 'up3', 'capuser', 'postuser', 'burstuser', 'resetuser']) {
    await q(`insert into users(id,username,name,initial,created_at,password_hash,banned,email) values($1,$1,$1,'Q','2026-01-01',$2,0,'')`, [u, hash]);
  }

  /* --- start Next servers (local embedded DB + local mock Storage ONLY) --- */
  await new Promise((resolve) => mockServer.listen(mockPort, '127.0.0.1', resolve));
  const portA = await freePort();
  const portB = await freePort();
  const baseA = `http://127.0.0.1:${portA}`;
  const baseB = `http://127.0.0.1:${portB}`;

  const startNext = (port, extra) => {
    const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
      env: {
        ...process.env,
        SUPABASE_DB_URL: dbUrl, DATABASE_URL: dbUrl,
        RESEND_API_KEY: '', DEMO_LOCK: '0', CRON_SECRET: 'qa-cron',
        VERCEL: '1',
        NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '',
        ...extra,
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    child.stderr.on('data', () => {});
    return child;
  };
  // Server A: disk fallback, VERCEL=1 and TRUST_CLOUDFLARE=1 deliberately set to prove CF spoof still fails
  serverA = startNext(portA, { TRUST_CLOUDFLARE: '1' });
  // Server B: baked mock Storage URL via QA_MOCK_PORT + non-empty mock service key (verified against mock below)
  serverB = startNext(portB, { TRUST_CLOUDFLARE: '', SUPABASE_SERVICE_ROLE_KEY: 'mock-srk' });

  const ready = async (base) => {
    for (let i = 0; i < 200; i++) {
      try { const r = await fetch(base + '/login', { redirect: 'manual' }); if (r.status) return; } catch { /* retry */ }
      await delay(150);
    }
    throw new Error('server not ready ' + base);
  };
  await Promise.all([ready(baseA), ready(baseB)]);

  const get = (base, route, ip, cookie = '') =>
    fetch(base + route, { headers: { 'x-vercel-forwarded-for': ip, ...(cookie ? { cookie } : {}) }, redirect: 'manual' });

  async function submit(base, route, jar, ip, marker, fields = {}, extraHeaders = {}) {
    const page = await get(base, route, ip, jar?.header() ?? '');
    assert.equal(page.status, 200, `GET ${route} status ${page.status}`);
    jar?.absorb(page);
    const html = await page.text();
    const form = pickForm(html, marker);
    assert.ok(form, `form not found on ${route} (${String(marker)})`);
    const body = new FormData();
    for (const m of form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
      const tag = m[0];
      const nm = tag.match(/name="([^"]*)"/)?.[1];
      const val = tag.match(/value="([^"]*)"/)?.[1] ?? '';
      if (nm) body.set(decode(nm), decode(val));
    }
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    const headers = { 'x-vercel-forwarded-for': ip, origin: base, ...extraHeaders };
    if (jar) headers.cookie = jar.header();
    const res = await fetch(base + route, { method: 'POST', headers, body, redirect: 'manual' });
    jar?.absorb(res);
    return res;
  }

  async function loginUser(base, username, jar, ip = '198.51.100.9') {
    const r = await submit(base, '/login', jar, ip, 'name="username"', { username, password, next: '/settings' });
    assert.equal(r.status, 303, `login ${username} expected 303 got ${r.status}`);
    return r;
  }

  /* --- [1] CF-Connecting-IP / XFF spoof immunity on Vercel path --- */
  let lastLoc = '';
  for (let i = 0; i < 22; i++) {
    const r = await submit(
      baseA, '/login', makeJar(), '203.0.113.77', 'name="username"',
      { username: `spray_${i}`, password: 'wrong-pass-123', next: '/settings' },
      { 'cf-connecting-ip': `198.18.${i >> 8}.${i & 255}`, 'x-forwarded-for': `10.99.${i >> 8}.${i & 255}` },
    );
    lastLoc = r.headers.get('location') || '';
    if (i < 20) assert.ok(lastLoc.includes('error=credentials'), `attempt ${i + 1} should be credentials: ${lastLoc}`);
  }
  assert.ok(lastLoc.includes('error=locked'), `21st/22nd spoofed attempts must be locked (got ${lastLoc})`);
  pass('IP spoof immunity: rotating cf-connecting-ip and x-forwarded-for cannot bypass Vercel IP limit even with TRUST_CLOUDFLARE=1');

  /* --- [2] releaseLogin clears prior login-user failures on success --- */
  const userKeyVictim = sha256('login-user|victim|');
  for (let i = 0; i < 10; i++) {
    const r = await submit(baseA, '/login', makeJar(), `203.0.114.${100 + i}`, 'name="username"', {
      username: 'victim', password: 'wrong-pass-999', next: '/settings',
    });
    assert.ok((r.headers.get('location') || '').includes('error=credentials'));
  }
  assert.equal(await count("select count(*)::int n from login_attempts where kind='login-user' and key_hash=$1", [userKeyVictim]), 10);
  const okLogin = await submit(baseA, '/login', makeJar(), '203.0.114.120', 'name="username"', {
    username: 'victim', password, next: '/settings',
  });
  assert.equal(okLogin.headers.get('location'), '/settings');
  assert.equal(await count("select count(*)::int n from login_attempts where kind='login-user' and key_hash=$1", [userKeyVictim]), 0);
  pass('releaseLogin: successful login clears prior cross-IP login-user failures (10 -> 0)');

  /* --- [3] lock contention during reserveWindowAttempts → graceful rate-limit response, pool healthy --- */
  const heldIp = '203.0.115.10';
  const forgotIpHash = sha256(`forgot-ip||${heldIp}`);
  lockClient = new PgClient({ connectionString: dbUrl });
  await lockClient.connect();
  await lockClient.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [forgotIpHash]);

  const t0 = Date.now();
  const held = await Promise.all(
    Array.from({ length: 10 }, (_, i) => submit(baseA, '/forgot', null, heldIp, 'name="email"', { email: `held${i}@example.com` })),
  );
  const heldMs = Date.now() - t0;
  for (const r of held) {
    assert.equal(r.status, 303, 'lock contention must never produce HTTP 500');
    assert.equal(r.headers.get('location'), '/forgot?sent=1');
  }
  assert.ok(heldMs < 10_000, `held-lock batch took too long: ${heldMs} ms`);
  assert.equal(await count('select count(*)::int n from login_attempts where kind=$1 and key_hash=$2', ['forgot-ip', forgotIpHash]), 0);
  await lockClient.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [forgotIpHash]);
  const afterLock = await submit(baseA, '/forgot', null, heldIp, 'name="email"', { email: 'afterlock@example.com' });
  assert.equal(afterLock.headers.get('location'), '/forgot?sent=1');
  assert.equal(await count('select count(*)::int n from login_attempts where kind=$1 and key_hash=$2', ['forgot-ip', forgotIpHash]), 1);
  await lockClient.end();
  lockClient = null;
  pass(`lock_timeout=750ms + catch: 10 concurrent requests during held lock all get graceful 303 (0 x 500) in ${heldMs} ms, and pool recovers immediately`);

  /* --- [4] Atomicity of batched reserveWindowAttempts under 30-way burst --- */
  const burstIp = '203.0.115.99';
  await Promise.all(
    Array.from({ length: 30 }, (_, i) => submit(baseA, '/forgot', null, burstIp, 'name="email"', { email: `b${i}@nonexistent-example.test` })),
  );
  assert.equal(
    await count('select count(*)::int n from login_attempts where kind=$1 and key_hash=$2', ['forgot-ip', sha256(`forgot-ip||${burstIp}`)]),
    5,
  );
  pass('batched reserveWindowAttempts atomicity: 30 concurrent forgot requests from one IP record exactly 5 rows');

  /* --- [5] forgotPasswordAction updates single deterministic row on duplicate emails --- */
  await q('DROP INDEX IF EXISTS idx_users_lower_email');
  await q(`insert into users(id,username,name,initial,created_at,password_hash,banned,email)
    values('dup_a','dup_a','dup_a','D','2026-01-01',$1,0,'dup@example.com'),('dup_b','dup_b','dup_b','D','2026-06-01',$1,0,'dup@example.com')`, [hash]);
  const fr = await submit(baseA, '/forgot', null, '203.0.115.180', 'name="email"', { email: 'dup@example.com' });
  assert.equal(fr.headers.get('location'), '/forgot?sent=1');
  const dupRows = (await q("select id, (reset_token_hash is not null) as has_tok from users where email='dup@example.com' order by created_at")).rows;
  assert.deepEqual(dupRows.map((r) => [r.id, r.has_tok]), [['dup_a', true], ['dup_b', false]]);
  pass('forgotPasswordAction updates only 1 deterministic row when email duplicated (not every matching row)');

  /* --- [6] resetPasswordAction keeps token on rate-limit redirect --- */
  const realToken = randomBytes(32).toString('hex');
  await q("update users set reset_token_hash=$1, reset_expires_at=now()+interval '30 minutes' where id='resetuser'", [sha256(realToken)]);
  let resetLoc = '';
  for (let i = 0; i < 11; i++) {
    const r = await submit(
      baseA, `/reset?token=${realToken}`, null, '203.0.115.251', (f) => f.includes('name="password"'),
      { token: realToken, password: 'short', confirm: 'short' },
    );
    resetLoc = r.headers.get('location') || '';
  }
  assert.ok(resetLoc.includes('error=slow') && resetLoc.includes(`token=${realToken}`), `expected token preserved in slow redirect: ${resetLoc}`);
  const resetPageAfter = await get(baseA, `/reset?token=${realToken}&error=slow`, '203.0.115.251');
  assert.ok((await resetPageAfter.text()).includes('name="password"'), 'reset form still renders after slow redirect');
  pass('resetPasswordAction rate-limit redirect preserves token so form stays rendered (no false "invalid link")');

  /* --- [7] Upload per-user quota + shared-IP capacity --- */
  const jarUp1 = makeJar();
  await loginUser(baseA, 'up1', jarUp1, '203.0.116.5');
  let okUploads = 0, slowUploads = 0;
  for (let i = 0; i < 22; i++) {
    const r = await submit(baseA, '/settings?s=photo', jarUp1, '203.0.116.5', 'name="avatarFile"', { avatarFile: png(`u${i}.png`) });
    const loc = r.headers.get('location') || '';
    if (loc.includes('saved=profile')) okUploads++;
    else if (loc.includes('error=upload_slow')) slowUploads++;
    else throw new Error(`unexpected upload redirect #${i + 1}: ${loc}`);
  }
  assert.deepEqual([okUploads, slowUploads], [20, 2]);
  const diskFiles = readdirSync(uploadsDir).filter((n) => !beforeFiles.has(n));
  const up1Avatar = (await q('select avatar_url from users where id=$1', ['up1'])).rows[0].avatar_url.replace('/uploads/', '');
  assert.deepEqual(diskFiles, [up1Avatar], 'no orphan files left on disk from rejected uploads');
  pass('UPLOAD_USER=20/h enforced (20 ok + 2 upload_slow) and 0 orphan files from rejected uploads');

  for (const u of ['up2', 'up3', 'spool']) {
    const jar = makeJar();
    await loginUser(baseA, u, jar, '203.0.116.90');
    for (let k = 0; k < 15; k++) {
      const r = await submit(baseA, '/settings?s=photo', jar, '203.0.116.90', 'name="avatarFile"', { avatarFile: png(`${u}-${k}.png`) });
      assert.ok((r.headers.get('location') || '').includes('saved=profile'), `${u} shared-IP upload #${k + 1} should succeed`);
    }
  }
  pass('UPLOAD_IP=120/h: 45 uploads from one shared IP across 3 users all succeed');

  /* --- [8] Mock Storage tickets & claimed-upload cleanup (Server B must use mock, never real Supabase) --- */
  const manifest = JSON.parse(await readFile(path.join(process.cwd(), '.next/server/server-reference-manifest.json'), 'utf8'));
  const ticketId = Object.keys(manifest.node).find((id) => manifest.node[id]?.exportedName === 'createMediaUploadAction');
  assert.ok(ticketId, 'createMediaUploadAction id found');

  const jarBurst = makeJar();
  await loginUser(baseB, 'burstuser', jarBurst, '203.0.117.10');
  const callTicket = async () => {
    const res = await fetch(baseB + '/new', {
      method: 'POST',
      headers: {
        cookie: jarBurst.header(), origin: baseB, 'next-action': ticketId,
        'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', 'x-vercel-forwarded-for': '203.0.117.10',
      },
      body: JSON.stringify(['image', 'image/png', 68]),
    });
    const text = await res.text();
    const m = text.match(/\{"ok":\s*(?:true|false)[^{}]*\}/);
    assert.ok(m, `ticket response parseable: ${text.slice(0, 300)}`);
    return JSON.parse(m[0]);
  };
  const tickets = await Promise.all(Array.from({ length: 30 }, () => callTicket()));
  // Safety: tickets must carry our mock host — proves Server B never talked to real Supabase
  const okSample = tickets.find((t) => t.ok === true);
  assert.ok(okSample && okSample.uploadUrl.startsWith(mockBase), `ticket uploadUrl must use local mock (${okSample?.uploadUrl})`);
  assert.equal(tickets.filter((t) => t.ok).length, 20);
  assert.equal(tickets.filter((t) => !t.ok && t.error === 'slow').length, 10);
  pass('atomic ticket quota on mock Storage: 30 concurrent createMediaUploadAction calls → exactly 20 ok + 10 slow (all local mock)');

  const tagFor = (uidStr) => 'u' + sha256(`upload|${uidStr}`).slice(0, 12);

  // cap rejection → claimed object deleted from Storage
  const jarCap = makeJar();
  await loginUser(baseB, 'capuser', jarCap, '203.0.117.20');
  await q(
    `insert into projects (id, slug, author_id, title, tagline, category, published_at, updated_at)
     select 'cap_p' || g, 'cap-p-' || g || '-${Date.now()}', 'capuser', 'P' || g, 't', 'c', '2026-01-01', '2026-01-01'
     from generate_series(1, 50) g`,
  );
  const claim1 = `image-${tagFor('capuser')}-${crypto.randomUUID()}.png`;
  mock.objects.set(claim1, { data: PNG, created_at: new Date().toISOString() });
  const rCap = await submit(baseB, '/new', jarCap, '203.0.117.20', 'name="title"', {
    title: 'Cap Test Project', tagline: 'tagline ทดสอบ', description: 'รายละเอียดทดสอบโควต้าโปรเจค',
    category: 'เครื่องมือ', status: 'live', gradient: 'g1', coverUploaded: claim1,
  });
  assert.equal(rCap.status, 200);
  assert.ok((await rCap.text()).includes('cap'), 'cap error state present');
  assert.equal(mock.objects.has(claim1), false, 'claimed object must be deleted from mock Storage on cap rejection');
  pass('cap rejection deletes claimed Storage object via ref-check (no orphan from pre-claimed upload)');

  // project_slow rejection → claimed object deleted from Storage
  const jarSlow = makeJar();
  await loginUser(baseB, 'postuser', jarSlow, '203.0.117.30');
  await q(`insert into login_attempts (key_hash, kind) select $1, 'project-create' from generate_series(1, 10)`, [sha256('project-create|postuser|-')]);
  const claim2 = `image-${tagFor('postuser')}-${crypto.randomUUID()}.png`;
  mock.objects.set(claim2, { data: PNG, created_at: new Date().toISOString() });
  const rSlow = await submit(baseB, '/new', jarSlow, '203.0.117.30', 'name="title"', {
    title: 'Slow Test Project', tagline: 'tagline ทดสอบ', description: 'รายละเอียดทดสอบโควต้าสร้างโปรเจค',
    category: 'เครื่องมือ', status: 'live', gradient: 'g1', coverUploaded: claim2,
  });
  assert.equal(rSlow.status, 200);
  assert.ok((await rSlow.text()).includes('project_slow'), 'project_slow error state present');
  assert.equal(mock.objects.has(claim2), false, 'claimed object must be deleted from mock Storage on project_slow rejection');
  pass('project_slow rejection (per-user key) deletes claimed Storage object and reports project_slow');

  // OAuth cookie contract check
  for (const f of ['src/app/api/auth/google/callback/route.ts', 'src/app/api/auth/github/callback/route.ts']) {
    assert.ok((await readFile(f, 'utf8')).includes('res.cookies.set(AUTH_MARKER_COOKIE, resolution.id, authMarkerCookieOptions())'));
  }
  pass('OAuth callbacks set AUTH_MARKER_COOKIE (sila_auth) on NextResponse (source contract)');

  /* --- positive SQL lockdown test (after Next servers stopped) --- */
  serverA.kill(); serverB.kill();
  await Promise.race([once(serverA, 'exit'), delay(8000)]);
  await Promise.race([once(serverB, 'exit'), delay(8000)]);
  serverA = null; serverB = null;

  const lc = new PgClient({ connectionString: dbUrl });
  await lc.connect();
  await lc.query(await readFile('supabase/lockdown-app-tables.sql', 'utf8'));
  const rlsRows = await lc.query("select count(*) filter (where not rowsecurity) as not_on from pg_tables where schemaname='public'");
  assert.equal(Number(rlsRows.rows[0].not_on), 0, 'every public table has RLS enabled after lockdown');
  const priv = await lc.query(`select
    has_table_privilege('anon','public.users','SELECT') as anon_users,
    has_table_privilege('authenticated','public.projects','SELECT') as auth_projects,
    has_table_privilege('service_role','public.users','SELECT') as sr_users,
    has_table_privilege('service_role','public.projects','INSERT') as sr_insert`);
  assert.deepEqual(priv.rows[0], { anon_users: false, auth_projects: false, sr_users: true, sr_insert: true });
  await lc.query("insert into sila_private.sessions(user_id, token_hash, expires_at) select id, 'k', now()+interval '1 day' from users limit 1");
  await lc.query('delete from sila_private.sessions');
  await lc.end();
  pass('lockdown-app-tables.sql executes cleanly on complete schema (RLS 100%, anon/authenticated denied, service_role & sessions intact)');
} catch (err) {
  console.error('TEST FAILURE:', err);
  process.exitCode = 1;
} finally {
  if (lockClient) await lockClient.end().catch(() => {});
  for (const s of [serverA, serverB]) {
    if (s) { s.kill(); await Promise.race([once(s, 'exit'), delay(5000)]).catch(() => {}); }
  }
  try { await client.end(); } catch { /* ignore */ }
  try { await cluster.stop(); } catch { /* ignore */ }
  await new Promise((resolve) => mockServer.close(resolve)).catch(() => {});
  if (existsSync(uploadsDir)) {
    for (const n of readdirSync(uploadsDir)) {
      if (!beforeFiles.has(n)) await unlink(path.join(uploadsDir, n)).catch(() => {});
    }
    if (!hadUploadsDir && readdirSync(uploadsDir).length === 0) {
      await rmdir(uploadsDir).catch(() => {});
      await rmdir(path.dirname(uploadsDir)).catch(() => {});
    }
  }
  if (process.exitCode === 0) console.log(`\nALL RATE/UPLOAD REVIEW CHECKS PASSED (${passCount})`);
}
