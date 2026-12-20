// Rate-limit E2E check (RL-01..RL-04). Run from the app root after a production build.
// Needs a disposable embedded Postgres: install embedded-postgres in a temp prefix,
// set SILA_QA_TOOLS to that directory, then: node docs/qa/check-rate-limit.mjs
// Only a new disposable cluster is used; the app's own database URLs are overridden.
import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const qa = createRequire(path.resolve(process.env.SILA_QA_TOOLS ?? ".", "package.json"));
const { default: EmbeddedPostgres } = await import(pathToFileURL(qa.resolve("embedded-postgres")));
async function freePort() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}
const dbPort = await freePort();
const dbPassword = randomBytes(24).toString("hex");
const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), "sila-rl-")), "pg");
const cluster = new EmbeddedPostgres({ databaseDir, port: dbPort, user: "qa", password: dbPassword,
  persistent: false, autoRehydrateSymlinks: true, initdbFlags: ["--encoding=UTF8", "--locale=C"],
  postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {} });
await cluster.initialise();
await cluster.start();
const client = cluster.getPgClient();
let server;
try {
  await client.connect();
  await client.query("create role anon; create role authenticated; create role service_role");
  for (const file of ["schema.sql", "auth-sessions.sql"]) await client.query(await readFile(`supabase/${file}`, "utf8"));
  // app dependencies missing from the older bootstrap schema (same list as check-auth.mjs)
  await client.query(`create table if not exists onboarding(user_id text primary key references users on delete cascade, done integer, interests text);
    create table if not exists blocks(blocker_id text, blocked_id text);
    create table if not exists profile_reviews(target_id text, image_url text);
    alter table projects add column if not exists plays integer default 0`);

  const password = randomBytes(24).toString("hex");
  const salt = randomBytes(16).toString("hex");
  const hash = salt + ":" + scryptSync(password, salt, 64).toString("hex");
  for (const [name, email] of [["owner", "owner@example.com"], ["second", "second@example.com"]]) {
    await client.query(`insert into users(id,username,name,initial,created_at,password_hash,banned,email)
      values($1,$1,$1,'Q','2026-01-01',$2,0,$3)`, [name, hash, email]);
  }

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: { ...process.env, SUPABASE_DB_URL: dbUrl, DATABASE_URL: dbUrl, RESEND_API_KEY: "" }, stdio: "inherit" });
  const get = (route, ip = "10.0.0.1") => fetch(base + route, { headers: { "x-forwarded-for": ip }, redirect: "manual" });
  for (let i = 0; i < 100; i++) { try { await get("/login"); break; } catch { await delay(150); } }
  async function submit(route, marker, fields, ip = "10.0.0.1") {
    const html = await (await get(route, ip)).text();
    const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map(m => m[0]).find(f => f.includes(marker));
    assert.ok(form, `Rendered ${route} form with ${marker}`);
    const key = form.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(key, "Rendered server action (direct $ACTION_ID)");
    const body = new FormData(); body.set(key, "");
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    return fetch(base + route, { method: "POST", headers: { "x-forwarded-for": ip, origin: base }, body, redirect: "manual" });
  }
  const signIn = (username, pw, ip = "10.0.0.1") =>
    submit("/login", 'name="username"', { username, password: pw, next: "" }, ip);
  const count = async (where, args = []) =>
    Number((await client.query(`select count(*) as n from login_attempts where ${where}`, args)).rows[0].n);
  const attemptHash = (kind, id, ip) =>
    createHash("sha256").update(`${kind}|${id.toLowerCase()}|${ip}`).digest("hex");

  /* ---------- RL-01: login brute force → exponential backoff ---------- */
  for (let i = 1; i <= 5; i++) {
    const r = await signIn("owner", "wrong-password");
    assert.match(r.headers.get("location"), /error=credentials/, `attempt ${i} still allowed`);
  }
  const locked = await signIn("owner", "wrong-password");
  assert.match(locked.headers.get("location"), /error=locked&wait=\d+/);
  const wait6 = Number(new URL(locked.headers.get("location"), base).searchParams.get("wait"));
  assert.ok(wait6 > 55 && wait6 <= 60, `first cooldown ~60s, got ${wait6}`);
  const lockedPage = await (await get("/login?error=locked&wait=60")).text();
  assert.ok(lockedPage.includes("กรุณารออีก 1 นาที"), "cooldown shown to user");
  // correct password cannot bypass the lockout
  assert.match((await signIn("owner", password)).headers.get("location"), /error=locked/);
  console.log("PASS login: 5 failures allowed, 6th locked (~60s), cooldown shown, correct password cannot bypass");

  // cooldown expiry → next failure doubles the cooldown
  await client.query("update login_attempts set ts = ts - interval '61 seconds' where kind='login'");
  assert.match((await signIn("owner", "wrong-password")).headers.get("location"), /error=credentials/);
  const doubled = await signIn("owner", "wrong-password");
  const wait7 = Number(new URL(doubled.headers.get("location"), base).searchParams.get("wait"));
  assert.ok(wait7 > 115 && wait7 <= 120, `second cooldown ~120s, got ${wait7}`);
  console.log("PASS login: cooldown expires, next failure doubles to ~120s (exponential backoff)");

  // concurrent-burst note: reservation is serialized per IP by an advisory lock.
  // successful login clears the counter
  await client.query("update login_attempts set ts = ts - interval '15 minutes' where kind='login'");
  const ok = await signIn("owner", password);
  assert.equal(ok.status, 303);
  assert.equal(await count("kind='login'"), 0);
  console.log("PASS login: success after cooldown clears attempts");

  /* ---------- RL-01 (caveat 1): parallel burst must not exceed the max ---------- */
  const burst = await Promise.all(Array.from({ length: 10 }, () => signIn("burst", "wrong-password", "10.20.0.1")));
  const locations = burst.map(r => r.headers.get("location") ?? "");
  const allowed = locations.filter(l => l.includes("error=credentials")).length;
  const blocked = locations.filter(l => l.includes("error=locked")).length;
  assert.equal(allowed, 5, `exactly 5 of 10 concurrent attempts may verify (got ${allowed})`);
  assert.equal(blocked, 5);
  assert.equal(await count("kind='login' and key_hash=$1", [attemptHash("login", "burst", "10.20.0.1")]), 5);
  console.log("PASS login: 10 parallel wrong logins → exactly 5 allowed, 5 locked (atomic reservation)");

  /* ---------- RL-01 (caveat 2): per-IP cap across usernames ---------- */
  const sprayIp = "10.21.0.1";
  for (let i = 0; i < 20; i++) {
    const r = await signIn(`spray_${i}`, "wrong-password", sprayIp);
    assert.match(r.headers.get("location"), /error=credentials/, `spray attempt ${i + 1} allowed`);
  }
  const capped = await signIn("spray_20", "wrong-password", sprayIp);
  assert.match(capped.headers.get("location"), /error=locked&wait=\d+/);
  const waitIp = Number(new URL(capped.headers.get("location"), base).searchParams.get("wait"));
  assert.ok(waitIp >= 1 && waitIp <= 60, `per-IP wait within the 60s window, got ${waitIp}`);
  // other IPs are unaffected
  assert.match((await signIn("spray_21", "wrong-password", "10.21.0.2")).headers.get("location"), /error=credentials/);
  // window slides: after 61s the IP is allowed again
  await client.query("update login_attempts set ts = ts - interval '61 seconds' where kind='login-ip' and key_hash=$1",
    [attemptHash("login-ip", "", sprayIp)]);
  assert.match((await signIn("spray_22", "wrong-password", sprayIp)).headers.get("location"), /error=credentials/);
  console.log("PASS login: 20/min per IP blocks the 21st across usernames, other IPs unaffected, window slides");

  /* ---------- RL-02: forgot-password ---------- */
  const tokenHash = async () =>
    (await client.query("select reset_token_hash from users where id='second'")).rows[0].reset_token_hash;
  const first = await submit("/forgot", 'name="email"', { email: "second@example.com" }, "10.0.0.2");
  assert.match(first.headers.get("location"), /sent=1/);
  const hash1 = await tokenHash();
  assert.ok(hash1, "first request created a reset token");
  const second = await submit("/forgot", 'name="email"', { email: "second@example.com" }, "10.0.0.2");
  assert.match(second.headers.get("location"), /sent=1/);
  assert.equal(await tokenHash(), hash1, "second request within 15 min does not rotate the token");
  // different IP does not bypass the per-email cooldown
  await submit("/forgot", 'name="email"', { email: "second@example.com" }, "10.0.0.3");
  assert.equal(await tokenHash(), hash1, "per-email limit holds across IPs");
  assert.equal(await count("kind='forgot-email' and key_hash=$1", [createHash("sha256").update("forgot-email|second@example.com|").digest("hex")]), 1);
  console.log("PASS forgot: 1 request per email per 15 min, existing token is not rotated, response stays generic");

  // per-IP: 5 requests/hour with different emails, 6th is silently dropped
  await client.query(`insert into users(id,username,name,initial,created_at,password_hash,banned,email)
    values('six','six','six','S','2026-01-01',$1,0,'six@example.com')`, [hash]);
  for (let i = 0; i < 5; i++) await submit("/forgot", 'name="email"', { email: `nb${i}@example.com` }, "10.0.0.9");
  await submit("/forgot", 'name="email"', { email: "six@example.com" }, "10.0.0.9");
  assert.equal((await client.query("select reset_token_hash from users where id='six'")).rows[0].reset_token_hash, null);
  console.log("PASS forgot: 5 requests/IP/hour, 6th request sends nothing (no token created)");

  /* ---------- RL-04: reset ---------- */
  const resetToken = "a".repeat(64);
  await client.query("update users set reset_token_hash=$1, reset_expires_at=now()+interval '30 minutes' where id='owner'",
    [createHash("sha256").update(resetToken).digest("hex")]);
  const resetHtml = await (await get(`/reset?token=${resetToken}`, "10.0.0.4")).text();
  const resetForm = resetHtml.match(/<form\b[^>]*>[\s\S]*?<\/form>/)?.[0] ?? "";
  const resetKey = resetForm.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
  assert.ok(resetKey, "reset form rendered for a valid token");
  const resetPost = (fields) => {
    const body = new FormData(); body.set(resetKey, "");
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    return fetch(base + "/reset", { method: "POST", headers: { "x-forwarded-for": "10.0.0.4", origin: base }, body, redirect: "manual" });
  };
  for (let i = 1; i <= 10; i++) {
    assert.match((await resetPost({ token: "b".repeat(64), password: "x".repeat(8), confirm: "x".repeat(8) })).headers.get("location"), /error=invalid/, `reset attempt ${i}`);
  }
  assert.match((await resetPost({ token: resetToken, password: "x".repeat(8), confirm: "x".repeat(8) })).headers.get("location"), /error=slow/);
  // valid token still works after the window (proves the limiter did not consume it)
  await client.query("delete from login_attempts where kind='reset'");
  const changed = await resetPost({ token: resetToken, password: "y".repeat(12), confirm: "y".repeat(12) });
  assert.equal(changed.headers.get("location"), "/login?changed=1");
  console.log("PASS reset: 10 attempts/IP/15 min, 11th blocked, valid token still usable after window");

  /* ---------- RL-03: register ---------- */
  const unescapeHtml = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#x2F;/g, "/")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const hiddenFields = (form) => [...form.matchAll(/<input\b[^>]*>/g)]
    .map(m => m[0]).filter(tag => /type="hidden"/.test(tag))
    .map(tag => [tag.match(/name="([^"]*)"/)?.[1] ?? "", unescapeHtml(tag.match(/value="([^"]*)"/)?.[1] ?? "")])
    .filter(([name]) => name);
  const regHtml = await (await get("/register", "10.9.0.1")).text();
  const regForm = [...regHtml.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map(m => m[0]).find(f => f.includes('name="username"'));
  assert.ok(regForm, "register form rendered");
  const regHidden = hiddenFields(regForm);
  assert.ok(regHidden.length > 0, "register form has replayable hidden action fields");
  console.log("register action fields:", regHidden.map(([k]) => k.replace(/:[0-9]+$/, ":N")).join(", "));
  const register = (fields, ip) => {
    const body = new FormData();
    for (const [k, v] of regHidden) body.set(k, v);
    for (const [k, v] of Object.entries({ password: "password123", confirm: "password123", terms: "on", email: "", ...fields })) body.set(k, v);
    return fetch(base + "/register", { method: "POST", headers: { "x-forwarded-for": ip, origin: base }, body, redirect: "manual" });
  };
  // per-IP: 5 allowed, 6th "slow"
  for (let i = 0; i < 5; i++) await register({ username: `rl_ip_${i}` }, "10.9.0.1");
  const sixthIp = await (await register({ username: "rl_ip_5" }, "10.9.0.1")).text();
  assert.ok(sixthIp.includes("สมัครถี่เกินไป"), "6th registration from one IP is throttled");
  // per-username: 5 attempts across 5 IPs, 6th "slow" (1st succeeded, rest "taken" but still counted)
  const firstReg = await register({ username: "rl_dup" }, "10.9.1.0");
  assert.equal(firstReg.status, 303, "first attempt created the account");
  for (let i = 1; i < 5; i++) await register({ username: "rl_dup" }, `10.9.1.${i}`);
  const sixthName = await (await register({ username: "rl_dup" }, "10.9.1.9")).text();
  assert.ok(sixthName.includes("สมัครถี่เกินไป"), "6th attempt with one username is throttled");
  // per-email: 5 accounts across 5 IPs, 6th with same email is "slow"
  for (let i = 0; i < 5; i++) await register({ username: `rl_mail_${i}`, email: "bomb@example.com" }, `10.9.2.${i}`);
  const sixthMail = await (await register({ username: "rl_mail_9", email: "bomb@example.com" }, "10.9.2.9")).text();
  assert.ok(sixthMail.includes("สมัครถี่เกินไป"), "6th registration with one email is throttled");
  console.log("PASS register: 5/hour per IP, per username and per email; 6th throttled with a generic message");
  console.log("ALL PASS");
} finally {
  try {
    if (server && server.exitCode === null) {
      console.log("cleanup: stopping next server");
      const stopped = once(server, "exit");
      server.kill();
      await Promise.race([stopped, delay(10_000)]);
    }
  } catch {}
  try { await client.end(); } catch {}
  try {
    console.log("cleanup: stopping embedded postgres");
    await Promise.race([cluster.stop(), delay(60_000)]);
  } catch {}
  console.log("cleanup: done");
}
