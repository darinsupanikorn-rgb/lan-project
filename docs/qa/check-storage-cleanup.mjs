// Storage orphan cleanup E2E — run from the app root AFTER `npm run build`.
// Uses a disposable embedded Postgres cluster (SILA_QA_TOOLS) and two `next start`
// instances on the same DB:
//   A) no Storage env (disk fallback at data/uploads) — server-action cleanup paths
//   B) NEXT_PUBLIC_SUPABASE_URL points to an in-process mock Storage REST server
//      — /api/cron/storage-gc dry-run/apply/cap/abort + storage-backed deletes
// Every file created under data/uploads during the run is removed in finally.
// NOTE: next build inlines NEXT_PUBLIC_SUPABASE_URL into server chunks, so this script
// builds once with the local mock URL baked in (asserted before spawning) and rebuilds
// with normal env in finally. It never talks to a non-local Storage URL.
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFile, mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const qa = createRequire(path.resolve(process.env.SILA_QA_TOOLS ?? '.', 'package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(qa.resolve('embedded-postgres')));

async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

/* ---------- fixtures ---------- */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(64, 0)]);
const BAD_IMAGE = Buffer.from('not an image at all');
const BAD_VIDEO = Buffer.from('this-is-not-a-valid-video-file');
const png = (name = 'a.png') => new File([PNG], name, { type: 'image/png' });
const mp4 = (name = 'v.mp4') => new File([MP4], name, { type: 'video/mp4' });
const badPng = (name = 'bad.png') => new File([BAD_IMAGE], name, { type: 'image/png' });
const badMp4 = (name = 'bad.mp4') => new File([BAD_VIDEO], name, { type: 'video/mp4' });
// valid tiny mp4 bytes that must NOT be used as a "bad" fixture (ftyp check)
assert.ok(MP4.length >= 12 && MP4.subarray(4, 8).toString() === 'ftyp');

const PASSWORD = 'Qa-Storage-Pass-1';
const uploadsDir = path.join(process.cwd(), 'data', 'uploads');
const hadUploadsDir = existsSync(uploadsDir);
const beforeUploads = new Set(hadUploadsDir ? readdirSync(uploadsDir) : []);
const diskSet = () => new Set(existsSync(uploadsDir) ? readdirSync(uploadsDir) : []);
const diskPath = (url) => path.join(uploadsDir, url.replace(/^\/uploads\//, ''));
const exists = (url) => Boolean(url) && existsSync(diskPath(url));
const nameOf = (url) => url.replace(/^\/uploads\//, '');

/* ---------- disposable cluster ---------- */
const dbPort = await freePort();
const dbPassword = randomBytes(24).toString('hex');
const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), 'sila-gc-')), 'pg');
const cluster = new EmbeddedPostgres({
  databaseDir,
  port: dbPort,
  user: 'qa',
  password: dbPassword,
  persistent: false,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
  onLog: () => {},
});
await cluster.initialise();
await cluster.start();
const client = cluster.getPgClient();
const q = (sql, params = []) => client.query(sql, params);
const one = async (sql, params = []) => (await client.query(sql, params)).rows[0];
const count = async (sql, params = []) => Number((await one(sql, params)).n);

/* ---------- mock Supabase Storage ---------- */
function makeMockStorage() {
  const state = {
    objects: new Map(), // name -> { data: Buffer, created_at: string }
    deletes: [],
    failList: false,
    listCalls: 0,
  };
  const send = (res, code, body) => {
    const text = JSON.stringify(body);
    res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
    res.end(text);
  };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (req.method === 'POST' && url.pathname === '/storage/v1/object/list/media') {
      state.listCalls++;
      if (state.failList) return send(res, 500, { error: 'qa list failure' });
      let opts = {};
      try {
        opts = JSON.parse(body.toString('utf8') || '{}');
      } catch {
        return send(res, 400, { error: 'bad json' });
      }
      const limit = Number(opts.limit) || 100;
      const offset = Number(opts.offset) || 0;
      const prefix = typeof opts.prefix === 'string' ? opts.prefix : '';
      let names = [...state.objects.keys()].filter((n) => n.startsWith(prefix)).sort();
      if (opts.sortBy?.order === 'desc') names.reverse();
      const page = names.slice(offset, offset + limit);
      return send(
        res,
        200,
        page.map((n) => {
          const o = state.objects.get(n);
          return {
            name: n,
            id: n,
            updated_at: o.created_at,
            created_at: o.created_at,
            metadata: { size: o.data.length, mimetype: 'application/octet-stream' },
          };
        }),
      );
    }

    const objMatch = url.pathname.match(/^\/storage\/v1\/object\/media\/(.+)$/);
    if (objMatch) {
      const name = decodeURIComponent(objMatch[1]);
      if (req.method === 'POST') {
        const prev = state.objects.get(name);
        state.objects.set(name, { data: body, created_at: prev?.created_at ?? new Date().toISOString() });
        return send(res, 200, { Key: `media/${name}` });
      }
      if (req.method === 'HEAD') {
        const o = state.objects.get(name);
        if (!o) {
          res.writeHead(404);
          return res.end();
        }
        res.writeHead(200, { 'content-length': String(o.data.length) });
        return res.end();
      }
      if (req.method === 'GET') {
        const o = state.objects.get(name);
        if (!o) return send(res, 404, { error: 'not found' });
        res.writeHead(200, { 'content-length': String(o.data.length) });
        return res.end(o.data);
      }
      if (req.method === 'DELETE') {
        state.deletes.push(name);
        if (!state.objects.has(name)) return send(res, 404, { error: 'not found' });
        state.objects.delete(name);
        return send(res, 200, { message: 'Successfully deleted' });
      }
    }
    return send(res, 404, { error: 'unknown route' });
  });
  return { state, server };
}

/* ---------- app servers ---------- */
const stderrLogs = { A: '', B: '' };
function startApp(port, env, tag) {
  const child = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)],
    { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'pipe'] },
  );
  child.stderr.on('data', (chunk) => {
    const s = chunk.toString();
    stderrLogs[tag] += s;
    if (stderrLogs[tag].length > 4_000_000) stderrLogs[tag] = stderrLogs[tag].slice(-2_000_000);
  });
  return child;
}
async function waitReady(base) {
  for (let i = 0; i < 200; i++) {
    try {
      const r = await fetch(base + '/login', { redirect: 'manual' });
      if (r.status > 0) return;
    } catch {
      /* not up yet */
    }
    await delay(150);
  }
  throw new Error(`server not ready: ${base}`);
}

/* ---------- HTML/form helpers ---------- */
const decodeHtml = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

function pickForm(html, formMatch) {
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0]);
  return typeof formMatch === 'function' ? forms.find(formMatch) : forms.find((f) => f.includes(formMatch));
}

async function submit(base, route, cookie, formMatch, fields = {}) {
  const page = await fetch(base + route, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
  assert.equal(page.status, 200, `GET ${route} rendered`);
  const html = await page.text();
  const form = pickForm(html, formMatch);
  assert.ok(form, `form not found on ${route} (${String(formMatch)})`);
  const body = new FormData();
  for (const m of form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const tag = m[0];
    const nm = tag.match(/name="([^"]*)"/)?.[1];
    const val = tag.match(/value="([^"]*)"/)?.[1] ?? '';
    if (nm) body.set(decodeHtml(nm), decodeHtml(val));
  }
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return fetch(base + route, { method: 'POST', headers: { cookie, origin: base }, body, redirect: 'manual' });
}

async function withSnap(fn) {
  const before = diskSet();
  const res = await fn();
  const after = diskSet();
  return {
    res,
    added: [...after].filter((n) => !before.has(n)),
    removed: [...before].filter((n) => !after.has(n)),
  };
}

async function login(base, username) {
  const r = await submit(base, '/login', '', 'name="username"', {
    username,
    password: PASSWORD,
    next: '/settings',
  });
  assert.equal(r.status, 303, `login ${username} status`);
  assert.equal(r.headers.get('location'), '/settings', `login ${username} redirect`);
  const raw = r.headers.getSetCookie().find((c) => c.startsWith('sila_session='));
  assert.ok(raw, `session cookie for ${username}`);
  return raw.split(';')[0];
}

const projectFields = {
  tagline: 'ทดสอบ storage cleanup',
  description: 'รายละเอียดสำหรับทดสอบการลบไฟล์อัปโหลด',
  category: 'เครื่องมือ',
  status: 'live',
  gradient: 'g1',
};

let serverA;
let serverB;
let mock;

try {
  /* ================= DB setup ================= */
  await client.connect();
  await q('create role anon; create role authenticated; create role service_role');
  for (const file of ['schema.sql', 'auth-sessions.sql']) {
    await q(await readFile(`supabase/${file}`, 'utf8'));
  }
  // fallbacks for tables missing from older schema snapshots (same as check-auth.mjs)
  await q(`create table if not exists onboarding(user_id text primary key references users on delete cascade, done integer, interests text);
    create table if not exists blocks(blocker_id text, blocked_id text);
    create table if not exists profile_reviews(target_id text, image_url text);
    alter table projects add column if not exists plays integer default 0`);

  const salt = randomBytes(16).toString('hex');
  const hash = salt + ':' + scryptSync(PASSWORD, salt, 64).toString('hex');
  for (const user of ['owner', 'peer', 'deleter', 'act', 'stor']) {
    await q(
      `insert into users(id, username, name, initial, created_at, password_hash, banned, email)
       values ($1, $1, $1, 'Q', '2026-01-01', $2, 0, '')`,
      [user, hash],
    );
  }

  /* ================= servers ================= */
  const dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
  const portA = await freePort();
  const portB = await freePort();
  const baseA = `http://127.0.0.1:${portA}`;
  const baseB = `http://127.0.0.1:${portB}`;
  const mockPort = await freePort();
  const mockBase = `http://127.0.0.1:${mockPort}`;
  mock = makeMockStorage();
  await new Promise((resolve) => mock.server.listen(mockPort, '127.0.0.1', resolve));

  // Build with the local mock URL baked into NEXT_PUBLIC_SUPABASE_URL (inlined at build time).
  console.log(`building test bundle with NEXT_PUBLIC_SUPABASE_URL=${mockBase} ...`);
  execFileSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: mockBase, SUPABASE_URL: mockBase },
    timeout: 600000,
  });

  // Safety gate: confirm the baked storage base in server chunks IS our mock URL, never production.
  const chunkDir = path.join('.next', 'server');
  const files = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) files.push(p);
    }
  };
  walk(chunkDir);
  const chunkWithList = files.find((f) => readFileSync(f, 'utf8').includes('storage/v1/object/list'));
  assert.ok(chunkWithList, 'built chunk containing listStorageObjects');
  const chunkText = readFileSync(chunkWithList, 'utf8');
  assert.ok(chunkText.includes(`"${mockBase}"`), `storage base baked into bundle is ${mockBase} (local mock)`);
  console.log('verified baked storage base URL is the local mock');

  serverA = startApp(portA, {
    SUPABASE_DB_URL: dbUrl,
    DATABASE_URL: dbUrl,
    NEXT_PUBLIC_SUPABASE_URL: '',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    RESEND_API_KEY: '',
    CRON_SECRET: 'qa-cron-a',
    STORAGE_GC_MAX_DELETE: '',
  }, 'A');
  serverB = startApp(portB, {
    SUPABASE_DB_URL: dbUrl,
    DATABASE_URL: dbUrl,
    NEXT_PUBLIC_SUPABASE_URL: mockBase,
    SUPABASE_URL: mockBase,
    SUPABASE_SERVICE_ROLE_KEY: 'qa-service-key',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    RESEND_API_KEY: '',
    CRON_SECRET: 'qa-cron-secret',
    STORAGE_GC_MAX_DELETE: '',
  }, 'B');
  await Promise.all([waitReady(baseA), waitReady(baseB)]);
  console.log('servers ready (A=disk, B=mock storage)');

  /* ================= Server A — server action cleanup (disk) ================= */
  const owner = await login(baseA, 'owner');

  // A1: settings avatar upload -> file on disk + DB
  let r = await submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { avatarFile: png('a1.png') });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/settings?s=photo&saved=profile');
  let ownerRow = await one("select avatar_url, cover_url from users where id='owner'");
  const avatarA = ownerRow.avatar_url;
  assert.match(avatarA, /^\/uploads\/image-[a-z0-9-]+\.png$/);
  assert.ok(exists(avatarA), 'avatar A exists on disk');
  console.log('PASS settings avatar A upload saved (disk + DB)');

  // A2: replace avatar -> old avatar file removed
  let snap = await withSnap(() => submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { avatarFile: png('a2.png') }));
  assert.equal(snap.res.status, 303);
  assert.equal(snap.res.headers.get('location'), '/settings?s=photo&saved=profile');
  ownerRow = await one("select avatar_url, cover_url from users where id='owner'");
  const avatarB = ownerRow.avatar_url;
  assert.notEqual(avatarB, avatarA);
  assert.ok(exists(avatarB), 'avatar B exists on disk');
  assert.ok(!exists(avatarA), 'old avatar A removed after replace');
  assert.deepEqual(snap.removed, [nameOf(avatarA)]);
  console.log('PASS settings avatar replace: old file removed, new kept');

  // A3: avatar ok but cover upload fails -> newly uploaded avatar must be discarded
  snap = await withSnap(() =>
    submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { avatarFile: png('a3.png'), coverFile: badPng() }),
  );
  assert.equal(snap.res.status, 303);
  assert.equal(snap.res.headers.get('location'), '/settings?s=photo&error=avatar');
  ownerRow = await one("select avatar_url, cover_url from users where id='owner'");
  assert.equal(ownerRow.avatar_url, avatarB, 'avatar unchanged after cover failure');
  assert.deepEqual(snap.added, [], 'newly uploaded avatar discarded when cover fails');
  console.log('PASS settings cover failure discards newly uploaded avatar');

  // A4: invalid avatar rejected, no file left
  snap = await withSnap(() => submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { avatarFile: badPng() }));
  assert.equal(snap.res.status, 303);
  assert.equal(snap.res.headers.get('location'), '/settings?s=photo&error=avatar');
  assert.deepEqual(snap.added, []);
  ownerRow = await one("select avatar_url from users where id='owner'");
  assert.equal(ownerRow.avatar_url, avatarB);
  console.log('PASS invalid avatar upload rejected with no leftovers');

  // A5: cover upload + removeCover
  r = await submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { coverFile: png('c1.png') });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/settings?s=photo&saved=profile');
  ownerRow = await one("select avatar_url, cover_url from users where id='owner'");
  const cover1 = ownerRow.cover_url;
  assert.ok(exists(cover1), 'cover exists on disk');
  assert.equal(ownerRow.avatar_url, avatarB, 'avatar unchanged');
  r = await submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { removeCover: 'on' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/settings?s=photo&saved=profile');
  ownerRow = await one("select avatar_url, cover_url from users where id='owner'");
  assert.equal(ownerRow.cover_url, '');
  assert.ok(!exists(cover1), 'removed cover file deleted');
  console.log('PASS settings cover upload + removeCover deletes file');

  // A6: removeAvatar deletes old avatar file
  r = await submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { removeAvatar: 'on' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/settings?s=photo&saved=profile');
  ownerRow = await one("select avatar_url from users where id='owner'");
  assert.equal(ownerRow.avatar_url, '');
  assert.ok(!exists(avatarB), 'removed avatar file deleted');
  console.log('PASS settings removeAvatar deletes file');

  // A7: create project with videoUrl=/uploads/... rejected (plain + query/hash + case variants)
  for (const bad of ['/uploads/image-guard.png', '/uploads/image-guard.png?v=1', '/UPLOADS/image-guard.png']) {
    r = await submit(baseA, '/new', owner, 'name="title"', { ...projectFields, title: 'QA Guard', videoUrl: bad });
    assert.equal(r.status, 200);
    const text = await r.text();
    assert.ok(text.includes('videourl'), `videourl error state for ${bad}`);
    assert.equal(await count("select count(*)::int n from projects where title='QA Guard'"), 0);
  }
  console.log('PASS project create rejects videoUrl /uploads/ (server-side)');

  // A8: cover uploaded then invalid video file -> request rejected & new cover discarded
  snap = await withSnap(() =>
    submit(baseA, '/new', owner, 'name="title"', {
      ...projectFields,
      title: 'QA Bad Video',
      cover: png('badcover.png'),
      video: badMp4(),
    }),
  );
  assert.equal(snap.res.status, 200);
  const badVideoText = await snap.res.text();
  assert.match(badVideoText, /\\?"error\\?":\\?"video\\?"/);
  assert.deepEqual(snap.added, [], 'newly uploaded cover discarded when video rejected');
  assert.equal(await count("select count(*)::int n from projects where title='QA Bad Video'"), 0);
  console.log('PASS project create invalid video discards newly uploaded cover');

  // A9: create project with cover + video -> files saved
  r = await submit(baseA, '/new', owner, 'name="title"', {
    ...projectFields,
    title: 'QA Storage Project',
    cover: png('pcover.png'),
    video: mp4('pvideo.mp4'),
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/p/qa-storage-project');
  let proj = await one("select id, slug, cover_url, video_url from projects where slug='qa-storage-project'");
  assert.ok(proj, 'project row created');
  assert.ok(exists(proj.cover_url), 'project cover exists');
  assert.ok(exists(proj.video_url), 'project video exists');
  console.log('PASS project create saves cover + video files');

  // A10: updateProjectAction rejects videoUrl=/uploads/...
  r = await submit(baseA, `/p/${proj.slug}/edit`, owner, 'name="title"', {
    ...projectFields,
    title: 'QA Storage Project',
    videoUrl: '/uploads/image-hack.png?v=2',
  });
  assert.equal(r.status, 200);
  const editText = await r.text();
  assert.ok(editText.includes('videourl'), 'edit videourl error state');
  let projRow = await one('select video_url, cover_url from projects where id=$1', [proj.id]);
  assert.equal(projRow.video_url, proj.video_url);
  assert.equal(projRow.cover_url, proj.cover_url);
  console.log('PASS project update rejects videoUrl /uploads/ (server-side)');

  // A11: replace cover -> old cover deleted, video kept
  r = await submit(baseA, `/p/${proj.slug}/edit`, owner, 'name="title"', {
    ...projectFields,
    title: 'QA Storage Project',
    cover: png('newcover.png'),
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), `/p/${proj.slug}`);
  const proj2 = await one('select cover_url, video_url from projects where id=$1', [proj.id]);
  assert.notEqual(proj2.cover_url, proj.cover_url);
  assert.ok(exists(proj2.cover_url), 'new cover exists');
  assert.ok(!exists(proj.cover_url), 'old cover removed after replace');
  assert.equal(proj2.video_url, proj.video_url, 'video untouched');
  console.log('PASS project edit replace cover deletes old cover');

  // A12: delete project removes cover + video + gallery files
  const galleryName = `image-gallery-${randomBytes(6).toString('hex')}.png`;
  await writeFile(path.join(uploadsDir, galleryName), PNG);
  await q('update projects set gallery=$1 where id=$2', [JSON.stringify([`/uploads/${galleryName}`]), proj.id]);
  r = await submit(baseA, `/p/${proj.slug}`, owner, 'name="password"', { slug: proj.slug, password: PASSWORD });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/u/owner');
  assert.equal(await count('select count(*)::int n from projects where id=$1', [proj.id]), 0);
  assert.ok(!exists(proj2.cover_url), 'project cover deleted');
  assert.ok(!exists(proj2.video_url), 'project video deleted');
  assert.ok(!exists(`/uploads/${galleryName}`), 'project gallery file deleted');
  console.log('PASS delete project removes cover, video and gallery files');

  // A13: shared file across two profile_reviews rows
  r = await submit(baseA, '/u/peer?tab=credit', owner, 'name="image"', {
    username: 'peer',
    body: 'QA credit one',
    image: png('credit.png'),
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/u/peer?tab=credit');
  const post1 = await one("select id, image_url from profile_reviews where body='QA credit one'");
  assert.ok(post1?.image_url, 'profile post image saved');
  const shared = post1.image_url;
  assert.ok(exists(shared));
  await q(
    `insert into profile_reviews (id, target_id, author_id, stars, body, image_url, created_at)
     values ('shared2', 'peer', 'owner', 5, 'QA credit two', $1, '2026-01-01')`,
    [shared],
  );
  r = await submit(baseA, '/u/peer?tab=credit', owner, (f) => f.includes('name="id"') && f.includes(`value="${post1.id}"`), {});
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/u/peer?tab=credit');
  assert.equal(await count('select count(*)::int n from profile_reviews where id=$1', [post1.id]), 0);
  assert.equal(await count("select count(*)::int n from profile_reviews where id='shared2'"), 1);
  assert.ok(exists(shared), 'shared file must remain while second row references it');
  r = await submit(baseA, '/u/peer?tab=credit', owner, (f) => f.includes('name="id"') && f.includes('value="shared2"'), {});
  assert.equal(r.status, 303);
  assert.equal(await count("select count(*)::int n from profile_reviews where id='shared2'"), 0);
  assert.ok(!exists(shared), 'file deleted after last reference removed');
  console.log('PASS shared file between two rows: first delete keeps file, second delete removes it');

  // A14: profile post insert failure -> uploaded image discarded
  await q(`create or replace function qa_fail() returns trigger language plpgsql as $$ begin raise exception 'qa fail'; end $$`);
  await q(`create trigger qa_fail_review before insert on profile_reviews for each row
    when (new.body = 'QA_ROLLBACK') execute function qa_fail()`);
  snap = await withSnap(() =>
    submit(baseA, '/u/peer?tab=credit', owner, 'name="image"', {
      username: 'peer',
      body: 'QA_ROLLBACK',
      image: png('rbpost.png'),
    }),
  );
  assert.ok(snap.res.status >= 400, `insert failure status ${snap.res.status}`);
  assert.deepEqual(snap.added, [], 'uploaded image discarded after insert failure');
  assert.equal(await count("select count(*)::int n from profile_reviews where body='QA_ROLLBACK'"), 0);
  await q('drop trigger qa_fail_review on profile_reviews');
  console.log('PASS profile post insert failure discards uploaded image');

  // A15: project insert failure -> uploaded cover + video discarded
  await q(`create trigger qa_fail_project before insert on projects for each row
    when (new.title = 'QA_ROLLBACK_PROJECT') execute function qa_fail()`);
  snap = await withSnap(() =>
    submit(baseA, '/new', owner, 'name="title"', {
      ...projectFields,
      title: 'QA_ROLLBACK_PROJECT',
      cover: png('rbcover.png'),
      video: mp4('rbvideo.mp4'),
    }),
  );
  assert.ok(snap.res.status >= 400, `project insert failure status ${snap.res.status}`);
  assert.deepEqual(snap.added, [], 'uploaded cover+video discarded after insert failure');
  assert.equal(await count("select count(*)::int n from projects where title='QA_ROLLBACK_PROJECT'"), 0);
  await q('drop trigger qa_fail_project on projects');
  console.log('PASS project insert failure discards uploaded cover + video');

  // A16: settings DB update failure -> uploaded avatar discarded
  await q(`create trigger qa_fail_user before update on users for each row
    when (new.name = 'QA_ROLLBACK_USER') execute function qa_fail()`);
  snap = await withSnap(() =>
    submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', {
      name: 'QA_ROLLBACK_USER',
      avatarFile: png('rbavatar.png'),
    }),
  );
  assert.ok(snap.res.status >= 400, `user update failure status ${snap.res.status}`);
  assert.deepEqual(snap.added, [], 'uploaded avatar discarded after update failure');
  let ownerAfterFail = await one("select name, avatar_url from users where id='owner'");
  assert.equal(ownerAfterFail.name, 'owner');
  assert.equal(ownerAfterFail.avatar_url, '');
  await q('drop trigger qa_fail_user on users');
  console.log('PASS settings save failure discards newly uploaded avatar');

  // A17: fail-closed reference check — broken gallery JSON in ANY row blocks deletion
  await q(
    `insert into projects (id, slug, author_id, title, tagline, category, published_at, updated_at, gallery)
     values ('broken', 'qa-broken-gallery', 'peer', 'Broken', 't', 'c', '2026-01-01', '2026-01-01', 'not-json')`,
  );
  r = await submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { avatarFile: png('i.png') });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/settings?s=photo&saved=profile');
  const avatarI = (await one("select avatar_url from users where id='owner'")).avatar_url;
  assert.ok(exists(avatarI), 'avatar I saved');
  snap = await withSnap(() =>
    submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { avatarFile: png('j.png') }),
  );
  assert.equal(snap.res.status, 303);
  const avatarJ = (await one("select avatar_url from users where id='owner'")).avatar_url;
  assert.notEqual(avatarJ, avatarI);
  assert.ok(exists(avatarJ), 'avatar J saved');
  assert.ok(exists(avatarI), 'old avatar kept: ref check failed closed on broken gallery');
  await q("update projects set gallery='[]' where id='broken'");
  r = await submit(baseA, '/settings?s=photo', owner, 'name="avatarFile"', { avatarFile: png('k.png') });
  assert.equal(r.status, 303);
  const avatarK = (await one("select avatar_url from users where id='owner'")).avatar_url;
  assert.ok(exists(avatarK));
  assert.ok(!exists(avatarJ), 'old avatar deleted once gallery is valid again');
  assert.ok(
    stderrLogs.A.includes('isUploadReferenced: ref check failed — treating as referenced'),
    'isUploadReferenced catch logged console.error',
  );
  console.log('PASS broken gallery JSON makes ref check fail closed (no deletion) + console.error logged');

  // A18: delete account removes avatar, cover, project files, gallery and profile-review images
  const deleter = await login(baseA, 'deleter');
  r = await submit(baseA, '/settings?s=photo', deleter, 'name="avatarFile"', {
    avatarFile: png('dav.png'),
    coverFile: png('dcov.png'),
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/settings?s=photo&saved=profile');
  const delUser = await one("select avatar_url, cover_url from users where id='deleter'");
  assert.ok(exists(delUser.avatar_url) && exists(delUser.cover_url));
  r = await submit(baseA, '/new', deleter, 'name="title"', {
    ...projectFields,
    title: 'QA Delete Me',
    cover: png('dpcover.png'),
    video: mp4('dpvideo.mp4'),
  });
  assert.equal(r.status, 303);
  const delProj = await one("select id, cover_url, video_url from projects where slug='qa-delete-me'");
  assert.ok(delProj, 'deleter project created');
  assert.ok(exists(delProj.cover_url) && exists(delProj.video_url));
  const delGallery = `image-delgal-${randomBytes(6).toString('hex')}.png`;
  await writeFile(path.join(uploadsDir, delGallery), PNG);
  await q('update projects set gallery=$1 where id=$2', [JSON.stringify([`/uploads/${delGallery}`]), delProj.id]);
  // deleter posts a review with image on owner's profile (author_id = deleter)
  r = await submit(baseA, '/u/owner?tab=credit', deleter, 'name="image"', {
    username: 'owner',
    body: 'QA deleter review',
    image: png('dreview.png'),
  });
  assert.equal(r.status, 303);
  const delReview = await one("select id, image_url from profile_reviews where body='QA deleter review'");
  assert.ok(delReview?.image_url && exists(delReview.image_url));
  // owner posts a review with image on deleter's profile (target_id = deleter)
  r = await submit(baseA, '/u/deleter?tab=credit', owner, 'name="image"', {
    username: 'deleter',
    body: 'QA review on deleter',
    image: png('dreview2.png'),
  });
  assert.equal(r.status, 303);
  const targetReview = await one("select id, image_url from profile_reviews where body='QA review on deleter'");
  assert.ok(targetReview?.image_url && exists(targetReview.image_url));
  // delete the account
  r = await submit(baseA, '/settings?s=danger', deleter, 'class="danger-form"', {
    confirm: 'deleter',
    password: PASSWORD,
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/');
  assert.equal(await count("select count(*)::int n from users where id='deleter'"), 0);
  assert.equal(await count("select count(*)::int n from projects where author_id='deleter'"), 0);
  assert.equal(await count("select count(*)::int n from profile_reviews where author_id='deleter' or target_id='deleter'"), 0);
  for (const [label, url] of [
    ['avatar', delUser.avatar_url],
    ['cover', delUser.cover_url],
    ['project cover', delProj.cover_url],
    ['project video', delProj.video_url],
    ['project gallery', `/uploads/${delGallery}`],
    ['review by deleter', delReview.image_url],
    ['review on deleter', targetReview.image_url],
  ]) {
    assert.ok(!exists(url), `delete account removes ${label} (${url})`);
  }
  assert.ok(exists(avatarK), 'other users files untouched');
  console.log('PASS delete account removes all own uploads (avatar, cover, project, gallery, reviews)');

  // A19: cron route on server without storage → 503; auth required
  r = await fetch(baseA + '/api/cron/storage-gc');
  assert.equal(r.status, 401);
  r = await fetch(baseA + '/api/cron/storage-gc', { headers: { authorization: 'Bearer qa-cron-a' } });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, 'storage not configured');
  assert.ok(stderrLogs.A.includes('storage-gc abort: storage not configured'), '503 abort logged console.error');
  assert.ok(stderrLogs.A.includes('storage-gc abort: unauthorized'), '401 abort logged console.error');
  console.log('PASS storage-gc requires cron auth and 503 when storage unconfigured (+ console.error on abort)');

  /* ================= Server B — mock storage + cron route ================= */
  const OLD = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const h = randomBytes(4).toString('hex');
  const refFiles = {
    avatar: `image-avatar-${h}.png`,
    cover: `image-cover-${h}.png`,
    projectCover: `image-pcover-${h}.png`,
    projectVideo: `video-pvideo-${h}.mp4`,
    gallery: `image-gallery-${h}.png`,
    review: `image-review-${h}.png`,
  };
  const orphanImg = `image-orphan-${h}.png`;
  const orphanVid = `video-orphan-${h}.mp4`;
  const freshFile = `image-fresh-${h}.png`;
  const badTimeFile = `image-badtime-${h}.png`;
  const staticFile = `static-banner-${h}.png`;
  const put = (name, createdAt = OLD, size = 32) => {
    mock.state.objects.set(name, { data: Buffer.alloc(size), created_at: createdAt });
  };
  for (const n of Object.values(refFiles)) put(n);
  put(orphanImg);
  put(orphanVid);
  put(freshFile, new Date().toISOString());
  put(badTimeFile, '');
  put(staticFile);
  await q("update users set avatar_url=$1, cover_url=$2 where id='stor'", [
    `/uploads/${refFiles.avatar}`,
    `/uploads/${refFiles.cover}`,
  ]);
  await q(
    `insert into projects (id, slug, author_id, title, tagline, category, published_at, updated_at, cover_url, video_url, gallery)
     values ('storproj', 'qa-stor-refs', 'stor', 'Stor Refs', 't', 'c', '2026-01-01', '2026-01-01', $1, $2, $3)`,
    [`/uploads/${refFiles.projectCover}`, `/uploads/${refFiles.projectVideo}`, JSON.stringify([`/uploads/${refFiles.gallery}`])],
  );
  await q(
    `insert into profile_reviews (id, target_id, author_id, stars, body, image_url, created_at)
     values ('storrev', 'peer', 'stor', 5, 'stor ref', $1, '2026-01-01')`,
    [`/uploads/${refFiles.review}`],
  );
  const totalObjects = mock.state.objects.size;
  assert.equal(totalObjects, 11);
  const auth = { authorization: 'Bearer qa-cron-secret' };

  // B1: auth
  r = await fetch(baseB + '/api/cron/storage-gc');
  assert.equal(r.status, 401);
  r = await fetch(baseB + '/api/cron/storage-gc', { headers: { authorization: 'Bearer wrong' } });
  assert.equal(r.status, 401);
  console.log('PASS storage-gc rejects missing/wrong bearer');

  // independent DB reference set (test-side implementation of the 6 columns)
  const referencedInDb = async () => {
    const names = new Set();
    const add = (v) => {
      if (typeof v === 'string' && v.startsWith('/uploads/')) names.add(v.slice('/uploads/'.length));
    };
    for (const u of (await q('select avatar_url, cover_url from users')).rows) {
      add(u.avatar_url);
      add(u.cover_url);
    }
    for (const p of (await q('select cover_url, video_url, gallery from projects')).rows) {
      add(p.cover_url);
      add(p.video_url);
      for (const g of JSON.parse(p.gallery || '[]')) add(g);
    }
    for (const rv of (await q('select image_url from profile_reviews')).rows) add(rv.image_url);
    return names;
  };
  const expectedRefs = await referencedInDb();
  for (const n of Object.values(refFiles)) assert.ok(expectedRefs.has(n), `seed ref present: ${n}`);

  // B2: dry-run (default) — no deletes
  r = await fetch(baseB + '/api/cron/storage-gc', { headers: auth });
  if (r.status !== 200) console.log('dry-run response:', r.status, await r.clone().text());
  assert.equal(r.status, 200, 'dry-run status');
  const dry = await r.json();
  assert.equal(dry.mode, 'dry-run');
  assert.equal(dry.listed, 11);
  assert.equal(dry.referenced, expectedRefs.size, 'referenced count matches DB refs across 6 columns');
  assert.equal(dry.candidates, 2);
  assert.deepEqual(dry.candidateNames.slice().sort(), [orphanImg, orphanVid].sort());
  assert.equal(dry.skippedNew, 2, 'fresh file + invalid created_at skipped');
  assert.equal(dry.cap, 25);
  assert.equal(mock.state.deletes.length, 0, 'dry-run does not delete');
  for (const n of Object.values(refFiles)) {
    assert.ok(!dry.candidateNames.includes(n), `referenced file must not be candidate: ${n}`);
  }
  console.log('PASS storage-gc dry-run lists only old unreferenced image-/video- orphans (6 columns protected)');

  // B3: pagination (2 pages = 116 objects) + cap abort (107 candidates > 25)
  const bulk = [];
  for (let i = 0; i < 105; i++) {
    const n = `video-bulk-${String(i).padStart(3, '0')}-${h}.mp4`;
    bulk.push(n);
    put(n);
  }
  const listCallsBefore = mock.state.listCalls;
  r = await fetch(baseB + '/api/cron/storage-gc?apply=1', { headers: auth });
  assert.equal(r.status, 409);
  const capBody = await r.json();
  assert.match(capBody.error, /exceed cap/);
  assert.equal(capBody.listed, 116, 'list paginated through second page');
  assert.equal(capBody.candidates, 107);
  assert.equal(capBody.cap, 25);
  assert.ok(Array.isArray(capBody.candidateNames), 'cap abort returns candidateNames array');
  assert.equal(capBody.candidateNames.length, 107, 'candidateNames length matches count on cap abort');
  assert.ok(capBody.candidateNames.includes(orphanImg) && capBody.candidateNames.includes(orphanVid));
  assert.ok(bulk.every((n) => capBody.candidateNames.includes(n)), 'all bulk candidates included in candidateNames');
  assert.ok(!capBody.candidateNames.includes(freshFile), 'fresh file not in candidateNames');
  assert.ok(mock.state.listCalls - listCallsBefore >= 2, 'list called more than one page');
  assert.equal(mock.state.deletes.length, 0, 'cap abort deletes nothing');
  for (const n of bulk) mock.state.objects.delete(n);
  // after removing bulk (now 2 candidates <= cap 25) back to dry-run works; confirm candidateNames on normal 409 paths too
  await q("update projects set gallery='not-json' where id='storproj'");
  r = await fetch(baseB + '/api/cron/storage-gc', { headers: auth });
  assert.equal(r.status, 500, 'scan abort status');
  await q("update projects set gallery=$1 where id='storproj'", [JSON.stringify([`/uploads/${refFiles.gallery}`])]);
  assert.equal(mock.state.deletes.length, 0);
  console.log('PASS storage-gc paginates bucket and aborts with candidateNames when candidates exceed cap (0 deleted)');

  // B4: list failure aborts immediately
  mock.state.failList = true;
  r = await fetch(baseB + '/api/cron/storage-gc', { headers: auth });
  assert.equal(r.status, 500);
  assert.equal((await r.json()).error, 'list failed');
  mock.state.failList = false;
  assert.equal(mock.state.deletes.length, 0);
  console.log('PASS storage-gc aborts on bucket list failure');

  // B5: reference scan failure (bad gallery JSON) aborts
  await q("update projects set gallery='not-json' where id='storproj'");
  r = await fetch(baseB + '/api/cron/storage-gc', { headers: auth });
  assert.equal(r.status, 500);
  assert.equal((await r.json()).error, 'reference scan failed');
  assert.equal(mock.state.deletes.length, 0);
  await q("update projects set gallery=$1 where id='storproj'", [JSON.stringify([`/uploads/${refFiles.gallery}`])]);
  console.log('PASS storage-gc aborts on reference scan/parse failure');

  // B6: apply deletes exactly the two orphans, verified by re-list
  r = await fetch(baseB + '/api/cron/storage-gc?apply=1', { headers: auth });
  assert.equal(r.status, 200);
  const applied = await r.json();
  assert.equal(applied.mode, 'apply');
  assert.equal(applied.deleted, 2);
  assert.deepEqual(applied.deletedNames.slice().sort(), [orphanImg, orphanVid].sort());
  assert.deepEqual(applied.skipped, []);
  assert.deepEqual(applied.remaining, []);
  assert.deepEqual(mock.state.deletes.slice().sort(), [orphanImg, orphanVid].sort());
  assert.equal(mock.state.objects.has(orphanImg), false);
  assert.equal(mock.state.objects.has(orphanVid), false);
  for (const n of Object.values(refFiles)) assert.equal(mock.state.objects.has(n), true, `ref kept: ${n}`);
  assert.equal(mock.state.objects.has(freshFile), true, 'fresh file kept');
  assert.equal(mock.state.objects.has(badTimeFile), true, 'missing timestamp skipped');
  assert.equal(mock.state.objects.has(staticFile), true, 'non image-/video- prefix untouched');
  console.log('PASS storage-gc apply deletes only eligible orphans and verifies by re-list');

  // B7: storage-backed server actions (mock storage)
  const act = await login(baseB, 'act');
  r = await submit(baseB, '/settings?s=photo', act, 'name="avatarFile"', { avatarFile: png('b1.png') });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/settings?s=photo&saved=profile');
  let actRow = await one("select avatar_url from users where id='act'");
  const av1 = nameOf(actRow.avatar_url);
  assert.ok(mock.state.objects.has(av1), 'avatar uploaded to mock storage');
  assert.ok(exists(actRow.avatar_url), 'avatar mirrored on disk');
  r = await submit(baseB, '/settings?s=photo', act, 'name="avatarFile"', { avatarFile: png('b2.png') });
  assert.equal(r.status, 303);
  actRow = await one("select avatar_url from users where id='act'");
  const av2 = nameOf(actRow.avatar_url);
  assert.notEqual(av2, av1);
  assert.ok(mock.state.objects.has(av2));
  assert.equal(mock.state.objects.has(av1), false, 'old avatar deleted from storage');
  assert.ok(mock.state.deletes.includes(av1));
  assert.ok(!exists(`/uploads/${av1}`), 'old avatar disk mirror removed');
  r = await submit(baseB, '/new', act, 'name="title"', {
    ...projectFields,
    title: 'QA Act Project',
    cover: png('bcover.png'),
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/p/qa-act-project');
  const actProj = await one("select id, cover_url from projects where slug='qa-act-project'");
  const bcover = nameOf(actProj.cover_url);
  assert.ok(mock.state.objects.has(bcover), 'project cover uploaded to storage');
  r = await submit(baseB, '/p/qa-act-project', act, 'name="password"', {
    slug: 'qa-act-project',
    password: PASSWORD,
  });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/u/act');
  assert.equal(mock.state.objects.has(bcover), false, 'project cover deleted from storage');
  assert.ok(mock.state.deletes.includes(bcover));
  for (const n of Object.values(refFiles)) assert.equal(mock.state.objects.has(n), true, 'referenced seed kept');
  console.log('PASS storage-backed settings/project actions delete old files from Storage');

  // B8: referenced = 0 -> abort (never wipe the bucket when scan sees nothing)
  await q("update users set avatar_url='', cover_url=''");
  await q("update projects set cover_url='', video_url='', gallery='[]'");
  await q("delete from profile_reviews where image_url <> ''");
  const deletesBefore = mock.state.deletes.length;
  r = await fetch(baseB + '/api/cron/storage-gc?apply=1', { headers: auth });
  assert.equal(r.status, 409);
  const zero = await r.json();
  assert.match(zero.error, /no referenced uploads/);
  assert.equal(mock.state.deletes.length, deletesBefore, 'referenced=0 abort deletes nothing');
  // Verify console.error fired for every server B abort path
  for (const marker of [
    'storage-gc abort: unauthorized',
    'storage-gc abort: list bucket failed',
    'storage-gc abort: reference scan/parse failed',
    'storage-gc abort: candidates exceed cap',
    'storage-gc abort: referenced=0',
  ]) {
    assert.ok(stderrLogs.B.includes(marker), `expected console.error log on server B: ${marker}`);
  }
  console.log('PASS storage-gc aborts when zero references are found');
  console.log('PASS storage-gc console.error logged on all abort paths (401, list fail, scan fail, cap, referenced=0)');

  console.log('\nALL STORAGE CLEANUP CHECKS PASSED');
} finally {
  try {
    await client.end();
  } catch {
    /* already closed */
  }
  for (const child of [serverA, serverB]) {
    try {
      child?.kill();
    } catch {
      /* ignore */
    }
  }
  try {
    await new Promise((resolve) => mock?.server.close(resolve));
  } catch {
    /* ignore */
  }
  await cluster.stop().catch(() => {});
  // Restore a normal build (baked .env URL) for subsequent QA runs
  try {
    console.log('restoring normal build (.env storage URL) ...');
    execFileSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: process.env,
      timeout: 600000,
    });
  } catch (err) {
    console.error('WARNING: failed to restore normal build — run `npm run build` manually.', err && err.message);
  }
  try {
    if (existsSync(uploadsDir)) {
      for (const n of readdirSync(uploadsDir)) {
        if (!beforeUploads.has(n)) await unlink(path.join(uploadsDir, n));
      }
      if (!hadUploadsDir && readdirSync(uploadsDir).length === 0) {
        await rmdir(uploadsDir);
        await rmdir(path.dirname(uploadsDir)).catch(() => {});
      }
    }
  } catch {
    /* best-effort cleanup */
  }
}
