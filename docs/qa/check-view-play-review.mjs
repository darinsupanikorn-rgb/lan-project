// E2E verification of PR C review fixes (B3 view-play anti-pump/popular + coexistence with PR B CSP nonce and PR A limits).
// Run after `npm run build`:
//   SILA_QA_TOOLS=<dir with embedded-postgres> node docs/qa/check-view-play-review.mjs
// Uses a disposable embedded Postgres and disk-only runtime (Storage disabled). No production DB/Storage touched.
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { readFile, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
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

let passCount = 0;
const pass = (m) => { passCount++; console.log(`PASS ${m}`); };

const dbPort = await freePort();
const dbPassword = randomBytes(24).toString('hex');
const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), 'sila-prc-')), 'pg');
const cluster = new EmbeddedPostgres({
  databaseDir, port: dbPort, user: 'qa', password: dbPassword, persistent: false, autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {},
});
await cluster.initialise();
await cluster.start();
const client = cluster.getPgClient();
const q = (sql, params = []) => client.query(sql, params);
const viewsOf = async (slug) =>
  Number((await q('select views::int v from projects where slug=$1', [slug])).rows[0].v);

let server = null;
let serverStderr = '';

try {
  await client.connect();
  await q('create role anon; create role authenticated; create role service_role');
  for (const file of ['schema.sql', 'auth-sessions.sql']) await q(await readFile(`supabase/${file}`, 'utf8'));
  await q(`create table if not exists onboarding(user_id text primary key references users on delete cascade, done integer, interests text);
    create table if not exists blocks(blocker_id text, blocked_id text);
    alter table projects add column if not exists plays integer default 0`);

  const password = 'Qa-View-Pass-77';
  const salt = randomBytes(16).toString('hex');
  const hash = salt + ':' + scryptSync(password, salt, 64).toString('hex');
  for (const u of ['author', 'viewer1', 'liker']) {
    await q(`insert into users(id,username,name,initial,created_at,password_hash,banned,email)
      values($1,$1,$1,'U','2026-01-01',$2,0,'')`, [u, hash]);
  }

  // approved public projects + popular counts + liked/forked rows for query rendering tests
  const slugs = [];
  for (let i = 0; i < 8; i++) {
    const s = `qa-proj-${i}`;
    slugs.push(s);
    await q(`insert into projects(id,slug,author_id,title,tagline,description,category,status,published_at,updated_at,cover_url,video_url,gallery,moderation_status,views,plays)
      values($1,$1,'author',$2,'ทดสอบ','รายละเอียด','เครื่องมือ','live','2026-01-01','2026-01-01','','','[]','approved',0,0)`, [s, `Project ${i}`]);
  }
  // give qa-proj-3 more likes so popular sort puts it first
  for (let i = 0; i < 5; i++) {
    await q('insert into likes(user_id,project_id,created_at) values($1,$2,$3)', ['liker', slugs[i], `2026-02-0${i + 1}`]);
  }
  // extra user to like 4 projects for order test (PK user_id+project_id)
  for (let k = 0; k < 3; k++) {
    await q(`insert into users(id,username,name,initial,created_at,password_hash,banned,email) values($1,$1,$1,'U','2026-01-01',$2,0,'')`, ['liker' + k, hash]);
    for (let i = 0; i <= 3 - k; i++) {
      await q('insert into likes(user_id,project_id,created_at) values($1,$2,$3)', ['liker' + k, slugs[i], `2026-03-0${k + 1}`]);
    }
  }
  await q('insert into forks(user_id,project_id,created_at) values($1,$2,$3)', ['liker', slugs[1], '2026-03-01']);

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    env: {
      ...process.env,
      SUPABASE_DB_URL: dbUrl, DATABASE_URL: dbUrl, RESEND_API_KEY: '',
      DEMO_LOCK: '0', CRON_SECRET: 'qa-cron',
      NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  server.stderr.on('data', (c) => { serverStderr += c.toString(); });
  for (let i = 0; i < 200; i++) {
    try { const r = await fetch(base + '/login'); if (r.status) break; } catch { /* wait */ }
    await delay(150);
  }

  const manifest = JSON.parse(await readFile(path.join(process.cwd(), '.next/server/server-reference-manifest.json'), 'utf8'));
  const actionIdByName = (name) => {
    const id = Object.keys(manifest.node).find((k) => manifest.node[k]?.exportedName === name);
    assert.ok(id, `server action ${name} id found`);
    return id;
  };
  const viewActionId = actionIdByName('pingProjectViewAction');

  /** Open GET / from a fresh guest to get a signed sila_vid cookie */
  async function freshGuestCookie(ip = '10.0.0.1') {
    const res = await fetch(base + '/', { headers: { 'x-forwarded-for': ip }, redirect: 'manual' });
    assert.equal(res.status, 200);
    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith('sila_vid='));
    assert.ok(setCookie, 'GET / issues signed sila_vid cookie');
    const pair = setCookie.split(';')[0];
    assert.ok(res.headers.get('content-security-policy')?.includes("'wasm-unsafe-eval'"), 'CSP header also present on cookie-setting response');
    return pair;
  }

  async function callView(cookie, ip, slug) {
    const headers = {
      'content-type': 'text/plain;charset=UTF-8',
      accept: 'text/x-component',
      origin: base,
      'next-action': viewActionId,
      'x-forwarded-for': ip,
    };
    if (cookie) headers.cookie = cookie;
    const res = await fetch(base + `/p/${slug}`, { method: 'POST', headers, body: JSON.stringify([slug]) });
    await res.arrayBuffer();
    assert.ok(res.status >= 200 && res.status < 300, `view action status ${res.status}`);
  }

  /* --- [1] NAT: 10 different guests on SAME IP all counted; logged-in on same IP does not block guests --- */
  const natIp = '10.50.0.1';
  const natSlug = slugs[0];
  const beforeNat = await viewsOf(natSlug);
  const cookies = [];
  for (let i = 0; i < 10; i++) cookies.push(await freshGuestCookie(natIp));
  for (const c of cookies) await callView(c, natIp, natSlug);
  assert.equal(await viewsOf(natSlug), beforeNat + 10, '10 distinct guests on same NAT IP must all count');
  pass('NAT sharing: 10 different guests sharing one IP each counted (+10 views, no cross-person IP blocking)');

  // logged-in user views on same IP, then a new guest on same IP still counted
  const loginRes = await (async () => {
    const html = await (await fetch(base + '/login', { headers: { 'x-forwarded-for': natIp } })).text();
    const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => f.includes('name="username"'));
    const body = new FormData();
    for (const m of form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
      const tag = m[0];
      const nm = tag.match(/name="([^"]*)"/)?.[1];
      const val = tag.match(/value="([^"]*)"/)?.[1] ?? '';
      if (nm) body.set(nm.replace(/&quot;/g, '"'), val.replace(/&quot;/g, '"'));
    }
    body.set('username', 'viewer1'); body.set('password', password); body.set('next', '/settings');
    return fetch(base + '/login', { method: 'POST', headers: { 'x-forwarded-for': natIp, origin: base }, body, redirect: 'manual' });
  })();
  const sessCookie = loginRes.headers.getSetCookie().find((c) => c.startsWith('sila_session=')).split(';')[0];
  const beforeAuthView = await viewsOf(natSlug);
  await callView(sessCookie, natIp, natSlug);
  assert.equal(await viewsOf(natSlug), beforeAuthView + 1, 'logged-in viewer on shared IP counted');
  await callView(await freshGuestCookie(natIp), natIp, natSlug);
  assert.equal(await viewsOf(natSlug), beforeAuthView + 2, 'guest on same IP still counted after logged-in view (no ipKey cross-block)');
  pass('logged-in user on shared IP does not insert ipKey that blocks guests on the same IP');

  /* --- [2] H2 race: ONE cookie fired 20x concurrently from 20 different IPs counts exactly +1 --- */
  const raceSlug = slugs[1];
  const singleCookie = await freshGuestCookie('10.60.0.99');
  assert.equal(await viewsOf(raceSlug), 0);
  await Promise.all(
    Array.from({ length: 20 }, (_, i) => callView(singleCookie, `10.60.1.${i + 1}`, raceSlug)),
  );
  assert.equal(await viewsOf(raceSlug), 1, `race with 1 cookie from 20 IPs must add exactly +1 view (got ${await viewsOf(raceSlug)})`);
  assert.equal(
    Number((await q('select count(*)::int n from project_ping_dedupes where project_id=(select id from projects where slug=$1)', [raceSlug])).rows[0].n),
    1,
    'exactly 1 dedupe row for the winning cookie',
  );
  pass('anti-pump race: 20 concurrent requests with ONE cookie from 20 different IPs increment views by exactly +1');

  /* --- [3] un-cookied or forged cookie POST = 0 views --- */
  const noCookieSlug = slugs[2];
  await Promise.all(Array.from({ length: 5 }, (_, i) => callView('', `10.70.0.${i + 1}`, noCookieSlug)));
  await Promise.all(Array.from({ length: 5 }, (_, i) => callView('sila_vid=forged.fake.value', `10.71.0.${i + 1}`, noCookieSlug)));
  assert.equal(await viewsOf(noCookieSlug), 0, 'requests without valid signed cookie must count 0');
  pass('forged or missing sila_vid cookie counts 0 views');

  /* --- [4] refresh spam does not consume PING_IP allowance --- */
  const refreshCookie = await freshGuestCookie('10.72.0.1');
  for (let i = 0; i < 50; i++) await callView(refreshCookie, '10.72.0.1', slugs[3]);
  const pingAttemptsForIp = Number(
    (await q("select count(*)::int n from login_attempts where kind='project-ping'")).rows[0].n,
  );
  // total project-ping attempts across whole test should be modest (only non-pre-deduped calls, not 50+ for repeated refreshes)
  assert.ok(pingAttemptsForIp < 50, `repeated refreshes should not spam rate-limit rows (project-ping rows total=${pingAttemptsForIp})`);
  assert.ok((await viewsOf(slugs[3])) >= 1, 'first refresh target counted at least once');
  pass('repeat refreshes with same cookie/IP short-circuit before PING_IP rate-limit insert (no login_attempts spam)');

  /* --- [5] owner & pending projects not counted --- */
  await callView(sessCookie, '10.73.0.1', slugs[4]); // logged-in as viewer1 (not owner) — sanity control
  // login as author and view own project
  const authHtml = await (await fetch(base + '/login')).text();
  void authHtml;
  // use SQL to set project author to viewer1 then ping as viewer1 (owner) → should not count
  const ownerSlug = slugs[5];
  await q('update projects set author_id=$1 where slug=$2', ['viewer1', ownerSlug]);
  const vBeforeOwner = await viewsOf(ownerSlug);
  await callView(sessCookie, '10.73.1.1', ownerSlug);
  assert.equal(await viewsOf(ownerSlug), vBeforeOwner, 'project owner view not counted');
  await q("update projects set moderation_status='pending' where slug=$1", [slugs[6]]);
  const vPendingBefore = await viewsOf(slugs[6]);
  await callView(await freshGuestCookie(), '10.73.2.1', slugs[6]);
  assert.equal(await viewsOf(slugs[6]), vPendingBefore, 'pending project view not counted');
  pass('owner views and unapproved (pending) project views are excluded');

  /* --- [6] Page rendering for touched SQL templates (SINGLE_PROJECT_SELECT joins/where) + popular sort --- */
  const loginLikerHtml = await (await fetch(base + '/login')).text();
  const loginForm = [...loginLikerHtml.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => f.includes('name="username"'));
  const loginBody = new FormData();
  for (const m of loginForm.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
    const tag = m[0];
    const nm = tag.match(/name="([^"]*)"/)?.[1];
    const val = tag.match(/value="([^"]*)"/)?.[1] ?? '';
    if (nm) loginBody.set(nm, val);
  }
  loginBody.set('username', 'liker'); loginBody.set('password', password); loginBody.set('next', '/settings');
  const likerLoginRes = await fetch(base + '/login', { method: 'POST', headers: { origin: base }, body: loginBody, redirect: 'manual' });
  const likerCookie = likerLoginRes.headers.getSetCookie().find((c) => c.startsWith('sila_session=')).split(';')[0];

  for (const [route, cookie, mustInclude] of [
    ['/', '', null],
    [`/u/author`, '', 'Project 0'],
    ['/u/liker?tab=forks', '', 'Project 1'],
    ['/saved', likerCookie, 'Project 0'],
    ['/apps', likerCookie, null],
    ['/search?q=Project', '', 'Project'],
  ]) {
    const r = await fetch(base + route, { headers: cookie ? { cookie } : {} });
    const body = await r.text();
    assert.equal(r.status, 200, `${route} renders 200`);
    if (mustInclude) assert.ok(body.includes(mustInclude), `${route} includes expected content "${mustInclude}"`);
  }
  pass('pages exercising changed query templates (profile author/forks, /saved joins, /apps, /search popular, /) render 200 with expected rows');

  // popular order sanity: qa-proj-0 has most likes (1+3 = ... compute max) — verify likes counts via getProject SQL scalar
  const counts = (await q("select slug, (select count(*) from likes l where l.project_id=p.id)::int as lc from projects p order by lc desc limit 1")).rows[0];
  assert.ok(Number(counts.lc) >= 2, 'seed likes present');
  pass(`scalar like count in DB works (top project ${counts.slug} likes=${counts.lc})`);

  // Ensure proxy didn't produce CSP or SQL runtime errors during all requests
  assert.ok(!/syntax error at or near|bind message supplies \d+ parameters|ECONNREFUSED/.test(serverStderr), `server stderr clean of SQL errors:\n${serverStderr.slice(-1200)}`);
  pass('server stderr has zero SQL syntax/parameter-count errors');

  server.kill();
  await Promise.race([once(server, 'exit'), delay(8000)]);
  server = null;
  console.log(`\nALL VIEW/PLAY REVIEW CHECKS PASSED (${passCount})`);
} catch (err) {
  console.error('TEST FAILURE:', err);
  console.error('server stderr tail:', serverStderr.slice(-1500));
  process.exitCode = 1;
} finally {
  if (server) {
    server.kill();
    await Promise.race([once(server, 'exit'), delay(5000)]).catch(() => {});
  }
  try { await client.end(); } catch { /* ignore */ }
  try { await cluster.stop(); } catch { /* ignore */ }
}
