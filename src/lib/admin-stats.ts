import { db } from "./db";

/**
 * ภาพรวมการใช้งานสำหรับแดชบอร์ดแอดมิน (อ่านอย่างเดียว ไม่มีข้อมูลลับในล็อก)
 * หมายเหตุ: created_at เป็นข้อความ ISO (UTC) → แปลงเป็น timestamptz เฉพาะแถวที่รูปแบบถูกต้อง
 * และคิด "วันนี้" ตามเวลาไทย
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
    signupRows,
    feedbackCountRow,
    feedbackRows,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT count(*) AS users,
           count(*) FILTER (WHERE coalesce(banned, 0) <> 0) AS banned,
           count(*) FILTER (WHERE email <> '') AS with_email,
           count(*) FILTER (WHERE coalesce(social_google, 0) = 1) AS google,
           count(*) FILTER (WHERE created_at::timestamptz >= date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok') AS new_today,
           count(*) FILTER (WHERE created_at::timestamptz >= now() - interval '7 days') AS new_7d,
           count(*) FILTER (WHERE created_at::timestamptz >= now() - interval '30 days') AS new_30d
         FROM users`,
      )
      .get<{
        users: number; banned: number; with_email: number; google: number;
        new_today: number; new_7d: number; new_30d: number;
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
           (SELECT count(*) FROM comments) AS comments,
           (SELECT count(*) FROM likes) AS likes,
           (SELECT count(*) FROM game_plays) AS game_players,
           (SELECT count(*) FROM sila_private.sessions WHERE expires_at > now()) AS active_sessions,
           (SELECT count(DISTINCT user_id) FROM sila_private.sessions WHERE expires_at > now()) AS active_users`,
      )
      .get<{
        projects: number; pending: number; comments: number; likes: number;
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
      .prepare(
        `SELECT to_char((created_at::timestamptz AT TIME ZONE 'Asia/Bangkok')::date, 'YYYY-MM-DD') AS d,
                count(*) AS n
         FROM users
         WHERE created_at::timestamptz >= now() - interval '34 days'
         GROUP BY 1`,
      )
      .all<{ d: string; n: number }>(),
    db
      .prepare(
        `SELECT (SELECT count(*) FROM feedback) AS total,
                (SELECT count(*) FROM feedback WHERE created_at::timestamptz >= now() - interval '7 days') AS last_7d`,
      )
      .get<{ total: number; last_7d: number }>(),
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
  const countsByDay = new Map(signupRows.map((r) => [r.d, Number(r.n)]));
  const dayDates = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86_400_000));
  const daily = dayDates.map((d) => countsByDay.get(dayKey(d)) ?? 0);
  const dayLabels = dayDates.map((d) =>
    new Intl.DateTimeFormat("th-TH", { timeZone: "Asia/Bangkok", day: "numeric" }).format(d),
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
      newToday: totalsRow?.new_today ?? 0,
      new7d: totalsRow?.new_7d ?? 0,
      new30d: totalsRow?.new_30d ?? 0,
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
      total: feedbackCountRow?.total ?? 0,
      last7d: feedbackCountRow?.last_7d ?? 0,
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
