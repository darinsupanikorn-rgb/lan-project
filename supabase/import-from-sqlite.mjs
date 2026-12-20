/**
 * ย้ายข้อมูลจาก SQLite ในเครื่อง → Supabase (REST, service role key)
 * ใช้: node supabase/import-from-sqlite.mjs
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";

const env = {};
for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
  const clean = line.trim();
  if (!clean || clean.startsWith("#") || !clean.includes("=")) continue;
  const i = clean.indexOf("=");
  env[clean.slice(0, i).trim()] = clean.slice(i + 1).trim();
}

const URL = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) throw new Error("ต้องมี NEXT_PUBLIC_SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY ใน .env");

const db = new DatabaseSync("data/silanakhon.db");

// กันแถวกำพร้า (ข้อมูลทดสอบที่เคยถูกลบไม่ครบ)
const ids = (table) => new Set(db.prepare(`SELECT id FROM ${table}`).all().map((r) => r.id));
const userIds = ids("users");
const projectIds = ids("projects");
const gameIds = ids("games");
const entryIds = ids("game_entries");

const FILTERS = {
  projects: (r) => userIds.has(r.author_id),
  project_links: (r) => projectIds.has(r.project_id),
  likes: (r) => projectIds.has(r.project_id) && userIds.has(r.user_id),
  comments: (r) => projectIds.has(r.project_id) && userIds.has(r.user_id),
  follows: (r) => userIds.has(r.follower_id) && userIds.has(r.following_id),
  messages: (r) => userIds.has(r.from_id) && userIds.has(r.to_id),
  games: (r) => projectIds.has(r.project_id),
  game_entries: (r) => gameIds.has(r.game_id) && projectIds.has(r.project_id) && userIds.has(r.user_id),
  game_votes: (r) => gameIds.has(r.game_id) && userIds.has(r.voter_id) && entryIds.has(r.entry_id),
  game_plays: (r) => gameIds.has(r.game_id) && userIds.has(r.user_id),
  profile_ratings: (r) => userIds.has(r.rater_id) && userIds.has(r.target_id),
  ai_messages: (r) => userIds.has(r.user_id),
  forks: (r) => userIds.has(r.user_id) && projectIds.has(r.project_id),
};

// ลำดับตาม foreign key
const ORDER = [
  "users",
  "projects",
  "project_links",
  "likes",
  "comments",
  "follows",
  "messages",
  "reports",
  "news",
  "games",
  "game_entries",
  "game_votes",
  "game_plays",
  "profile_ratings",
  "ai_messages",
  "forks",
];

for (const table of ORDER) {
  const raw = db.prepare(`SELECT * FROM ${table}`).all().map((r) => ({ ...r }));
  const filter = FILTERS[table];
  const rows = filter ? raw.filter(filter) : raw;
  const skipped = raw.length - rows.length;

  // project_links ใช้ bigserial ของ Supabase เอง ไม่ต้องยก id มา
  if (table === "project_links") for (const r of rows) delete r.id;

  if (!rows.length) {
    console.log(`${table}: 0 (ข้าม)`);
    continue;
  }

  const res = await fetch(`${URL}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rows),
  });

  if (!res.ok) {
    console.log(`${table}: ERROR ${res.status} ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`${table}: ${rows.length} แถว${skipped ? ` (ข้ามกำพร้า ${skipped})` : ""}`);
}

console.log("เสร็จ");
