import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function resolveTsFile(baseDir, spec) {
  let target;
  if (spec.startsWith("@/")) {
    target = path.join(ROOT, "src", spec.slice(2));
  } else if (spec.startsWith(".")) {
    target = path.resolve(baseDir, spec);
  } else {
    return null;
  }

  for (const candidate of [
    target,
    `${target}.ts`,
    `${target}.tsx`,
    path.join(target, "index.ts"),
  ]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function loadTsModule(relPath, mocks = {}, envOverrides = null) {
  const cache = new Map();
  const prevEnv = {};
  if (envOverrides) {
    for (const [k, v] of Object.entries(envOverrides)) {
      prevEnv[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  function loadFile(absPath) {
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const source = fs.readFileSync(absPath, "utf8");
    const { outputText } = ts.transpileModule(source, {
      fileName: absPath,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });

    const mod = { exports: {} };
    cache.set(absPath, mod);
    const dir = path.dirname(absPath);

    const localRequire = (spec) => {
      if (Object.prototype.hasOwnProperty.call(mocks, spec)) {
        return mocks[spec];
      }
      const resolved = resolveTsFile(dir, spec);
      if (resolved) return loadFile(resolved);
      return require(spec);
    };

    const fn = vm.runInThisContext(
      `(function (exports, require, module, __filename, __dirname) { ${outputText}\n})`,
      { filename: absPath },
    );
    fn(mod.exports, localRequire, mod, absPath, dir);
    return mod.exports;
  }

  try {
    return loadFile(path.join(ROOT, relPath));
  } finally {
    if (envOverrides) {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  }
}

const mockNextServer = {
  NextResponse: {
    json(body, init = {}) {
      return new Response(JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { "content-type": "application/json" },
      });
    },
  },
};

test("toPg converts only unquoted SQL placeholders and enforces parameter count", async () => {
  const queries = [];
  class FakePool {
    on() {}
    async query(text, args = []) {
      queries.push({ text, args });
      return { rows: [{ ok: 1 }], rowCount: 1 };
    }
    async connect() {
      return { query: this.query.bind(this), release() {} };
    }
  }

  delete globalThis.__silaPool;
  const dbMod = loadTsModule("src/lib/db.ts", {
    pg: {
      Pool: FakePool,
      types: { setTypeParser() {} },
    },
  });

  // 1. Plain placeholders
  assert.deepEqual(dbMod.toPg("SELECT * FROM users WHERE id = ? AND banned = ?"), {
    text: "SELECT * FROM users WHERE id = $1 AND banned = $2",
    count: 2,
  });

  // 2. Single quotes (including escaped '' quotes), double quotes, comments, dollar quotes
  const trickySql = [
    `SELECT '?' AS lit, 'it''s ? ok' AS esc, "col?name" FROM users`,
    `-- line comment with ? placeholder`,
    `/* block ? comment ? */`,
    `WHERE bio <> $$dollar ? body$$ AND id = ? AND role = $tag$?role?$tag$ AND age > ?`,
  ].join("\n");

  const parsed = dbMod.toPg(trickySql);
  assert.equal(parsed.count, 2);
  assert.ok(parsed.text.includes(`'?' AS lit`));
  assert.ok(parsed.text.includes(`'it''s ? ok' AS esc`));
  assert.ok(parsed.text.includes(`"col?name"`));
  assert.ok(parsed.text.includes(`$$dollar ? body$$`));
  assert.ok(parsed.text.includes(`$tag$?role?$tag$`));
  assert.ok(parsed.text.includes(`id = $1`));
  assert.ok(parsed.text.includes(`age > $2`));

  // 3. Parameter count mismatch throws before hitting pg client
  const stmt = dbMod.db.prepare("SELECT * FROM users WHERE id = ? AND email = ?");
  await assert.rejects(() => stmt.get("only-one-arg"), /SQL parameter count mismatch: expected 2, received 1/);
  await assert.rejects(() => stmt.run("a", "b", "c"), /SQL parameter count mismatch: expected 2, received 3/);

  const okRow = await stmt.get("u1", "a@example.com");
  assert.deepEqual(okRow, { ok: 1 });
  delete globalThis.__silaPool;
});

test("server-only guard throws when window exists in global scope", () => {
  assert.doesNotThrow(() => loadTsModule("src/lib/server-only.ts"));
  globalThis.window = {};
  try {
    assert.throws(
      () => loadTsModule("src/lib/server-only.ts"),
      /Server-only module cannot be imported in a browser bundle/,
    );
  } finally {
    delete globalThis.window;
  }
});

test("verifyCronRequest enforces CRON_SECRET in constant time and fails closed in production", async () => {
  const cronAuth = loadTsModule("src/lib/cron-auth.ts", {
    "next/server": mockNextServer,
  });

  assert.equal(cronAuth.constantTimeEqual("Bearer secret-123", "Bearer secret-123"), true);
  assert.equal(cronAuth.constantTimeEqual("Bearer secret-123", "Bearer secret-124"), false);
  assert.equal(cronAuth.constantTimeEqual("short", "much-longer-secret-value"), false);

  const prevSecret = process.env.CRON_SECRET;
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.CRON_SECRET = "top-secret-cron-token";
    process.env.NODE_ENV = "production";

    const missing = cronAuth.verifyCronRequest(new Request("https://example.com/api/cron/check-links"));
    assert.equal(missing?.status, 401);

    const wrong = cronAuth.verifyCronRequest(
      new Request("https://example.com/api/cron/check-links", {
        headers: { authorization: "Bearer wrong-token" },
      }),
    );
    assert.equal(wrong?.status, 401);

    const valid = cronAuth.verifyCronRequest(
      new Request("https://example.com/api/cron/check-links", {
        headers: { authorization: "Bearer top-secret-cron-token" },
      }),
    );
    assert.equal(valid, null);

    // Fail-closed in production when CRON_SECRET is empty
    delete process.env.CRON_SECRET;
    const unconfiguredProd = cronAuth.verifyCronRequest(
      new Request("https://example.com/api/cron/check-links"),
    );
    assert.equal(unconfiguredProd?.status, 401);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
  }
});

test("URL, SSRF, and local redirect path guards block private networks and open redirects", () => {
  const links = loadTsModule("src/lib/links.ts");
  const safePath = loadTsModule("src/lib/safe-path.ts");

  // Private / internal hosts blocked
  for (const badHost of [
    "localhost",
    "api.localhost",
    "db.internal",
    "printer.local",
    "intranet",
    "127.0.0.1",
    "10.0.0.5",
    "172.16.5.4",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "2130706433",
    "::1",
    "[::1]",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
  ]) {
    assert.equal(links.isPrivateHost(badHost), true, `expected ${badHost} to be private`);
  }

  for (const pubHost of ["lanprojects.com", "github.com", "8.8.8.8", "1.1.1.1"]) {
    assert.equal(links.isPrivateHost(pubHost), false, `expected ${pubHost} to be public`);
  }

  assert.equal(links.isValidProjectUrl("https://github.com/org/repo"), true);
  assert.equal(links.isValidProjectUrl("/play/math-battle"), true);
  assert.equal(links.isValidProjectUrl("http://github.com/org/repo"), false);
  assert.equal(links.isValidProjectUrl("javascript:alert(1)"), false);
  assert.equal(links.isValidProjectUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(links.isValidProjectUrl("//evil.example.com"), false);
  assert.equal(links.isValidProjectUrl("/\\evil.example.com"), false);

  assert.equal(links.isUploadFilePath("/uploads/video-123.mp4"), true);
  assert.equal(links.isUploadFilePath("/p/../uploads/video-123.mp4"), true);
  assert.equal(links.isUploadFilePath("https://example.com/uploads/video.mp4"), false);

  assert.equal(links.sanitizeExternalHref("http://example.com/app"), "https://example.com/app");
  assert.equal(links.sanitizeExternalHref("javascript:alert(1)"), "");
  assert.equal(links.sanitizeExternalHref("https://127.0.0.1:8080/"), "");

  assert.equal(safePath.safeLocalPath("/settings?saved=1"), "/settings?saved=1");
  assert.equal(safePath.safeLocalPath("//evil.com"), "");
  assert.equal(safePath.safeLocalPath("/\\evil.com"), "");
  assert.equal(safePath.safeLocalPath("https://evil.com"), "");
});

test("rate-limit exponential backoff and sliding-window formulas are accurate", () => {
  const rl = loadTsModule("src/lib/rate-limit.ts");

  assert.equal(rl.cooldownRemaining(4, 5, rl.LOGIN_POLICY), 0);
  assert.equal(rl.cooldownRemaining(5, 10, rl.LOGIN_POLICY), 50);
  assert.equal(rl.cooldownRemaining(6, 20, rl.LOGIN_POLICY), 100);
  assert.equal(rl.cooldownRemaining(20, 0, rl.LOGIN_POLICY), rl.LOGIN_POLICY.capSec);

  assert.equal(rl.windowRemaining(4, 100, rl.REGISTER_IP), 0);
  assert.equal(rl.windowRemaining(5, 600, rl.REGISTER_IP), 3000);
  assert.equal(rl.formatWait(45), "45 วินาที");
  assert.equal(rl.formatWait(125), "3 นาที");
});

test("packaged /uploads static allowlist matches on-disk files and excludes user uploads", () => {
  const cat = loadTsModule("src/lib/categoryImages.ts");

  assert.ok(cat.PACKAGED_UPLOAD_FILES.length >= 16);
  for (const name of cat.PACKAGED_UPLOAD_FILES) {
    assert.equal(cat.isPackagedUploadFile(name), true);
    const full = path.join(ROOT, "public", "uploads", name);
    assert.equal(fs.existsSync(full), true, `missing packaged asset: public/uploads/${name}`);
  }

  // Arbitrary category-* or user upload filenames must NOT bypass /api/media ACL
  assert.equal(cat.isPackagedUploadFile("category-private-leak.webp"), false);
  assert.equal(cat.isPackagedUploadFile("image-u0123456789ab-uuid.webp"), false);
});

test("supabase/schema.sql and supabase/lockdown-app-tables.sql have 100% public table parity", () => {
  const schemaSql = fs.readFileSync(path.join(ROOT, "supabase", "schema.sql"), "utf8");
  const lockdownSql = fs.readFileSync(
    path.join(ROOT, "supabase", "lockdown-app-tables.sql"),
    "utf8",
  );

  const schemaTables = new Set();
  const createRe = /create\s+table\s+if\s+not\s+exists\s+(?:public\.)?([a-z0-9_]+)\s*\(/gi;
  for (const m of schemaSql.matchAll(createRe)) {
    schemaTables.add(m[1].toLowerCase());
  }

  const arrayMatch = lockdownSql.match(/FOREACH\s+name\s+IN\s+ARRAY\s+ARRAY\[([\s\S]*?)\]\s+LOOP/i);
  assert.ok(arrayMatch, "lockdown FOREACH ARRAY block must exist");
  const lockdownTables = new Set(
    Array.from(arrayMatch[1].matchAll(/'([a-z0-9_]+)'/g), (m) => m[1].toLowerCase()),
  );

  const missingInLockdown = [...schemaTables].filter((t) => !lockdownTables.has(t)).sort();
  const extraInLockdown = [...lockdownTables].filter((t) => !schemaTables.has(t)).sort();

  assert.deepEqual(
    missingInLockdown,
    [],
    `Tables in schema.sql missing from lockdown-app-tables.sql: ${missingInLockdown.join(", ")}`,
  );
  assert.deepEqual(
    extraInLockdown,
    [],
    `Tables in lockdown-app-tables.sql missing from schema.sql: ${extraInLockdown.join(", ")}`,
  );
  assert.ok(lockdownTables.has("feedback"), "feedback table must be locked down");
});

test("private profile metadata and signup conflict responses prevent identity enumeration", () => {
  const profilePage = fs.readFileSync(
    path.join(ROOT, "src", "app", "u", "[username]", "page.tsx"),
    "utf8",
  );
  const metaSection = profilePage.split("export default async function ProfilePage")[0];
  const privateGuardIdx = metaSection.indexOf("if (!isPublic)");
  const firstNameLeakIdx = metaSection.indexOf("dev.name");
  assert.ok(privateGuardIdx !== -1, "generateMetadata must guard !isPublic");
  assert.ok(
    privateGuardIdx < firstNameLeakIdx,
    "generateMetadata must return generic metadata for !isPublic before referencing dev.name",
  );

  const authActions = fs.readFileSync(
    path.join(ROOT, "src", "lib", "actions", "auth.ts"),
    "utf8",
  );
  assert.equal(
    authActions.includes('"emailTaken"'),
    false,
    "registerImpl must not emit distinct emailTaken error code",
  );

  const regForm = fs.readFileSync(
    path.join(ROOT, "src", "components", "RegisterForm.tsx"),
    "utf8",
  );
  assert.ok(
    regForm.includes("taken: CONFLICT_MSG") && regForm.includes("emailTaken: CONFLICT_MSG"),
    "RegisterForm must use a unified conflict message",
  );
});
