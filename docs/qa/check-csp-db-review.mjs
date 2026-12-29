// E2E + module tests for PR B (B2 review-csp-db-tx-cache + review fixes).
// Run after `npm run build`: SILA_QA_TOOLS=<dir with embedded-postgres> node docs/qa/check-csp-db-review.mjs
// Uses local embedded Postgres only; never connects to production DB/Storage (no password sent in TLS tests).
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const repoRoot = process.cwd();
const qa = createRequire(path.resolve(process.env.SILA_QA_TOOLS ?? '.', 'package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(qa.resolve('embedded-postgres')));
const realPg = createRequire(path.join(repoRoot, 'package.json'))('pg');

async function freePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

let passCount = 0;
const pass = (m) => { passCount++; console.log(`PASS ${m}`); };

/** Load src/lib/db.ts transpiled with a custom `pg` require hook (mock or real pg) */
function loadDbModule({ pgModule, envOverrides = {} }) {
  const src = readFileSync(path.join(repoRoot, 'src/lib/db.ts'), 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const sandbox = {
    module: { exports: {} },
    process: { ...process, env: { ...process.env, ...envOverrides } },
    console,
    __silaPool: undefined,
    URL,
    decodeURIComponent,
    require: (id) => (id === 'pg' ? pgModule : createRequire(path.join(repoRoot, 'package.json'))(id)),
  };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(js, sandbox, { filename: 'db.ts' });
  return sandbox.module.exports;
}
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';

function capturePoolConfig(url, envOverrides = {}) {
  let captured = null;
  class FakePool {
    constructor(cfg) { captured = cfg; }
    on() {}
  }
  loadDbModule({
    pgModule: { Pool: FakePool, types: { setTypeParser() {} } },
    envOverrides: { SUPABASE_DB_URL: url, DATABASE_URL: url, ...envOverrides },
  });
  return captured;
}

try {
  /* --- [1] Pool SSL config ignores URL sslmode and blocks prod escape hatch --- */
  const cfgReq = capturePoolConfig('postgresql://myuser:mypass@aws-1.pooler.supabase.com:6543/postgres?sslmode=require', {
    NODE_ENV: 'production', SUPABASE_DB_SSL_NO_VERIFY: '',
  });
  assert.equal(cfgReq.connectionString, undefined, 'connectionString must not be passed to pg (would override ssl)');
  assert.equal(cfgReq.host, 'aws-1.pooler.supabase.com');
  assert.equal(cfgReq.port, 6543);
  assert.equal(cfgReq.database, 'postgres');
  assert.equal(cfgReq.ssl.rejectUnauthorized, true);
  assert.ok(Array.isArray(cfgReq.ssl.ca) && cfgReq.ssl.ca.length > 10, 'Supabase Root CA + system roots present');
  assert.ok(cfgReq.query_timeout > cfgReq.statement_timeout, `query_timeout (${cfgReq.query_timeout}) > statement_timeout (${cfgReq.statement_timeout})`);

  const cfgDis = capturePoolConfig('postgresql://u:p@aws-1.pooler.supabase.com:6543/postgres?sslmode=disable', {
    NODE_ENV: 'production',
  });
  assert.equal(cfgDis.ssl.rejectUnauthorized, true, 'sslmode=disable must not disable TLS');

  const cfgNoVerifyProd = capturePoolConfig('postgresql://u:p@aws-1.pooler.supabase.com:6543/postgres', {
    NODE_ENV: 'production', SUPABASE_DB_SSL_NO_VERIFY: '1',
  });
  assert.equal(cfgNoVerifyProd.ssl.rejectUnauthorized, true, 'SUPABASE_DB_SSL_NO_VERIFY ignored in production');

  // Verify with real pg Client parser that our discrete-field config keeps CA (never connects)
  const realClient = new realPg.Client({
    host: cfgReq.host, port: cfgReq.port, user: cfgReq.user, password: cfgReq.password, database: cfgReq.database, ssl: cfgReq.ssl,
  });
  assert.equal(realClient.connectionParameters.ssl.rejectUnauthorized, true);
  assert.ok(realClient.connectionParameters.ssl.ca.length === cfgReq.ssl.ca.length, 'real pg Client keeps full CA list');

  const cfgLocal = capturePoolConfig('postgresql://u:p@127.0.0.1:5432/postgres', { NODE_ENV: 'development' });
  assert.equal(cfgLocal.host, '127.0.0.1');
  assert.equal(cfgLocal.ssl, undefined);
  pass('db.ts pool config: URL sslmode=require/disable never wipes CA or disables TLS; prod bypass blocked; query_timeout > statement_timeout');

  /* --- [2] Real db.ts transaction() against local embedded Postgres (rollback + pool health) --- */
  const dbPort = await freePort();
  const dbPassword = randomBytes(24).toString('hex');
  const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), 'sila-prb-')), 'pg');
  const cluster = new EmbeddedPostgres({
    databaseDir, port: dbPort, user: 'qa', password: dbPassword, persistent: false, autoRehydrateSymlinks: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {},
  });
  await cluster.initialise();
  await cluster.start();
  const client = cluster.getPgClient();
  let servers = [];

  try {
    await client.connect();
    await client.query('create role anon; create role authenticated; create role service_role');
    for (const file of ['schema.sql', 'auth-sessions.sql']) await client.query(await readFile(`supabase/${file}`, 'utf8'));
    await client.query(`create table if not exists onboarding(user_id text primary key references users on delete cascade, done integer, interests text);
      create table if not exists blocks(blocker_id text, blocked_id text);
      alter table projects add column if not exists plays integer default 0`);

    const dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
    const dbMod = loadDbModule({ pgModule: realPg, envOverrides: { SUPABASE_DB_URL: dbUrl, DATABASE_URL: dbUrl } });
    const one = await dbMod.db.prepare('SELECT 1 AS ok').get();
    assert.equal(one.ok, 1);
    await dbMod.transaction(async (tx) => {
      await tx.prepare('CREATE TEMP TABLE tx_rollback_probe (x int)').run();
      await tx.prepare('INSERT INTO tx_rollback_probe (x) VALUES (1)').run();
      throw new Error('intentional rollback');
    }).then(() => { throw new Error('should have thrown'); }, (e) => {
      assert.equal(e.message, 'intentional rollback');
    });
    const afterTx = await dbMod.db.prepare('SELECT count(*)::int AS n FROM tx_rollback_probe').get().then(
      () => 'exists',
      (e) => (String(e.message).includes('does not exist') ? 'rolled-back' : Promise.reject(e)),
    );
    assert.equal(afterTx, 'rolled-back', 'temp table from failed transaction rolled back');
    const afterOk = await dbMod.db.prepare('SELECT 2 AS v').get();
    assert.equal(afterOk.v, 2, 'pool still serves queries after rollback');
    pass('db.ts transaction(): rolls back failed transaction cleanly and returns client to pool for next queries');

    /* --- [3] Production CSP headers: nonce wiring + wasm-unsafe-eval + /demos/* paths + staleTimes --- */
    const spawnApp = (port, extraEnv) => {
      const s = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
        env: {
          ...process.env,
          SUPABASE_DB_URL: dbUrl, DATABASE_URL: dbUrl,
          RESEND_API_KEY: '', CRON_SECRET: 'qa-cron',
          DEMO_LOCK: '0', DEMO_LOCK_KEY: 'qa-demo-lock-key',
          NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '',
          ...extraEnv,
        },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      s.stderr.on('data', () => {});
      return s;
    };

    const assertNonceMatchesHtml = async (res, label) => {
      assert.ok(res.status === 200 || res.status === 404, `${label} status ${res.status}`);
      const csp = res.headers.get('content-security-policy') || '';
      assert.ok(csp.includes("'wasm-unsafe-eval'"), `${label} CSP allows wasm-unsafe-eval: ${csp}`);
      const m = csp.match(/'nonce-([^']+)'/);
      assert.ok(m, `${label} CSP contains nonce`);
      const nonceVal = m[1];
      const html = await res.text();
      const noncesInHtml = [...html.matchAll(/<script[^>]*\bnonce="([^"]+)"/g)].map((x) => x[1]);
      assert.ok(noncesInHtml.length > 0, `${label} HTML has script nonce attributes`);
      assert.ok(noncesInHtml.every((n) => n === nonceVal), `${label} all script nonces match CSP header nonce (${noncesInHtml[0]} vs ${nonceVal})`);
      // framework scripts must be nonce-protected (no bare inline scripts without nonce)
      const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
      for (const s of inlineScripts) {
        assert.ok(/nonce="/.test(s[0]), `${label} every inline script carries nonce attribute`);
      }
      return { csp, html };
    };

    const p1 = await freePort();
    const s1 = spawnApp(p1, { DEMO_LOCK: '0' });
    servers.push(s1);
    const base1 = `http://127.0.0.1:${p1}`;
    for (let i = 0; i < 200; i++) {
      try { const r = await fetch(base1 + '/login'); if (r.status) break; } catch { /* wait */ }
      await delay(150);
    }

    const homeRes = await fetch(base1 + '/');
    const { csp: homeCsp } = await assertNonceMatchesHtml(homeRes, 'home /');
    const scriptDirective = (homeCsp.split(';').find((d) => d.trim().startsWith('script-src')) || '').trim();
    assert.ok(!scriptDirective.includes("'unsafe-inline'") && !scriptDirective.includes("'unsafe-eval'"), `prod script-src stays strict (no unsafe-inline/eval): ${scriptDirective}`);
    assert.ok(scriptDirective.includes("'strict-dynamic'"));
    pass(`CSP on home: nonce wiring matches every script, script-src strict (no unsafe-inline/eval) + wasm-unsafe-eval (${scriptDirective.slice(0, 90)}...)`);

    const mbRes = await fetch(base1 + '/play/math-battle');
    assert.ok(mbRes.status === 200 || mbRes.status === 307 || mbRes.status === 302, `math-battle status ${mbRes.status}`);
    const mbCsp = mbRes.headers.get('content-security-policy') || '';
    assert.ok(mbCsp.includes("'wasm-unsafe-eval'"), 'math-battle page CSP includes wasm-unsafe-eval');
    pass('math-battle page reachable and served with wasm-unsafe-eval CSP (MathBattle WASM will run)');

    // 404 under /demos/* must still have matching nonces
    const demo404 = await fetch(base1 + '/demos/does-not-exist-xyz');
    assert.equal(demo404.status, 404);
    await assertNonceMatchesHtml(demo404, '404 /demos/*');
    pass('404 under /demos/* serves Next HTML with matching nonces in CSP header and script tags');

    const cfgText = await readFile('next.config.ts', 'utf8');
    assert.ok(cfgText.includes('staleTimes: { dynamic: 0, static: 300 }'), 'staleTimes.dynamic restored to 0');
    pass('next.config.ts staleTimes.dynamic === 0 (PR #31 cross-tab cache protection kept)');

    // DEMO_LOCK=1 rewrite to /locked from /demos/* must have matching nonces too
    const p2 = await freePort();
    const s2 = spawnApp(p2, { DEMO_LOCK: '1' });
    servers.push(s2);
    const base2 = `http://127.0.0.1:${p2}`;
    for (let i = 0; i < 200; i++) {
      try { const r = await fetch(base2 + '/'); if (r.status) break; } catch { /* wait */ }
      await delay(150);
    }
    const lockedRes = await fetch(base2 + '/demos/hook-studio.html');
    const { html: lockedHtml } = await assertNonceMatchesHtml(lockedRes, 'DEMO_LOCK rewrite from /demos/* to /locked');
    assert.ok(lockedHtml.includes('ปิด') || lockedHtml.length > 500, 'rewrite landed on locked page HTML');
    pass('DEMO_LOCK=1 rewrite from /demos/* → /locked has valid nonce CSP and matching script nonces');

    // With pass cookie, static demo HTML is served with external JS allowed by policy
    const passVal = createHmac('sha256', 'qa-demo-lock-key').update('demo-pass').digest('hex').slice(0, 32);
    const demoRes = await fetch(base2 + '/demos/hook-studio.html', { headers: { cookie: `sila_demo_pass=${passVal}` } });
    assert.equal(demoRes.status, 200);
    const demoCsp = demoRes.headers.get('content-security-policy') || '';
    assert.ok(demoCsp.includes('https://cdnjs.cloudflare.com'), 'demo CSP allows cdnjs for jsPDF');
    const demoHtml = await demoRes.text();
    assert.ok(demoHtml.includes('<script src="/demos/hook-studio.js">'), 'demo HTML references external /demos/hook-studio.js');
    const demoJsRes = await fetch(base2 + '/demos/hook-studio.js', { headers: { cookie: `sila_demo_pass=${passVal}` } });
    assert.equal(demoJsRes.status, 200);
    const demoJs = await demoJsRes.text();
    assert.ok(demoJs.includes('jspdf') || demoJs.length > 10000, 'external demo JS served and non-empty');
    pass('demo HTML + external hook-studio.js load cleanly under CSP (cdnjs allowed for PDF export)');
  } finally {
    for (const s of servers) {
      s.kill();
      await Promise.race([once(s, 'exit'), delay(5000)]).catch(() => {});
    }
    try { await client.end(); } catch { /* ignore */ }
    try { await cluster.stop(); } catch { /* ignore */ }
  }
  console.log(`\nALL CSP/DB REVIEW CHECKS PASSED (${passCount})`);
} catch (e) {
  console.error('TEST FAILURE:', e);
  process.exit(1);
}
