import { db } from "./db";

/**
 * ภาพรวมการใช้งานสำหรับแดชบอร์ดแอดมิน (อ่านอย่างเดียว ไม่มีข้อมูลลับในล็อก)
 * หมายเหตุ: created_at เป็นข้อความ ISO (UTC) → parse ฝั่ง JS เฉพาะแถวที่รูปแบบถูกต้อง
 * (แถวเสียถูกข้าม ไม่ทำให้ query/cast พัง) และคิด "วันนี้" ตามเวลาไทย
 */

export type AdminStats = {
  totals: {
    users: number;
    banned: number;
    withEmail: number;
    google: number;
    newToday: number;
    new7d: number;
    new30d: number;
  };
  ageBuckets: { label: string; count: number }[];
  averageAge: number | null;
  audience: { label: string; count: number }[];
  interests: { label: string; count: number }[];
  content: {
    projects: number;
    pending: number;
    openReports: number;
    comments: number;
    likes: number;
    gamePlayers: number;
    activeSessions: number;
    activeUsers: number;
  };
  recent: { username: string; name: string; email: string; createdAt: string; google: boolean }[];
  feedback: {
    total: number;
    last7d: number;
    recent: {
      id: string;
      kind: string;
      body: string;
      contact: string;
      pagePath: string;
      createdAt: string;
      username: string | null;
      name: string | null;
    }[];
  };
  signups: { daily: number[]; growthPct: number | null; dayLabels: string[] };
};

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

export async function getAdminStats(): Promise<AdminStats> {
  const [
    totalsRow,
    ageRows,
    audienceRows,
    contentRow,
    recentRows,
    interestRows,
    userCreatedRows,
    feedbackCreatedRows,
    feedbackRows,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT count(*) AS users,
           count(*) FILTER (WHERE coalesce(banned, 0) <> 0) AS banned,
           count(*) FILTER (WHERE email <> '') AS with_email,
           count(*) FILTER (WHERE coalesce(social_google, 0) = 1) AS google
         FROM users`,
      )
      .get<{
        users: number; banned: number; with_email: number; google: number;
      }>(),
    db
      .prepare(
        `SELECT coalesce(nullif(u.age, 0), o.age, 0) AS age, count(*) AS n
         FROM users u LEFT JOIN onboarding o ON o.user_id = u.id
         GROUP BY 1`,
      )
      .all<{ age: number; n: number }>(),
    db
      .prepare(
        `SELECT coalesce(nullif(o.audience, ''), 'unknown') AS audience, count(*) AS n
         FROM users u LEFT JOIN onboarding o ON o.user_id = u.id
         GROUP BY 1 ORDER BY 2 DESC`,
      )
      .all<{ audience: string; n: number }>(),
    db
      .prepare(
        `SELECT
           (SELECT count(*) FROM projects) AS projects,
           (SELECT count(*) FROM projects WHERE coalesce(moderation_status, 'approved') = 'pending') AS pending,
           (SELECT count(DISTINCT (r.target_type, r.target_id)) FROM reports r
              WHERE r.status = 'open'
                AND (EXISTS (SELECT 1 FROM users u WHERE r.target_type = 'user' AND u.id = r.target_id)
                  OR EXISTS (SELECT 1 FROM projects p WHERE r.target_type = 'project' AND p.id = r.target_id))) AS open_reports,
           (SELECT count(*) FROM comments) AS comments,
           (SELECT count(*) FROM likes) AS likes,
           (SELECT count(*) FROM game_plays) AS game_players,
           (SELECT count(*) FROM sila_private.sessions WHERE expires_at > now()) AS active_sessions,
           (SELECT count(DISTINCT user_id) FROM sila_private.sessions WHERE expires_at > now()) AS active_users`,
      )
      .get<{
        projects: number; pending: number; open_reports: number; comments: number; likes: number;
        game_players: number; active_sessions: number; active_users: number;
      }>(),
    db
      .prepare(
        `SELECT username, name, email, created_at, coalesce(social_google, 0) AS social_google
         FROM users ORDER BY created_at DESC LIMIT 8`,
      )
      .all<{ username: string; name: string; email: string | null; created_at: string; social_google: number }>(),
    db
      .prepare(`SELECT interests FROM onboarding WHERE done = 1`)
      .all<{ interests: string | null }>(),
    db
      .prepare(`SELECT created_at FROM users`)
      .all<{ created_at: string | null }>(),
    db
      .prepare(`SELECT created_at FROM feedback`)
      .all<{ created_at: string | null }>(),
    db
      .prepare(
        `SELECT f.id, f.kind, f.body, f.contact, f.page_path, f.created_at, u.username, u.name
         FROM feedback f LEFT JOIN users u ON u.id = f.user_id
         ORDER BY f.created_at DESC LIMIT 20`,
      )
      .all<{
        id: string;
        kind: string;
        body: string;
        contact: string;
        page_path: string;
        created_at: string;
        username: string | null;
        name: string | null;
      }>(),
  ]);

  const { buckets, averageAge } = bucketAges(ageRows);

  // 30 วันล่าสุด (เวลาไทย) + เปอร์เซ็นต์เทียบ 7 วันก่อนหน้า
  const dayKey = (date: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  const now = new Date();
  const nowMs = now.getTime();
  const todayKey = dayKey(now);
  const countsByDay = new Map<string, number>();
  let newToday = 0;
  let new7d = 0;
  let new30d = 0;
  for (const row of userCreatedRows) {
    const at = parseIsoTimestamp(row.created_at);
    if (!at) continue;
    const key = dayKey(at);
    if (key === todayKey) newToday += 1;
    if (at.getTime() >= nowMs - 7 * DAY_MS) new7d += 1;
    if (at.getTime() >= nowMs - 30 * DAY_MS) new30d += 1;
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
  }
  const feedbackTotal = feedbackCreatedRows.length;
  let feedbackLast7d = 0;
  for (const row of feedbackCreatedRows) {
    const at = parseIsoTimestamp(row.created_at);
    if (!at) continue;
    if (at.getTime() >= nowMs - 7 * DAY_MS) feedbackLast7d += 1;
  }
  const dayDates = Array.from({ length: 30 }, (_, i) => new Date(nowMs - (29 - i) * DAY_MS));
  const daily = dayDates.map((d) => countsByDay.get(dayKey(d)) ?? 0);
  const dayLabels = dayDates.map((d) =>
    new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short" }).format(d),
  );
  const last7 = daily.slice(-7).reduce((a, b) => a + b, 0);
  const prev7 = daily.slice(-14, -7).reduce((a, b) => a + b, 0);
  const growthPct = prev7 > 0 ? Math.round(((last7 - prev7) / prev7) * 100) : null;

  return {
    totals: {
      users: totalsRow?.users ?? 0,
      banned: totalsRow?.banned ?? 0,
      withEmail: totalsRow?.with_email ?? 0,
      google: totalsRow?.google ?? 0,
      newToday,
      new7d,
      new30d,
    },
    ageBuckets: buckets,
    averageAge,
    audience: audienceRows.map((r) => ({
      label: AUDIENCE_LABELS[r.audience] ?? r.audience,
      count: Number(r.n),
    })),
    interests: topInterests(interestRows),
    content: {
      projects: contentRow?.projects ?? 0,
      pending: contentRow?.pending ?? 0,
      openReports: contentRow?.open_reports ?? 0,
      comments: contentRow?.comments ?? 0,
      likes: contentRow?.likes ?? 0,
      gamePlayers: contentRow?.game_players ?? 0,
      activeSessions: contentRow?.active_sessions ?? 0,
      activeUsers: contentRow?.active_users ?? 0,
    },
    recent: recentRows.map((r) => ({
      username: r.username,
      name: r.name,
      email: r.email ?? "",
      createdAt: r.created_at,
      google: Number(r.social_google) === 1,
    })),
    feedback: {
      total: feedbackTotal,
      last7d: feedbackLast7d,
      recent: feedbackRows.map((r) => ({
        id: r.id,
        kind: r.kind,
        body: r.body,
        contact: r.contact,
        pagePath: r.page_path,
        createdAt: r.created_at,
        username: r.username,
        name: r.name,
      })),
    },
    signups: { daily, growthPct, dayLabels },
  };
}
