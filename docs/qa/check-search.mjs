/*
 * วัดคุณภาพการค้นหาจากชุดคำถามใน search-cases.json (ไม่ต้องมีฐานข้อมูล)
 *   node docs/qa/check-search.mjs      เติม --all เพื่อดูทุกข้อ
 * ตกถ้าคำตอบที่ถูกไม่อยู่ใน 5 อันดับแรก หรืออันดับ 1 ถูกน้อยกว่า 95%
 */
import fs from "node:fs";
import { rankProjects } from "../../src/lib/search.ts";

const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), "utf8"));
const docs = read("search-corpus.json").map((d) => ({ ...d, id: d.slug }));
const cases = read("search-cases.json");
let asked = 0, first = 0, top5 = 0, noise = 0;

for (const [query, expected] of Object.values(cases).flat()) {
  if (!expected) continue;
  const got = rankProjects(query, docs).map((h) => h.doc.slug);
  if (!expected.length) {
    if (got.length) {
      noise++;
      console.log("ไม่ควรเจอ", query, got.slice(0, 3).join(", "));
    }
    continue;
  }
  asked++;
  const isFirst = expected.includes(got[0]);
  const in5 = got.slice(0, 5).some((s) => expected.includes(s));
  if (isFirst) first++;
  if (in5) top5++;
  if (!isFirst || process.argv.includes("--all")) {
    console.log(isFirst ? "ถูก" : in5 ? "ต่ำไป" : "พลาด", query, got.slice(0, 4).join(", "));
  }
}

console.log({ asked, first, top5, noise });
if (top5 < asked || first < asked * 0.95) process.exit(1);
