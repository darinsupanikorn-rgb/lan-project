// Independent QA verification of rate limiting (RL-01..RL-04) in apps/silanakhon.
// Written by QA (checker), not by the maker. Runs against a disposable embedded Postgres
// and a production build of the app. Execute from the app root:
//   SILA_QA_TOOLS=<dir with embedded-postgres> node <this file>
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

const table = [];
function record(name, expected, actual, ok) {
  table.push({ name, expected, actual, ok });
  console.log(`${ok ? "PASS" : "FAIL"} | ${name} | expected: ${expected} | actual: ${actual}`);
}

async function freePort() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}

const dbPort = await freePort();
const dbPassword = randomBytes(24).toString("hex");
const databaseDir = path.join(await mkdtemp(path.join(tmpdir(), "sila-qa-rl-")), "pg");
const cluster = new EmbeddedPostgres({
  databaseDir, port: dbPort, user: "qa", password: dbPassword, persistent: false,
  autoRehydrateSymlinks: true, initdbFlags: ["--encoding=UTF8", "--locale=C"],
  postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {},
});
await cluster.initialise();
await cluster.start();
const client = cluster.getPgClient();
let server;
try {
  await client.connect();
  await client.query("create role anon; create role authenticated; create role service_role");
  for (const file of ["schema.sql", "auth-sessions.sql"]) {
    await client.query(await readFile(`supabase/${file}`, "utf8"));
  }
  // app dependencies missing from the older bootstrap schema (same need as any E2E check)
  await client.query(`create table if not exists onboarding(user_id text primary key references users on delete cascade, done integer, interests text);
    create table if not exists blocks(blocker_id text, blocked_id text);
    create table if not exists profile_reviews(target_id text, image_url text);
    alter table projects add column if not exists plays integer default 0`);

  const PASSWORD = randomBytes(24).toString("hex");
  const salt = randomBytes(16).toString("hex");
  const passwordHash = salt + ":" + scryptSync(PASSWORD, salt, 64).toString("hex");
  const users = [["alice", "alice@example.com"], ["bob", "bob@example.com"], ["carol", "carol@example.com"], ["dave", "dave@example.com"], ["erin", "erin@example.com"]];
  for (const [name, email] of users) {
    await client.query(`insert into users(id,username,name,initial,created_at,password_hash,banned,email)
      values($1,$1,$1,'Q','2026-01-01',$2,0,$3)`, [name, passwordHash, email]);
  }

  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const dbUrl = `postgres://qa:${dbPassword}@127.0.0.1:${dbPort}/postgres`;
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: { ...process.env, SUPABASE_DB_URL: dbUrl, DATABASE_URL: dbUrl, RESEND_API_KEY: "" }, stdio: "inherit",
  });
  const get = (route, ip = "10.0.0.1") =>
    fetch(base + route, { headers: { "x-forwarded-for": ip }, redirect: "manual" });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { try { await get("/login"); up = true; } catch { await delay(150); } }
  assert.ok(up, "next server started");

  async function submit(route, marker, fields, ip) {
    const html = await (await get(route, ip)).text();
    const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map(m => m[0]).find(f => f.includes(marker));
    assert.ok(form, `rendered ${route} form (${marker})`);
    const actionKey = form.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(actionKey, "server action id present");
    const body = new FormData();
    body.set(actionKey, "");
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    return fetch(base + route, { method: "POST", headers: { "x-forwarded-for": ip, origin: base }, body, redirect: "manual" });
  }
  const signIn = (username, pw, ip) => submit("/login", 'name="username"', { username, password: pw, next: "" }, ip);
  const location = r => r.headers.get("location") ?? "";
  const waitOf = r => Number(new URL(location(r), base).searchParams.get("wait"));
  const count = async (where, args = []) =>
    Number((await client.query(`select count(*) as n from login_attempts where ${where}`, args)).rows[0].n);

  /* ── QA-A: login lockout ─────────────────────────────────────────── */
  {
    const ip = "10.1.0.1";
    for (let i = 1; i <= 5; i++) {
      const r = await signIn("alice", "definitely-wrong", ip);
      assert.match(location(r), /error=credentials/, `wrong attempt ${i} → credentials`);
    }
    const sixth = await signIn("alice", "definitely-wrong", ip);
    const wait6 = waitOf(sixth);
    record("A1 login: 6th attempt after 5 failures is locked",
      "error=locked&wait≈60", `${location(sixth)}`, /error=locked/.test(location(sixth)) && wait6 >= 55 && wait6 <= 60);
    const correct = await signIn("alice", PASSWORD, ip);
    record("A2 login: correct password cannot bypass lockout",
      "error=locked", location(correct), /error=locked/.test(location(correct)));
    const lockedPage = await (await get(location(sixth), ip)).text();
    record("A3 locked page shows wait and does not leak the username",
      "contains 'กรุณารออีก' and not 'alice'",
      `containsWait=${lockedPage.includes("กรุณารออีก")} containsAlice=${lockedPage.includes("alice")}`,
      lockedPage.includes("กรุณารออีก") && !lockedPage.includes("alice"));
    record("A4 DB: exactly 5 failure rows for the (ip,username) key",
      "5", String(await count("kind='login'")), (await count("kind='login'")) === 5);

    // cooldown expiry → next failure doubles the wait
    await client.query("update login_attempts set ts = ts - interval '61 seconds' where kind='login'");
    const afterExpiry = await signIn("alice", "definitely-wrong", ip);
    const doubled = await signIn("alice", "definitely-wrong", ip);
    const wait7 = waitOf(doubled);
    record("A5 login: after cooldown, 6th failure recorded then next is locked ~120s (exponential)",
      "credentials then locked, wait≈120",
      `${location(afterExpiry)} then ${location(doubled)}`,
      /error=credentials/.test(location(afterExpiry)) && /error=locked/.test(location(doubled)) && wait7 >= 115 && wait7 <= 120);
  }

  /* ── QA-B: counter isolation + clear on success ─────────────────── */
  {
    const ip = "10.1.0.2";
    for (let i = 0; i < 3; i++) await signIn("alice", "wrong-again", ip);
    const before = await count("kind='login'");
    const ok = await signIn("alice", PASSWORD, ip);
    const after = await count("kind='login'");
    record("B1 login: success clears only its own counter (other IP's rows remain)",
      "303, total rows 9→6 (ip1=6 kept, ip2=3 cleared)",
      `status=${ok.status}, rows before=${before}, after=${after}`,
      ok.status === 303 && before === 9 && after === 6);
    // 6 rows from QA-A (ip 10.1.0.1) + 3 from this case existed before the successful login
  }

  /* ── QA-C: error messages do not enumerate accounts ─────────────── */
  {
    const ip = "10.1.0.3";
    const existing = await signIn("alice", "wrong", ip);
    const ghost = await signIn("no_such_user_zz", "wrong", ip);
    record("C1 login: identical response for existing vs nonexistent username",
      "same location (error=credentials)",
      `${location(existing)} vs ${location(ghost)}`,
      location(existing) === location(ghost) && /error=credentials/.test(location(existing)));

    const e1 = await submit("/forgot", 'name="email"', { email: "bob@example.com" }, "10.1.0.4");
    const e2 = await submit("/forgot", 'name="email"', { email: "nobody-here@example.com" }, "10.1.0.4");
    record("C2 forgot: identical response for existing vs nonexistent email",
      "both /forgot?sent=1", `${location(e1)} vs ${location(e2)}`,
      location(e1) === "/forgot?sent=1" && location(e2) === "/forgot?sent=1");

    // a valid token is needed to render the reset form and learn the action key;
    // post directly afterwards (invalid tokens never see a form)
    const resetToken = "c".repeat(64);
    await client.query("update users set reset_token_hash=$1, reset_expires_at=now()+interval '30 minutes' where id='carol'",
      [createHash("sha256").update(resetToken).digest("hex")]);
    const resetHtml = await (await get(`/reset?token=${resetToken}`, "10.1.0.5")).text();
    const resetForm = resetHtml.match(/<form\b[^>]*>[\s\S]*?<\/form>/)?.[0] ?? "";
    const resetKey = resetForm.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(resetKey, "reset form rendered for a valid token");
    const resetPost = (fields, ip) => {
      const body = new FormData(); body.set(resetKey, "");
      for (const [k, v] of Object.entries(fields)) body.set(k, v);
      return fetch(base + "/reset", { method: "POST", headers: { "x-forwarded-for": ip, origin: base }, body, redirect: "manual" });
    };
    const badToken = await resetPost(
      { token: "f".repeat(64), password: "whatever12", confirm: "whatever12" }, "10.1.0.5");
    record("C3 reset: invalid token gives generic message, no account info",
      "error=invalid", location(badToken), /error=invalid/.test(location(badToken)));
  }

  /* ── QA-D: forgot-password no-op within cooldown ────────────────── */
  {
    const ip = "10.4.0.1";
    const tokenHash = async () =>
      (await client.query("select reset_token_hash from users where id='erin'")).rows[0].reset_token_hash;
    assert.equal(await tokenHash(), null);
    await submit("/forgot", 'name="email"', { email: "erin@example.com" }, ip);
    const hash1 = await tokenHash();
    const second = await submit("/forgot", 'name="email"', { email: "erin@example.com" }, ip);
    const hash2 = await tokenHash();
    const emailRows = await count("kind='forgot-email' and key_hash=$1",
      [createHash("sha256").update("forgot-email|erin@example.com|").digest("hex")]);
    record("D1 forgot: 2nd request within 15 min does not rotate the token (no-op)",
      "sent=1, hash unchanged, 1 counter row",
      `second=${location(second)}, sameHash=${hash1 === hash2}, rows=${emailRows}`,
      location(second) === "/forgot?sent=1" && hash1 !== null && hash1 === hash2 && emailRows === 1);
    // different email from the same IP is still served
    const other = await submit("/forgot", 'name="email"', { email: "carol@example.com" }, ip);
    const ipRows = await count("kind='forgot-ip' and key_hash=$1",
      [createHash("sha256").update(`forgot-ip||${ip}`).digest("hex")]);
    record("D2 forgot: per-email limit does not block a different email from the same IP",
      "sent=1 and ip counter recorded", `${location(other)}, ipRows=${ipRows}`,
      location(other) === "/forgot?sent=1" && ipRows === 2);
  }

  /* ── QA-E: register per-IP throttle ──────────────────────────────── */
  {
    const unescape = s => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#x2F;/g, "/")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    const regHtml = await (await get("/register", "10.5.0.1")).text();
    const regForm = [...regHtml.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map(m => m[0]).find(f => f.includes('name="username"'));
    assert.ok(regForm, "register form rendered");
    const hidden = [...regForm.matchAll(/<input\b[^>]*>/g)].map(m => m[0]).filter(t => /type="hidden"/.test(t))
      .map(t => [t.match(/name="([^"]*)"/)?.[1] ?? "", unescape(t.match(/value="([^"]*)"/)?.[1] ?? "")])
      .filter(([n]) => n);
    const register = (fields, ip) => {
      const body = new FormData();
      for (const [k, v] of hidden) body.set(k, v);
      for (const [k, v] of Object.entries({ password: "password123", confirm: "password123", terms: "on", email: "", ...fields })) body.set(k, v);
      return fetch(base + "/register", { method: "POST", headers: { "x-forwarded-for": ip, origin: base }, body, redirect: "manual" });
    };
    let created = 0;
    for (let i = 0; i < 5; i++) {
      const r = await register({ username: `qa_ip_${i}`, email: `qa_ip_${i}@example.com` }, "10.5.0.1");
      if (r.status === 303) created++;
    }
    const sixth = await (await register({ username: "qa_ip_5", email: "qa_ip_5@example.com" }, "10.5.0.1")).text();
    record("E1 register: 5 accounts/hour/IP allowed, 6th throttled with generic message",
      "5 created (303), 6th shows 'สมัครถี่เกินไป'",
      `created=${created}, sixthThrottled=${sixth.includes("สมัครถี่เกินไป")}`,
      created === 5 && sixth.includes("สมัครถี่เกินไป"));
  }

  /* ── QA-F: reset limiter ─────────────────────────────────────────── */
  {
    const ip = "10.6.0.1";
    const token = "c".repeat(64); // set for carol in QA-C (still valid: failed attempts do not consume it)
    const resetHtml = await (await get(`/reset?token=${token}`, ip)).text();
    const resetForm = resetHtml.match(/<form\b[^>]*>[\s\S]*?<\/form>/)?.[0] ?? "";
    const resetKey = resetForm.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    assert.ok(resetKey, "reset form still rendered for the valid token");
    const resetPost = (fields) => {
      const body = new FormData(); body.set(resetKey, "");
      for (const [k, v] of Object.entries(fields)) body.set(k, v);
      return fetch(base + "/reset", { method: "POST", headers: { "x-forwarded-for": ip, origin: base }, body, redirect: "manual" });
    };
    let invalid = 0;
    for (let i = 0; i < 10; i++) {
      const r = await resetPost({ token: "d".repeat(64), password: "x".repeat(8), confirm: "x".repeat(8) });
      if (/error=invalid/.test(location(r))) invalid++;
    }
    const eleventh = await resetPost({ token, password: "x".repeat(8), confirm: "x".repeat(8) });
    record("F1 reset: 10 attempts/15min/IP then blocked even with a valid token",
      "10x invalid, then error=slow", `invalid=${invalid}, 11th=${location(eleventh)}`,
      invalid === 10 && /error=slow/.test(location(eleventh)));
    // valid token still usable once the window is cleared → limiter did not consume the token
    await client.query("delete from login_attempts where kind='reset'");
    const changed = await resetPost({ token, password: "newpassword12", confirm: "newpassword12" });
    record("F2 reset: valid token still works after clearing the window",
      "/login?changed=1", location(changed), location(changed) === "/login?changed=1");
  }

  /* ── QA-G (required a): concurrent burst must not exceed the cap ── */
  {
    const ip = "10.7.0.1";
    const burst = await Promise.all(Array.from({ length: 10 }, () => signIn("dave", "wrong", ip)));
    const allowed = burst.filter(r => /error=credentials/.test(location(r))).length;
    const locked = burst.filter(r => /error=locked/.test(location(r))).length;
    const rows = await count("kind='login' and key_hash=$1",
      [createHash("sha256").update(`login|dave|${ip}`).digest("hex")]);
    record("G1 concurrent burst of 10 wrong logins (same IP+username)",
      "5 credentials, 5 locked, 5 DB rows",
      `credentials=${allowed}, locked=${locked}, rows=${rows}`,
      allowed === 5 && locked === 5 && rows === 5);
  }

  /* ── QA-H (required b): per-IP cap 20/min, sliding window ──────── */
  {
    const ip = "10.8.0.1";
    let credentials = 0;
    for (let i = 0; i < 20; i++) {
      const r = await signIn(`spray_${i}`, "wrong", ip);
      if (/error=credentials/.test(location(r))) credentials++;
    }
    const twentyFirst = await signIn("spray_20", "wrong", ip);
    const wait21 = waitOf(twentyFirst);
    record("H1 21st attempt after 20 wrong logins across 20 usernames from one IP",
      "20 credentials then locked, wait ≤ 60",
      `credentials=${credentials}, 21st=${location(twentyFirst)}`,
      credentials === 20 && /error=locked/.test(location(twentyFirst)) && wait21 > 0 && wait21 <= 60);
    const otherIp = await signIn("spray_20", "wrong", "10.8.0.2");
    record("H2 another IP is not affected by the capped IP",
      "error=credentials", location(otherIp), /error=credentials/.test(location(otherIp)));
    await client.query(`update login_attempts set ts = ts - interval '61 seconds'
      where kind='login-ip' and key_hash=$1`,
      [createHash("sha256").update(`login-ip||${ip}`).digest("hex")]);
    const afterWindow = await signIn("spray_20", "wrong", ip);
    record("H3 window slides: after the rows age out, the IP is allowed again",
      "error=credentials", location(afterWindow), /error=credentials/.test(location(afterWindow)));
  }

  /* ── QA-I (required c): success releases only its own rows ──────── */
  {
    const ip = "10.9.0.1";
    const accountKey = createHash("sha256").update(`login|alice|${ip}`).digest("hex");
    for (let i = 0; i < 3; i++) await signIn("alice", "wrong-before", ip);
    // fire the correct login, then wait until its reservation row is visible in the DB
    // before firing the wrong one → the wrong one is guaranteed a HIGHER row id
    const correct = signIn("alice", PASSWORD, ip);
    for (let i = 0; i < 200; i++) {
      if (await count("kind='login' and key_hash=$1", [accountKey]) >= 4) break;
      await delay(3);
    }
    const wrong = signIn("alice", "wrong-concurrent", ip);
    const [rc, rw] = await Promise.all([correct, wrong]);
    const rows = await count("kind='login' and key_hash=$1", [accountKey]);
    record("I1 success does not delete a concurrent later reservation",
      "correct=303, later wrong row survives (1 row left)",
      `correct=${rc.status}, wrong=${location(rw)}, rows=${rows}`,
      rc.status === 303 && /credentials/.test(location(rw)) && rows === 1);
    // max still enforced afterwards: 4 more failures reach the cap, next is locked
    for (let i = 0; i < 4; i++) await signIn("alice", "wrong-after", ip);
    const sixth = await signIn("alice", "wrong-after", ip);
    record("I2 after release, the cap is still enforced (no over-issue)",
      "error=locked&wait≈60", location(sixth),
      /error=locked/.test(location(sixth)) && waitOf(sixth) >= 55 && waitOf(sixth) <= 60);
  }

  console.log("\n===== SUMMARY =====");
  for (const t of table) console.log(`${t.ok ? "PASS" : "FAIL"}  ${t.name}`);
  const failed = table.filter(t => !t.ok).length;
  console.log(`${table.length - failed}/${table.length} cases passed`);
  if (failed) process.exitCode = 1;
} finally {
  try { if (server && server.exitCode === null) { const stopped = once(server, "exit"); server.kill(); await Promise.race([stopped, delay(10_000)]); } } catch {}
  try { await client.end(); } catch {}
  try { await Promise.race([cluster.stop(), delay(60_000)]); } catch {}
}
