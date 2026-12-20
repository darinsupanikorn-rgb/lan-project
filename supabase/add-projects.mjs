/**
 * เพิ่มโปรเจคจากไฟล์ JSON เข้า Supabase
 * ใช้: node supabase/add-projects.mjs supabase/round1.json
 *
 * แต่ละรายการ:
 * { slug, title, tagline, description, problem, category, tech[], features[], links[{kind,label,href}] }
 */
import fs from "node:fs";

const env = {};
for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const s = line.trim();
  if (!s || s.startsWith("#") || !s.includes("=")) continue;
  const i = s.indexOf("=");
  env[s.slice(0, i).trim()] = s.slice(i + 1).trim();
}

const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const H = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  "Content-Type": "application/json",
};

const file = process.argv[2];
if (!file) throw new Error("ต้องระบุไฟล์ JSON");
const entries = JSON.parse(fs.readFileSync(file, "utf8"));

const AUTHOR = "solodev";
const ts = new Date().toISOString();
let i = 0;

for (const e of entries) {
  const existing = await (
    await fetch(`${URL}/rest/v1/projects?slug=eq.${encodeURIComponent(e.slug)}&select=id`, {
      headers: H,
    })
  ).json();

  const fields = {
    title: e.title,
    tagline: e.tagline,
    description: e.description ?? e.tagline,
    problem: e.problem ?? "",
    category: e.category,
    status: e.status ?? "live",
    free: 1,
    gradient: "g" + ((i++ % 8) + 1),
    updated_at: ts,
    tech: JSON.stringify(e.tech ?? []),
    features: JSON.stringify(e.features ?? []),
  };

  let id;
  if (existing.length) {
    id = existing[0].id;
    const res = await fetch(`${URL}/rest/v1/projects?id=eq.${id}`, {
      method: "PATCH",
      headers: H,
      body: JSON.stringify(fields),
    });
    if (!res.ok) throw new Error(e.slug + " PATCH " + res.status + " " + (await res.text()).slice(0, 200));
    console.log(`${e.slug}: อัปเดต`);
  } else {
    id = crypto.randomUUID();
    const res = await fetch(`${URL}/rest/v1/projects`, {
      method: "POST",
      headers: H,
      body: JSON.stringify({
        id,
        slug: e.slug,
        author_id: AUTHOR,
        published_at: ts,
        pinned: 0,
        ...fields,
      }),
    });
    if (!res.ok) throw new Error(e.slug + " POST " + res.status + " " + (await res.text()).slice(0, 200));
    console.log(`${e.slug}: เพิ่มใหม่`);
  }

  // ลิงก์: เอาของเก่าออกแล้วใส่ใหม่
  await fetch(`${URL}/rest/v1/project_links?project_id=eq.${id}`, { method: "DELETE", headers: H });
  for (const l of e.links ?? []) {
    const res = await fetch(`${URL}/rest/v1/project_links`, {
      method: "POST",
      headers: H,
      body: JSON.stringify({ project_id: id, kind: l.kind, label: l.label, href: l.href }),
    });
    if (!res.ok) throw new Error(e.slug + " link " + res.status);
  }
}

console.log(`เสร็จ ${entries.length} โปรเจค`);
