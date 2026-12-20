import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { db, now } from "@/lib/db";
import { isPrivateHost } from "@/lib/links";

export const dynamic = "force-dynamic";

const UA = "LanProject-LinkChecker/1.0";
const MAX_REDIRECTS = 3;

/**
 * URL ปลอดภัยที่จะให้เซิร์ฟเวอร์ยิงไปไหม (กัน SSRF):
 * ต้องเป็น http(s) สาธารณะ และทุก IP ที่ชื่อโดเมน resolve ได้ต้องไม่ใช่เครือข่ายภายใน
 */
async function isSafeTarget(raw: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (isPrivateHost(url.hostname)) return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return true; // IP ตรง ๆ ผ่าน isPrivateHost มาแล้ว
  try {
    const addrs = await lookup(host, { all: true, verbatim: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateHost(a.address));
  } catch {
    return false;
  }
}

/**
 * ยิง request แบบไม่ตาม redirect อัตโนมัติ — ตามเองทีละขั้น และตรวจปลายทางทุกขั้น
 * (เดิม redirect: "follow" ทำให้ลิงก์ภายนอกที่ redirect เข้าเครือข่ายภายในหลุดได้)
 */
async function safeFetch(url: string, init: RequestInit): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await isSafeTarget(current))) return null;
    const c = new AbortController();
    const timer = setTimeout(() => c.abort(), 8000);
    try {
      const res = await fetch(current, { ...init, redirect: "manual", signal: c.signal });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        current = new URL(res.headers.get("location")!, current).href;
        continue;
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** ตรวจลิงก์ใช้งานจริง (เฉพาะ URL ภายนอก http(s)) — HEAD ก่อน, ไม่ผ่านค่อย GET แบบช่วงไบต์แรก */
async function checkOne(url: string): Promise<boolean> {
  try {
    const head = await safeFetch(url, { method: "HEAD", headers: { "user-agent": UA } });
    if (!head) return false;
    if (head.ok) return true;
    if (head.status !== 405 && head.status !== 501) return false;
  } catch {
    // HEAD ไม่ผ่าน (เครือข่าย/timeout) — ลอง GET ต่อด้านล่าง
  }
  try {
    const get = await safeFetch(url, {
      method: "GET",
      headers: { "user-agent": UA, range: "bytes=0-0" },
    });
    if (!get) return false;
    await get.body?.cancel();
    return get.ok || get.status === 206;
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (secret) {
    if (req.headers.get("authorization") !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "cron secret not configured" }, { status: 401 });
  }

  const rows = await db
    .prepare(
      `SELECT p.id AS project_id, l.href
       FROM projects p
       JOIN project_links l ON l.project_id = p.id AND l.kind = 'live'
       WHERE l.href LIKE 'http%'
       ORDER BY p.link_checked_at ASC NULLS FIRST
       LIMIT 100`,
    )
    .all<{ project_id: string; href: string }>();

  // หนึ่งโปรเจคเช็คจากลิงก์ live อันแรกที่เจอ
  const seen = new Map<string, string>();
  for (const r of rows) if (!seen.has(r.project_id)) seen.set(r.project_id, r.href);
  const targets = [...seen.entries()].map(([projectId, href]) => ({ projectId, href }));

  let ok = 0;
  let dead = 0;
  for (let i = 0; i < targets.length; i += 5) {
    const batch = targets.slice(i, i + 5);
    const results = await Promise.all(
      batch.map(async (t) => ({ ...t, alive: await checkOne(t.href) })),
    );
    for (const r of results) {
      const status = r.alive ? "ok" : "dead";
      if (r.alive) ok++; else dead++;
      await db
        .prepare("UPDATE projects SET link_status = ?, link_checked_at = ? WHERE id = ?")
        .run(status, now(), r.projectId);
    }
  }

  if (targets.length > 0) {
    revalidateTag("home-feed", "max");
  }

  return NextResponse.json({ checked: targets.length, ok, dead });
}
