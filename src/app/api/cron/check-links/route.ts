import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { cleanupExpiredRecords } from "@/lib/cleanup";
import { verifyCronRequest } from "@/lib/cron-auth";
import { db, now } from "@/lib/db";
import { isPrivateHost } from "@/lib/links";

export const dynamic = "force-dynamic";

const UA = "LanProject-LinkChecker/1.0";
const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 8_000;

type PinnedAddress = { address: string; family: 4 | 6; host: string };

/**
 * ตรวจและ pin IP ปลายทางในขั้นตอนเดียว (ป้องกัน SSRF + DNS Rebinding TOCTOU):
 * - ต้องเป็น http(s) สาธารณะ ไม่มี user:pass
 * - ทุก IP ที่โดเมน resolve ได้ต้องไม่ใช่เครือข่ายภายใน
 * - คืน IP ที่ผ่านการตรวจแล้วเพื่อบังคับให้ socket เชื่อมต่อไปยัง IP นั้นโดยตรงโดยไม่ resolve ซ้ำ
 */
async function resolveSafeTarget(raw: string): Promise<{ url: URL; pinned: PinnedAddress } | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (isPrivateHost(url.hostname)) return null;

  const host = url.hostname.replace(/^\[|\]$/g, "");
  const literalFamily = isIP(host);
  if (literalFamily === 4 || literalFamily === 6) {
    return { url, pinned: { address: host, family: literalFamily, host } };
  }

  try {
    const addrs = await lookup(host, { all: true, verbatim: true });
    if (!addrs.length || !addrs.every((a) => !isPrivateHost(a.address))) return null;
    const first = addrs[0];
    return {
      url,
      pinned: {
        address: first.address,
        family: first.family === 6 ? 6 : 4,
        host,
      },
    };
  } catch {
    return null;
  }
}

type ProbeResponse = { status: number; location: string | null };

function requestPinned(
  url: URL,
  pinned: PinnedAddress,
  method: "HEAD" | "GET",
  extraHeaders: Record<string, string> = {},
): Promise<ProbeResponse> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const mod = isHttps ? https : http;
    const req = mod.request(
      {
        protocol: url.protocol,
        hostname: pinned.host,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method,
        headers: {
          "user-agent": UA,
          host: url.host,
          connection: "close",
          ...extraHeaders,
        },
        servername: isIP(pinned.host) ? undefined : pinned.host,
        family: pinned.family,
        lookup: (_hostname, opts, cb) => {
          if (opts && typeof opts === "object" && "all" in opts && opts.all) {
            cb(null, [{ address: pinned.address, family: pinned.family }]);
          } else {
            cb(null, pinned.address, pinned.family);
          }
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const locHeader = res.headers.location;
        const location = Array.isArray(locHeader) ? locHeader[0] ?? null : locHeader ?? null;
        res.resume();
        res.destroy();
        resolve({ status, location });
      },
    );

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error("link check timeout"));
    });
    req.on("error", reject);
    req.end();
  });
}

/**
 * ยิง request แบบไม่ตาม redirect อัตโนมัติ — ตามเองทีละขั้นและตรวจ+pin IP ใหม่ทุก hop
 */
async function safeProbe(
  rawUrl: string,
  method: "HEAD" | "GET",
  headers: Record<string, string> = {},
): Promise<number | null> {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const resolved = await resolveSafeTarget(current);
    if (!resolved) return null;
    const res = await requestPinned(resolved.url, resolved.pinned, method, headers);
    if (res.status >= 300 && res.status < 400 && res.location) {
      current = new URL(res.location, resolved.url).href;
      continue;
    }
    return res.status;
  }
  return null;
}

/** ตรวจลิงก์ใช้งานจริง (เฉพาะ URL ภายนอก http(s)) — HEAD ก่อน, ไม่ผ่านค่อย GET แบบช่วงไบต์แรก */
async function checkOne(url: string): Promise<boolean> {
  try {
    const headStatus = await safeProbe(url, "HEAD");
    if (headStatus === null) return false;
    if (headStatus >= 200 && headStatus < 300) return true;
    if (headStatus !== 405 && headStatus !== 501) return false;
  } catch {
    // HEAD ไม่ผ่าน (เครือข่าย/timeout) — ลอง GET ต่อด้านล่าง
  }
  try {
    const getStatus = await safeProbe(url, "GET", { range: "bytes=0-0" });
    if (getStatus === null) return false;
    return (getStatus >= 200 && getStatus < 300) || getStatus === 206;
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const denied = verifyCronRequest(req);
  if (denied) return denied;

  // ล้างข้อมูลชั่วคราวที่หมดอายุ (sessions / login_attempts / game_sessions / project_ping_dedupes)
  const cleaned = await cleanupExpiredRecords();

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
      if (r.alive) ok++;
      else dead++;
      await db
        .prepare("UPDATE projects SET link_status = ?, link_checked_at = ? WHERE id = ?")
        .run(status, now(), r.projectId);
    }
  }

  if (targets.length > 0) {
    revalidateTag("home-feed", "max");
  }

  return NextResponse.json({ checked: targets.length, ok, dead, cleaned });
}
