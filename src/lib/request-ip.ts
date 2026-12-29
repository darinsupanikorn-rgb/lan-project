import { isIP } from "node:net";
import { headers } from "next/headers";

/**
 * แปลงค่า IP ให้เป็นรูปแบบมาตรฐานเดียวสำหรับใช้เป็นคีย์ rate limit:
 * - ถอดวงเล็บเหลี่ยม `[...]` และ zone index (`%eth0`) ของ IPv6
 * - แปลง IPv4-mapped IPv6 (`::ffff:1.2.3.4` หรือ `::ffff:0102:0304`) กลับเป็น IPv4 ปกติ
 *   เพื่อไม่ให้สลับรูปแบบ IPv4/IPv6 เพื่อหลบตัวนับ
 * - จัดกลุ่ม IPv6 ตาม prefix `/64` (4 กลุ่มแรก) เพราะผู้ให้บริการอินเทอร์เน็ตและ VPS แจก `/64`
 *   ต่อเครื่อง/เครือข่าย ทำให้ผู้โจมตีหมุนเลข 64 บิตท้ายได้ไม่จำกัดแม้ไม่ปลอม header
 * - คืน `""` หากไม่ใช่ IPv4/IPv6 ที่ถูกต้องตามมาตรฐาน
 */
export function normalizeIpKey(raw: string): string {
  let s = raw.trim();
  if (!s) return "";

  if (s.startsWith("[")) {
    const close = s.indexOf("]");
    if (close === -1) return "";
    s = s.slice(1, close);
  }
  const zoneIdx = s.indexOf("%");
  if (zoneIdx !== -1) s = s.slice(0, zoneIdx);

  const kind = isIP(s);
  if (kind === 4) {
    return s
      .split(".")
      .map((n) => String(Number(n)))
      .join(".");
  }
  if (kind !== 6) return "";

  const lower = s.toLowerCase();
  if (lower.startsWith("::ffff:")) {
    const tail = lower.slice(7);
    if (isIP(tail) === 4) {
      return tail
        .split(".")
        .map((n) => String(Number(n)))
        .join(".");
    }
  }

  const expanded = expandIpv6(lower);
  if (!expanded) return "";

  // 0:0:0:0:0:ffff:w.x.y.z (รูปเลขฐาน 16 ของ IPv4-mapped IPv6)
  if (
    expanded[0] === "0000" &&
    expanded[1] === "0000" &&
    expanded[2] === "0000" &&
    expanded[3] === "0000" &&
    expanded[4] === "0000" &&
    expanded[5] === "ffff"
  ) {
    const hi = Number.parseInt(expanded[6], 16);
    const lo = Number.parseInt(expanded[7], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }

  // loopback ::1 คงไว้แยกชัดเจน
  if (
    expanded.slice(0, 7).every((g) => g === "0000") &&
    expanded[7] === "0001"
  ) {
    return "::1";
  }

  return `${expanded[0]}:${expanded[1]}:${expanded[2]}:${expanded[3]}::/64`;
}

function expandIpv6(addr: string): string[] | null {
  let working = addr;
  // รองรับ embedded IPv4 ท้าย IPv6 เช่น 2001:db8::192.0.2.1
  const lastColon = working.lastIndexOf(":");
  if (lastColon !== -1 && working.includes(".")) {
    const v4Part = working.slice(lastColon + 1);
    if (isIP(v4Part) !== 4) return null;
    const octets = v4Part.split(".").map((n) => Number(n));
    const g6 = ((octets[0] << 8) | octets[1]).toString(16);
    const g7 = ((octets[2] << 8) | octets[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${g6}:${g7}`;
  }

  const halves = working.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0) return null;

  const groups =
    halves.length === 2
      ? [...left, ...Array<string>(missing).fill("0"), ...right]
      : left;
  if (groups.length !== 8) return null;

  const out: string[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out.push(g.padStart(4, "0"));
  }
  return out;
}

function rightmostForwardedIp(headerValue: string | null): string {
  if (!headerValue) return "";
  // อ่านเฉพาะ segment ขวาสุดที่ proxy ชั้นสุดท้ายเป็นคนต่อท้ายเท่านั้น
  // ห้ามถอยไปอ่าน segment ซ้ายกว่าเมื่อค่าขวาสุดผิดรูปแบบ เพราะฝั่งซ้ายคือค่าที่ client ปลอมได้
  const last = headerValue.split(",").at(-1)?.trim() ?? "";
  return normalizeIpKey(last);
}

/**
 * ดึง IP ของผู้เรียกตามสภาพแวดล้อมของโครงสร้างพื้นฐานจริง เพื่อป้องกันการปลอม Header:
 *  - `TRUST_PROXY=0|false`: โหมดเปิดพอร์ตตรงโดยไม่มี reverse proxy → ไม่เชื่อ header ใดเลย ("local")
 *  - `TRUST_CLOUDFLARE=1|true`: โหมดอยู่หลัง Cloudflare Proxy / Cloudflare Tunnel แบบบังคับ →
 *    ใช้ `cf-connecting-ip` ที่ Cloudflare เขียนทับที่ Edge เสมอ
 *  - `VERCEL=1`: โหมดรันบน Vercel → เชื่อเฉพาะ `x-vercel-forwarded-for` / `x-real-ip` ที่ Vercel Edge เขียนทับ
 *    (ห้ามเชื่อ `x-vercel-forwarded-for` นอก Vercel เด็ดขาด เพราะ `cloudflared`/proxy อื่นไม่ล้าง header นี้)
 *  - นอก Vercel (เช่น `cloudflared` tunnel → `next start`, ALB/nginx, หรือ QA local):
 *    ใช้ `x-forwarded-for` ตัวขวาสุด ซึ่ง `cloudflared` และ reverse proxy มาตรฐานต่อท้ายด้วย IP จริงเสมอ
 *    โดยไม่เชื่อ `x-real-ip` เปล่า ๆ เว้นแต่ตั้ง `TRUST_X_REAL_IP=1` (กันการส่ง `X-Real-IP` ปลอมทะลุ `cloudflared`)
 */
export function extractClientIp(
  h: Pick<Headers, "get">,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const trustProxy = (env.TRUST_PROXY ?? "").trim().toLowerCase();
  if (trustProxy === "0" || trustProxy === "false") {
    return "local";
  }

  const trustCf = (env.TRUST_CLOUDFLARE ?? "").trim().toLowerCase();
  if (trustCf === "1" || trustCf === "true") {
    const cfIp = normalizeIpKey(h.get("cf-connecting-ip") ?? "");
    if (cfIp) return cfIp;
  }

  if (env.VERCEL === "1") {
    const vercelIp =
      rightmostForwardedIp(h.get("x-vercel-forwarded-for")) ||
      normalizeIpKey(h.get("x-real-ip") ?? "") ||
      rightmostForwardedIp(h.get("x-forwarded-for"));
    return vercelIp || "local";
  }

  const trustRealIp = (env.TRUST_X_REAL_IP ?? "").trim().toLowerCase();
  if (trustRealIp === "1" || trustRealIp === "true") {
    const realIp = normalizeIpKey(h.get("x-real-ip") ?? "");
    if (realIp) return realIp;
  }

  return rightmostForwardedIp(h.get("x-forwarded-for")) || "local";
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return extractClientIp(h, process.env);
}
