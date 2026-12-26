// Unit check: digest cursor rotation (F-3/F-4) + pure digest behaviour
// Run: node docs/qa/check-digest-cursor.mjs  (Node 24 — type stripping inbuilt)
import assert from "node:assert/strict";
import { buildDigest, dedupeEvents, orderDigestUsers, runDigest } from "../../src/lib/digest.ts";

const events = [
  { key: "like:p1:u1:2026-12-26T01:00:00.000Z", type: "like", actorName: "<script>alert(1)</script>", projectTitle: "Proj <b>X</b>", projectSlug: "x", at: "2026-12-26T01:00:00.000Z" },
  { key: "comment:c1", type: "comment", actorName: "Mallory", projectTitle: "Proj", projectSlug: "x", body: "hello <img src=x onerror=alert(1)>", at: "2026-12-26T02:00:00.000Z" },
  { key: "follow:u1:2026-12-26T03:00:00.000Z", type: "follow", actorName: "Bob", at: "2026-12-26T03:00:00.000Z" },
  { key: "like:p1:u1:2026-12-26T01:00:00.000Z", type: "like", actorName: "dup", at: "2026-12-26T01:00:00.000Z" },
];

/* 1) dedupe + buildDigest (escaping) — เดิมต้องผ่าน */
const deduped = dedupeEvents(events);
assert.equal(deduped.length, 3);
assert.deepEqual(deduped.map((e) => e.at), [
  "2026-12-26T03:00:00.000Z",
  "2026-12-26T02:00:00.000Z",
  "2026-12-26T01:00:00.000Z",
]);
const msg = buildDigest({ id: "u1", username: "qauser", email: "q@example.com", cursor: null }, events, "https://lanprojects.com/");
assert.equal(msg.count, 3);
assert.equal(msg.latestAt, "2026-12-26T03:00:00.000Z");
assert.equal(msg.html.includes("<script>alert(1)</script>") || msg.html.includes("<img src=x"), false);
assert.equal(msg.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), true);

/* 2) old semantics: no cursorAt → markSent uses latestAt; fail/empty/no-email */
let marked = null;
const res = await runDigest({
  baseUrl: "https://x.test",
  listUsers: async () => [
    { id: "u1", username: "a", email: "a@x.test", cursor: null },
    { id: "u2", username: "b", email: "  ", cursor: null },
    { id: "u3", username: "c", email: "c@x.test", cursor: null },
  ],
  listEvents: async (u) => (u.id === "u1" ? events : []),
  markSent: async (id, at) => { marked = { id, at }; },
  send: async () => true,
});
assert.deepEqual(res, { users: 3, sent: 1, empty: 1, failed: 0, skippedNoEmail: 1, events: 3 });
assert.deepEqual(marked, { id: "u1", at: "2026-12-26T03:00:00.000Z" });

/* 3) F-4: cursorAt (runAt) must be used as digest_sent_at cursor, not latestAt */
let markedAt = null;
const resCursor = await runDigest({
  baseUrl: "https://x.test",
  cursorAt: "2026-12-26T04:00:00.000Z",
  listUsers: async () => [{ id: "u1", username: "a", email: "a@x.test", cursor: null }],
  listEvents: async () => events,
  markSent: async (_id, at) => { markedAt = at; },
  send: async () => true,
});
assert.equal(resCursor.sent, 1);
assert.equal(markedAt, "2026-12-26T04:00:00.000Z");

/* 4) F-3 starve: seed >limit users without events → next round the user with an event must receive */
const LIMIT = 200;
const state = new Map();
for (let i = 0; i < 205; i++) {
  const id = `u${String(i).padStart(3, "0")}`;
  state.set(id, { id, username: id, email: `${id}@x.test`, cursor: null, checkedAt: null });
}
// target sorts after the seeded users by id → outside first LIMIT batch
state.set("zz-target", { id: "zz-target", username: "target", email: "target@x.test", cursor: null, checkedAt: null });
const sentTo = [];
const round = (runAt) => ({
  baseUrl: "https://x.test",
  limit: LIMIT,
  cursorAt: runAt,
  // emulate notify-digest.listUsers: returns ALL eligible users; runDigest orders/slices
  listUsers: async () => [...state.values()].map((u) => ({ ...u })),
  listEvents: async (u) =>
    u.id === "zz-target"
      ? [{ key: "like:p1:a1:2026-12-26T02:00:00.000Z", type: "like", actorName: "A", projectTitle: "P", projectSlug: "p", at: "2026-12-26T02:00:00.000Z" }]
      : [],
  markSent: async (id, at) => {
    const u = state.get(id);
    if (!u.cursor || u.cursor < at) u.cursor = at;
  },
  markChecked: async (id, at) => { state.get(id).checkedAt = at; },
  send: async (m) => { sentTo.push(m.to); return true; },
});

const r1 = await runDigest(round("2026-12-26T03:00:00.000Z"));
assert.equal(r1.users, LIMIT);
assert.equal(r1.sent, 0);
assert.equal(sentTo.length, 0);
assert.equal(state.get("zz-target").checkedAt, null);

const r2 = await runDigest(round("2026-12-26T04:00:00.000Z"));
assert.equal(r2.users, LIMIT);
assert.equal(r2.sent, 1);
assert.deepEqual(sentTo, ["target@x.test"]);
assert.equal(state.get("zz-target").cursor, "2026-12-26T04:00:00.000Z");
assert.equal(state.get("u194").checkedAt, "2026-12-26T03:00:00.000Z");
assert.equal(state.get("u000").checkedAt, "2026-12-26T04:00:00.000Z");

// rotation: after round 2, every user has been checked at most once per rotation order
const ordered = orderDigestUsers([...state.values()]);
assert.equal(ordered[0].id, "u194"); // oldest checkedAt from round 1 (u000..u199 were checked; u200..u204 + zz in round 2)
assert.equal(ordered.length, 206);

console.log("PASS digest-cursor: dedupe/escaping, cursorAt, starve rotation");
