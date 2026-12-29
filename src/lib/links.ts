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
 * path ภายในที่ปลอดภัย: slash นำหน้าตัวเดียว ตัวที่สองไม่ใช่ / หรือ \ และไม่มี backslash หรือ control char เลย
 * (กัน bypass แบบ /\evil.com, \/evil.com ที่เบราว์เซอร์บางตัวตีความเป็น protocol-relative)
 */
export function isInternalPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  return /^\/(?!\/|\\)[^\\]*$/.test(trimmed);
}

/**
 * ลิงก์โปรเจค/เว็บไซต์ต้องเป็น path ภายในที่ปลอดภัย หรือ URL https:// สาธารณะเท่านั้น
 * — บังคับ HTTPS (ปฏิเสธ http:, javascript:, data:, vbscript:, file:), ห้าม user:pass@host
 * — ห้าม localhost / IP ส่วนตัว / *.local และปฏิเสธ protocol-relative (//host)
 * ค่าว่างถือว่าผ่าน (ช่องนี้ไม่บังคับ)
 */
export function isValidProjectUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  if (/[\u0000-\u001F\u007F]/.test(value)) return false;
  if (value.startsWith("/")) return isInternalPath(value);
  if (value.includes("\\")) return false;
  if (value.startsWith("//")) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    if (isPrivateHost(url.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * path ไฟล์อัปโหลดภายใน (/uploads/...) — สงวนไว้ให้ช่องอัปโหลดเท่านั้น
 * ช่อง URL ที่ผู้ใช้พิมพ์เอง (เช่น videoUrl) ห้ามรับค่านี้ เพราะระบบถือว่า "เจ้าของไฟล์"
 * ตาม URL ที่เก็บใน DB (canAccess) และไฟล์จะถูกลบตามแถวเมื่อโปรเจคถูกลบ
 */
export function isUploadFilePath(raw: string): boolean {
  const value = raw.trim();
  if (!value.startsWith("/")) return false;
  try {
    // normalize path (เช่น /p/../uploads/x, backslash, %2e%2e) ก่อนเทียบ
    const pathname = new URL(value, "https://local.invalid").pathname.toLowerCase();
    return pathname === "/uploads" || pathname.startsWith("/uploads/");
  } catch {
    return /^\/uploads(\/|$)/i.test(value);
  }
}

/**
 * ทำความสะอาด URL ตอนอ่านจาก DB (Defense-in-Depth):
 * - path ภายในที่ปลอดภัย → คืนค่าเดิม
 * - ข้อมูลเก่าที่เป็น http:// สาธารณะ → ยกระดับเป็น https:// อัตโนมัติ
 * - javascript:, data:, localhost, IP ภายใน หรือ URL พัง → คืน "" (ไม่เอาไปเรนเดอร์เป็น href)
 */
export function sanitizeExternalHref(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  if (!value || value === "#") return "";
  if (/[\u0000-\u001F\u007F]/.test(value)) return "";
  if (value.startsWith("/")) return isInternalPath(value) ? value : "";
  if (value.includes("\\") || value.startsWith("//")) return "";
  try {
    const url = new URL(value);
    if (url.username || url.password) return "";
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (isPrivateHost(url.hostname)) return "";
    if (url.protocol === "http:") url.protocol = "https:";
    return url.toString();
  } catch {
    return "";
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
    return sanitizeExternalHref(l.href) !== "";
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
  if (!live) return { label: "ยังไม่มีลิงก์", className: "idea" };
  const safeHref = sanitizeExternalHref(live.href);
  if (!safeHref) return { label: "ยังไม่มีลิงก์", className: "idea" };
  if (isInternalPath(safeHref)) return meta;
  if (p.linkStatus === "dead") return { label: "เปิดไม่ได้", className: "dead" };
  return meta;
}

/** ข้อความอ้างว่า "ถูกกฎหมาย 100%" (ตัดช่องว่างแล้ว) — ไม่อนุญาตในเนื้อหาโปรเจค */
export function hasIllegalGuaranteeClaim(...texts: string[]): boolean {
  return texts.some((t) => t.replace(/\s+/g, "").includes("ถูกกฎหมาย100%"));
}
