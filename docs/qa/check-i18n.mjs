/*
 * ตรวจระบบสองภาษา (src/i18n) — ไม่ต้องเปิดเซิร์ฟเวอร์: node docs/qa/check-i18n.mjs
 * ใส่ URL ต่อท้ายเพื่อตรวจหน้าเว็บจริงด้วย (ต้องทำทุกครั้งที่อัปเกรด Next เพราะอ่านคุกกี้ผ่านโมดูลภายในของ Next)
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../../src/i18n/core.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { createTranslator, translateProps } = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);
const dict = JSON.parse(readFileSync(new URL("../../src/i18n/en.json", import.meta.url), "utf8"));
const t = createTranslator(dict);

assert.equal(t("หน้าแรก"), "Home");
assert.equal(t(" หน้าแรก "), " Home ");
assert.equal(t("5 วันที่แล้ว"), "5 d ago");
assert.equal(t("28 ธ.ค. 69"), "28 Dec 2026");
assert.equal(t("28 ธ.ค. 2569"), "28 Dec 2026");
assert.equal(t("๑๓ โปรเจค"), "13 projects");
assert.equal(t("· การเงิน"), "· Finance");
// เนื้อหาที่ผู้ใช้เขียนต้องไม่ถูกแก้
for (const own of ["ทำมา 5 ปี แล้วครับ", "รอมาหลาย วันที่แล้ว", "ผ่านมา ๕ ปี สนุกมาก", "· ข้อหนึ่ง", "หน้าแรกสวยดี"]) assert.equal(t(own), own);
// <option> ที่ไม่มี value ต้องส่งค่าเดิม
assert.deepEqual(translateProps("option", { children: "เกม" }, t), { children: "Games", value: "เกม" });
const untouched = { children: "hello", className: "x" };
assert.equal(translateProps("p", untouched, t), untouched);
// ตัวแปรใน en ต้องมีครบตามคีย์ไทย
for (const [th, en] of Object.entries(dict)) {
  const slots = (s) => [...new Set([...s.matchAll(/\{#?(\d)\}/g)].map((m) => m[1]))].sort().join();
  assert.equal(slots(en), slots(th), th);
}
console.log(`dictionary ok (${Object.keys(dict).length})`);

const base = process.argv[2];
if (base) {
  const page = async (cookie) => (await fetch(base, { headers: { cookie } })).text();
  const [th, en] = await Promise.all([page(""), page("lan_lang=en")]);
  assert.match(th, /<html[^>]*lang="th"/);
  assert.match(th, />หน้าแรก</);
  assert.match(en, /<html[^>]*lang="en"/);
  assert.match(en, />Home</);
  console.log("live page ok");
}
