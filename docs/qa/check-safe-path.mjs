// Unit check: src/lib/safe-path.ts (กัน open redirect ด้วย backslash/ช่องว่าง)
// Run: node docs/qa/check-safe-path.mjs  (Node 24 — type stripping inbuilt)
import assert from "node:assert/strict";
import { isSafeLocalPath, safeLocalPath, sanitizeNext } from "../../src/lib/safe-path.ts";

const safe = ["/", "/feedback", "/p/abc", "/ai?q=1", "/settings#account", "/u/qauser"];
const unsafe = [
  "",
  "https://evil.example",
  "http://evil.example/",
  "//evil.com",
  "///evil.com",
  "/\\evil.example",
  "/\\evil.com",
  "/\\/evil.com",
  "/\tevil",
  "/ evil",
  " /feedback",
  "/feedback\n",
  "/feedback\r\nSet-Cookie: x=1",
  "/feedback\u0000",
  "javascript:alert(1)",
  "feedback",
];

for (const p of safe) {
  assert.equal(isSafeLocalPath(p), true, `should be safe: ${JSON.stringify(p)}`);
  assert.equal(safeLocalPath(p), p, `should keep: ${JSON.stringify(p)}`);
  assert.equal(sanitizeNext(p), p, `sanitizeNext should keep: ${JSON.stringify(p)}`);
}
for (const p of unsafe) {
  assert.equal(isSafeLocalPath(p), false, `should be unsafe: ${JSON.stringify(p)}`);
  assert.equal(safeLocalPath(p), "", `should reject: ${JSON.stringify(p)}`);
  assert.equal(sanitizeNext(p), "", `sanitizeNext should reject: ${JSON.stringify(p)}`);
}
assert.equal(safeLocalPath(null), "");
assert.equal(safeLocalPath(undefined), "");

console.log(`PASS safe-path: ${safe.length} safe + ${unsafe.length} unsafe + null/undefined`);
