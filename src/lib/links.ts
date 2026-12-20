import { isPlayable } from "./playables";
import { statusMeta } from "./status";

/** IPv4 แบบจุด 4 ส่วน → ตัวเลข 32 บิต (null ถ้าไม่ใช่) */
function ipv4ToInt(host: string): number | null {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((n) => n > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

/* ช่วง IPv4 ที่ไม่ใช่อินเทอร์เน็ตสาธารณะ [ที่อยู่เริ่ม, ความยาว prefix] */
const PRIVATE_V4: [string, number][] = [
  ["0.0.0.0", 8],       // "this network"
  ["10.0.0.0", 8],      // private
  ["100.64.0.0", 10],   // carrier-grade NAT
  ["127.0.0.0", 8],     // loopback
  ["169.254.0.0", 16],  // link-local (รวม cloud metadata 169.254.169.254)
  ["172.16.0.0", 12],   // private
  ["192.0.0.0", 24],    // IETF protocol assignments
  ["192.168.0.0", 16],  // private
  ["198.18.0.0", 15],   // benchmarking
  ["224.0.0.0", 4],     // multicast
  ["240.0.0.0", 4],     // reserved + broadcast
];

export function isPrivateIPv4(host: string): boolean {
  const ip = ipv4ToInt(host);
  if (ip === null) return false;
  return PRIVATE_V4.some(([base, bits]) => {
    const b = ipv4ToInt(base)!;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return ((ip & mask) >>> 0) === ((b & mask) >>> 0);
  });
}

/** IPv6 ภายใน: loopback, unspecified, ULA fc00::/7, link-local fe80::/10, IPv4-mapped/compat ที่ชี้ไป IPv4 ภายใน */
export function isPrivateIPv6(host: string): boolean {
  const h = host.toLowerCase();
  if (!h.includes(":")) return false;
  if (h === "::" || h === "::1") return true;
  if (/^f[cd][0-9a-f]{0,2}:/.test(h)) return true;          // fc00::/7
  if (/^fe[89ab][0-9a-f]?:/.test(h)) return true;           // fe80::/10
  // ::ffff:127.0.0.1 หรือ ::ffff:7f00:1 (WHATWG URL แปลงเป็นรูปฐาน 16)
  const mapped = h.match(/^::(?:ffff:)?(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/);
  if (mapped) {
    if (mapped[1]) return isPrivateIPv4(mapped[1]);
    const hi = parseInt(mapped[2], 16);
    const lo = parseInt(mapped[3], 16);
    return isPrivateIPv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return false;
}

/* เช็คว่า hostname เป็นเครื่องภายใน/เครือข่ายส่วนตัวหรือไม่ */
export function isPrivateHost(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[/, "").replace(/\]$/, "").replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (host.includes(":")) return isPrivateIPv6(host);
  if (/^[\d.]+$/.test(host)) {
    // ตัวเลขล้วนที่ไม่ใช่ IPv4 4 ส่วนปกติ (เช่น 2130706433) — ไม่ยอมรับ
    return ipv4ToInt(host) === null ? true : isPrivateIPv4(host);
  }
  // ชื่อเครื่องภายในแบบคำเดียว (ไม่มี ".") ไม่ใช่ที่อยู่สาธารณะ
  if (!host.includes(".")) return true;
  return false;
}

/**
 * path ภายในที่ปลอดภัย: slash นำหน้าตัวเดียว ตัวที่สองไม่ใช่ / หรือ \ และไม่มี backslash เลย
 * (กัน bypass แบบ /\evil.com, \/evil.com ที่เบราว์เซอร์บางตัวตีความเป็น protocol-relative)
 */
export function isInternalPath(raw: string): boolean {
  return /^\/(?!\/|\\)[^\\]*$/.test(raw.trim());
}

/**
 * ลิงก์โปรเจคต้องเป็น path ภายในที่ปลอดภัย หรือ URL http(s) สาธารณะเท่านั้น
 * — ห้าม localhost / IP ส่วนตัว / *.local และปฏิเสธ protocol-relative (//host) สำหรับลิงก์ที่ผู้ใช้กรอก
 * ค่าว่างถือว่าผ่าน (ช่องนี้ไม่บังคับ)
 */
export function isValidProjectUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  if (value.startsWith("/")) return isInternalPath(value);
  if (value.includes("\\")) return false;
  if (value.startsWith("//")) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (isPrivateHost(url.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

/** ลิงก์ "ใช้งานจริง" ที่เชื่อถือได้: เล่นในเว็บได้เลย หรือ path ภายใน หรือ URL สาธารณะ */
export function hasValidLiveLink(project: {
  slug: string;
  links: { kind: string; href: string }[];
}): boolean {
  if (isPlayable(project.slug)) return true;
  return project.links.some((l) => {
    if (l.kind !== "live") return false;
    const href = (l.href ?? "").trim();
    if (!href || href === "#") return false;
    if (isInternalPath(href)) return true;
    return isValidProjectUrl(href);
  });
}

/**
 * ป้ายสถานะที่แสดงจริงบนการ์ด/หน้ารายละเอียด:
 * - เดโมในเว็บ (/play/..., ลิงก์ภายใน /...) → LIVE
 * - ลิงก์ภายนอกที่ cron ตรวจแล้วใช้ได้ (ok) หรือยังไม่เคยตรวจ (unknown) → LIVE
 * - ลิงก์ภายนอกที่ตรวจแล้วใช้ไม่ได้ (dead) → "เปิดไม่ได้"
 * - ไม่มีลิงก์ใช้จริงเลย → ยังไม่มีลิงก์ใช้งาน
 */
export function effectiveStatusBadge(p: {
  status: string;
  slug: string;
  links: { kind: string; href: string }[];
  linkStatus?: string | null;
}): { label: string; className: string } {
  const meta = statusMeta[p.status as keyof typeof statusMeta] ?? statusMeta.live;
  if (p.status !== "live") return meta;
  if (isPlayable(p.slug)) return meta;
  const live = p.links.find(
    (l) => l.kind === "live" && (l.href ?? "").trim() && l.href.trim() !== "#",
  );
  if (!live) return { label: "○ ยังไม่มีลิงก์ใช้งาน", className: "idea" };
  const href = live.href.trim();
  if (isInternalPath(href)) return meta;
  if (!isValidProjectUrl(href)) return { label: "○ ยังไม่มีลิงก์ใช้งาน", className: "idea" };
  if (p.linkStatus === "dead") return { label: "เปิดไม่ได้", className: "dead" };
  return meta;
}

/** ข้อความอ้างว่า "ถูกกฎหมาย 100%" (ตัดช่องว่างแล้ว) — ไม่อนุญาตในเนื้อหาโปรเจค */
export function hasIllegalGuaranteeClaim(...texts: string[]): boolean {
  return texts.some((t) => t.replace(/\s+/g, "").includes("ถูกกฎหมาย100%"));
}
