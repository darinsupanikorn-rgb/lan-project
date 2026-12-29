import { db } from "./db";
import { INTERESTS } from "./interests";

/**
 * ภาพรวมการใช้งานสำหรับแดชบอร์ดแอดมิน (อ่านอย่างเดียว ไม่มีข้อมูลลับในล็อก)
 * หมายเหตุ: created_at เป็นข้อความ ISO (UTC) → parse ฝั่ง JS เฉพาะแถวที่รูปแบบถูกต้อง
 * (แถวเสียถูกข้าม ไม่ทำให้ query/cast พัง) และคิด "วันนี้" ตามเวลาไทย
 */

type Count = { label: string; count: number };

const AGE_BUCKETS: { label: string; min: number; max: number }[] = [
  { label: "ต่ำกว่า 13", min: 1, max: 12 },
  { label: "13–17", min: 13, max: 17 },
  { label: "18–24", min: 18, max: 24 },
  { label: "25–34", min: 25, max: 34 },
  { label: "35–44", min: 35, max: 44 },
  { label: "45–59", min: 45, max: 59 },
  { label: "60 ขึ้นไป", min: 60, max: 999 },
];

const AUDIENCE_LABELS: Record<string, string> = {
  student: "นักเรียน/นักศึกษา",
  working: "ทำงานประจำ",
  freelance: "ฟรีแลนซ์",
  other: "อื่น ๆ",
  unknown: "ยังไม่ตอบ",
};

const DAY_MS = 86_400_000;

/**
 * แปลง created_at (text) เป็น Date แบบทนข้อมูลเสีย:
 * ตรวจรูปแบบ ISO ก่อน แล้วค่อย parse — รูปแบบไม่ถูกต้อง/parse ไม่ได้ = null (ไม่ throw)
 * (กัน cast ::timestamptz ใน SQL พังทั้งหน้า /admin เมื่อมีแถว created_at เสีย)
 */
export function parseIsoTimestamp(value: string | null | undefined): Date | null {
  const s = (value ?? "").trim();
  if (
    !/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(s)
  ) {
    return null;
  }
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : new Date(ms);
}

/** แยกช่วงอายุ (ไม่ระบุ = 0) + ค่าเฉลี่ยของคนที่ระบุอายุ */
export function bucketAges(rows: { age: number; n: number }[]) {
  const byAge = new Map(rows.map((r) => [Number(r.age) || 0, Number(r.n)]));
  const buckets = AGE_BUCKETS.map(({ label, min, max }) => {
    let count = 0;
    for (const [age, n] of byAge) if (age >= min && age <= max) count += n;
    return { label, count };
  });
  const unknown = byAge.get(0) ?? 0;
  if (unknown) buckets.push({ label: "ไม่ระบุ", count: unknown });

  let sum = 0;
  let people = 0;
  for (const [age, n] of byAge) {
    if (age > 0) {
      sum += age * n;
      people += n;
    }
  }
  return { buckets, averageAge: people ? Math.round((sum / people) * 10) / 10 : null };
}

/** นับความสนใจจาก JSON array (ทนข้อมูลเสีย: ข้ามแถวที่ parse ไม่ได้) */
export function topInterests(rows: { interests: string | null }[], limit = 8) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    let list: unknown;
    try {
      list = JSON.parse(row.interests ?? "[]");
    } catch {
      continue;
    }
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item !== "string" || !item.trim()) continue;
      const key = item.trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "th"))
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

/** งานที่รอแอดมิน (ใช้กับตัวเลขแจ้งเตือนในเมนูทุกหน้า จึงต้องเบา: คำสั่งเดียว นับเฉพาะของค้าง) */
export async function countAdminTodo(): Promise<{ pending: number; openReports: number; openFeedback: number }> {
  const r = await db
    .prepare(
      `SELECT
         (SELECT count(*) FROM projects WHERE coalesce(moderation_status, 'approved') = 'pending') AS pending,
         (SELECT count(DISTINCT (r.target_type, r.target_id)) FROM reports r
            WHERE r.status = 'open'
              AND (EXISTS (SELECT 1 FROM users u WHERE r.target_type = 'user' AND u.id = r.target_id)
                OR EXISTS (SELECT 1 FROM projects p WHERE r.target_type = 'project' AND p.id = r.target_id))) AS reports,
         (SELECT count(*) FROM feedback WHERE status = 'open') AS feedback`,
    )
    .get<{ pending: number; reports: number; feedback: number }>();
  return { pending: r?.pending ?? 0, openReports: r?.reports ?? 0, openFeedback: r?.feedback ?? 0 };
}

/* แต่ละส่วนของแดชบอร์ดดึงข้อมูลของตัวเอง — หน้าเว็บเรียกเฉพาะส่วนที่กดเปิด */

const bkkDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
});
const bkkLabel = new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short" });

/** ผู้สมัคร 30 วันล่าสุด (เวลาไทย) + เปอร์เซ็นต์เทียบ 7 วันก่อนหน้า */
export async function getSignups() {
  const nowMs = Date.now();
  // เผื่อ 1 วันสำหรับเขตเวลา · เทียบเป็นข้อความ ISO ได้ และแถวที่ created_at เสียจะถูกข้ามตอน parse
  const since = new Date(nowMs - 31 * DAY_MS).toISOString();
  const [total, rows] = await Promise.all([
    db.prepare("SELECT count(*) AS n FROM users").get<{ n: number }>(),
    db.prepare("SELECT created_at FROM users WHERE created_at >= ?").all<{ created_at: string | null }>(since),
  ]);
  const byDay = new Map<string, number>();
  for (const row of rows) {
    const at = parseIsoTimestamp(row.created_at);
    if (at) byDay.set(bkkDay.format(at), (byDay.get(bkkDay.format(at)) ?? 0) + 1);
  }
  const days = Array.from({ length: 30 }, (_, i) => new Date(nowMs - (29 - i) * DAY_MS));
  const daily = days.map((d) => byDay.get(bkkDay.format(d)) ?? 0);
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const last7 = sum(daily.slice(-7));
  const prev7 = sum(daily.slice(-14, -7));
  return {
    users: total?.n ?? 0,
    daily,
    dayLabels: days.map((d) => bkkLabel.format(d)),
    last7,
    growthPct: prev7 > 0 ? Math.round(((last7 - prev7) / prev7) * 100) : null,
  };
}

/** ตัวเลขรวมทั้งเว็บ */
export async function getTotals(): Promise<Count[]> {
  const r = await db
    .prepare(
      `SELECT
         (SELECT count(*) FROM projects) AS projects,
         (SELECT count(*) FROM comments) AS comments,
         (SELECT count(*) FROM likes) AS likes,
         (SELECT count(*) FROM game_plays) AS plays,
         (SELECT count(DISTINCT user_id) FROM sila_private.sessions WHERE expires_at > now()) AS active,
         count(*) FILTER (WHERE coalesce(social_google, 0) = 1) AS google,
         count(*) FILTER (WHERE email <> '') AS email,
         count(*) FILTER (WHERE coalesce(banned, 0) <> 0) AS banned
       FROM users`,
    )
    .get<Record<"projects" | "comments" | "likes" | "plays" | "active" | "google" | "email" | "banned", number>>();
  return [
    { label: "โปรเจค", count: r?.projects ?? 0 },
    { label: "คอมเมนต์", count: r?.comments ?? 0 },
    { label: "ถูกใจ", count: r?.likes ?? 0 },
    { label: "เล่นมินิเกม", count: r?.plays ?? 0 },
    { label: "ล็อกอินอยู่", count: r?.active ?? 0 },
    { label: "ใช้ Google", count: r?.google ?? 0 },
    { label: "มีอีเมล", count: r?.email ?? 0 },
    { label: "ถูกระงับ", count: r?.banned ?? 0 },
  ];
}

type Person = { username: string; name: string; initial: string; avatar: [string, string]; avatarUrl: string };
type PersonRow = {
  username: string; name: string; initial: string; avatar_a: string; avatar_b: string; avatar_url: string | null;
};
const toPerson = (r: PersonRow): Person => ({
  username: r.username,
  name: r.name,
  initial: r.initial,
  avatar: [r.avatar_a, r.avatar_b],
  avatarUrl: r.avatar_url ?? "",
});

export async function getNewestUsers(): Promise<(Person & { createdAt: string })[]> {
  const rows = await db
    .prepare(
      `SELECT username, name, initial, avatar_a, avatar_b, avatar_url, created_at
       FROM users ORDER BY created_at DESC LIMIT 20`,
    )
    .all<PersonRow & { created_at: string }>();
  return rows.map((r) => ({ ...toPerson(r), createdAt: r.created_at }));
}

export type FeedbackItem = {
  id: string;
  kind: string;
  body: string;
  contact: string;
  pagePath: string;
  createdAt: string;
  done: boolean;
  user: Person | null;
};

/** ความคิดเห็นจากฟอร์มในเว็บ: ที่ยังไม่อ่านขึ้นก่อน */
export async function getFeedback(): Promise<FeedbackItem[]> {
  const rows = await db
    .prepare(
      `SELECT f.id, f.kind, f.body, f.contact, f.page_path, f.created_at, f.status,
              u.username, u.name, u.initial, u.avatar_a, u.avatar_b, u.avatar_url
       FROM feedback f LEFT JOIN users u ON u.id = f.user_id
       ORDER BY (f.status = 'open') DESC, f.created_at DESC LIMIT 50`,
    )
    .all<
      Omit<PersonRow, "username"> & {
        id: string; kind: string; body: string; contact: string; page_path: string; created_at: string; status: string;
        username: string | null;
      }
    >();
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    body: r.body,
    contact: r.contact,
    pagePath: r.page_path,
    createdAt: r.created_at,
    done: r.status !== "open",
    user: r.username ? toPerson({ ...r, username: r.username }) : null,
  }));
}

/** ผู้ใช้เป็นใคร: ช่วงอายุ กลุ่ม ความสนใจ */
export async function getAudience() {
  const [ageRows, audienceRows, interestRows] = await Promise.all([
    db
      .prepare(
        `SELECT coalesce(nullif(u.age, 0), o.age, 0) AS age, count(*) AS n
         FROM users u LEFT JOIN onboarding o ON o.user_id = u.id GROUP BY 1`,
      )
      .all<{ age: number; n: number }>(),
    db
      .prepare(
        `SELECT coalesce(nullif(o.audience, ''), 'unknown') AS audience, count(*) AS n
         FROM users u LEFT JOIN onboarding o ON o.user_id = u.id GROUP BY 1 ORDER BY 2 DESC`,
      )
      .all<{ audience: string; n: number }>(),
    db.prepare("SELECT interests FROM onboarding WHERE done = 1").all<{ interests: string | null }>(),
  ]);
  const { buckets, averageAge } = bucketAges(ageRows);
  const interestLabel = new Map(INTERESTS.map((i) => [i.key, i.label]));
  return {
    ages: buckets,
    averageAge,
    groups: audienceRows.map((r): Count => ({ label: AUDIENCE_LABELS[r.audience] ?? r.audience, count: Number(r.n) })),
    interests: topInterests(interestRows).map((r): Count => ({ ...r, label: interestLabel.get(r.label) ?? r.label })),
  };
}
