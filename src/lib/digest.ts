/**
 * ตรรกะสรุปการแจ้งเตือนรายวัน (ไม่พึ่ง DB/Next) เพื่อทดสอบด้วยข้อมูลตัวอย่างได้
 * ตัวต่อกับฐานข้อมูลจริงอยู่ใน src/lib/notify-digest.ts
 */

export type DigestUser = {
  id: string;
  username: string;
  email: string;
  /** cursor ของ event ที่ส่งล่าสุด = เวลาเริ่มรอบ (ISO) — null = ยังไม่เคยส่ง */
  cursor: string | null;
  /** เวลาที่รอบ digest ล่าสุดสแกนผู้ใช้นี้ (ISO) — ใช้หมุนเวียนคิว */
  checkedAt?: string | null;
};

export type DigestEvent = {
  key: string;
  type: "like" | "comment" | "follow";
  actorName: string;
  projectTitle?: string;
  projectSlug?: string;
  body?: string;
  at: string;
};

export type DigestEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type DigestDeps = {
  baseUrl: string;
  limit?: number;
  /** เวลาเริ่มรอบ (ISO) — ใช้เป็น cursor กันอีเวนต์ที่มาช้า/ชน ms หลุด; ไม่ระบุ = ใช้เวลา event ล่าสุด (พฤติกรรมเดิม) */
  cursorAt?: string;
  /** คืนผู้ใช้ที่เข้าเงื่อนไขทั้งหมด (runDigest จะเรียงคิว/ตัด limit เองจาก checkedAt) */
  listUsers(limit: number): Promise<DigestUser[]>;
  listEvents(user: DigestUser): Promise<DigestEvent[]>;
  markSent(userId: string, at: string): Promise<void>;
  /** เรียกหลังประมวลผลผู้ใช้ทุกคนในรอบ (รวมไม่มีอีเวนต์/ส่งไม่สำเร็จ) — อัปเดตเวลาที่สแกนล่าสุด */
  markChecked?(userId: string, at: string): Promise<void>;
  send(email: DigestEmail): Promise<boolean>;
  log?(message: string): void;
};

export type DigestResult = {
  users: number;
  sent: number;
  empty: number;
  failed: number;
  skippedNoEmail: number;
  events: number;
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** ตัดรายการซ้ำ (key เดียวกัน) แล้วเรียงใหม่ → เก่า */
export function dedupeEvents(events: DigestEvent[]): DigestEvent[] {
  const seen = new Set<string>();
  const out: DigestEvent[] = [];
  for (const e of events) {
    if (!e.key || seen.has(e.key)) continue;
    seen.add(e.key);
    out.push(e);
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

function eventLine(e: DigestEvent): string {
  if (e.type === "like") {
    return `${e.actorName} กดถูกใจโปรเจค “${e.projectTitle ?? ""}”`;
  }
  if (e.type === "comment") {
    const body = (e.body ?? "").replace(/\s+/g, " ").slice(0, 120);
    return `${e.actorName} แสดงความคิดเห็นใน “${e.projectTitle ?? ""}”${body ? `: ${body}` : ""}`;
  }
  return `${e.actorName} เริ่มติดตามคุณ`;
}

function eventIcon(type: DigestEvent["type"]): string {
  if (type === "like") return "♥";
  if (type === "comment") return "💬";
  return "＋";
}

export function buildDigest(
  user: DigestUser,
  events: DigestEvent[],
  baseUrl: string,
): DigestEmail & { count: number; latestAt: string | null } {
  const items = dedupeEvents(events);
  const count = items.length;
  const latestAt = items[0]?.at ?? null;
  const notifUrl = `${baseUrl.replace(/\/+$/, "")}/notifications`;
  const settingsUrl = `${baseUrl.replace(/\/+$/, "")}/settings?s=notifications`;
  const subject = `สรุปการแจ้งเตือน Lan Project · ${count} รายการ`;

  const text = [
    `สวัสดีครับ @${user.username}`,
    "",
    `สรุปการแจ้งเตือนของคุณ ${count} รายการ`,
    ...items.map((e) => `• ${eventLine(e)}`),
    "",
    `ดูทั้งหมด: ${notifUrl}`,
    `ปิดอีเมลสรุปได้ที่: ${settingsUrl}`,
    "",
    "— Lan Project",
  ].join("\n");

  const rows = items
    .map(
      (e) => `<li style="margin:0 0 10px;line-height:1.6;color:#26313f">
        <span style="display:inline-block;width:22px">${eventIcon(e.type)}</span>${escapeHtml(eventLine(e))}
      </li>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="th">
  <body style="margin:0;background:#f4f6f9;font-family:'Segoe UI',system-ui,-apple-system,'Noto Sans Thai',sans-serif;color:#0e1a2b">
    <div style="max-width:520px;margin:0 auto;padding:24px 16px">
      <div style="background:#ffffff;border:1px solid #e3ebf4;border-radius:18px;padding:24px">
        <p style="margin:0 0 4px;font-size:14px;color:#53657c">สวัสดีครับ</p>
        <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35">สรุปการแจ้งเตือน ${count} รายการ</h1>
        <ul style="margin:0 0 20px;padding:0;list-style:none;font-size:14px">${rows}</ul>
        <a href="${escapeHtml(notifUrl)}" style="display:inline-block;background:#0e1a2b;color:#ffffff;border-radius:999px;padding:12px 20px;font-size:14px;font-weight:600;text-decoration:none">ดูการแจ้งเตือนทั้งหมด</a>
        <p style="margin:18px 0 0;font-size:12px;line-height:1.6;color:#8494a8">
          คุณได้รับอีเมลนี้เพราะเปิดรับการแจ้งเตือนทางอีเมล
          ปิดได้ที่ <a href="${escapeHtml(settingsUrl)}" style="color:#53657c">ตั้งค่า → การแจ้งเตือน</a>
        </p>
      </div>
    </div>
  </body>
</html>`;

  return { to: user.email, subject, text, html, count, latestAt };
}

/**
 * เรียงคิวผู้ใช้สำหรับรอบ digest: คนที่ยังไม่เคยถูกสแกน (checkedAt ว่าง) มาก่อน
 * แล้วเรียงตามเวลาที่สแกนล่าสุดเก่าสุด → ใหม่สุด, เสมอกันตัดด้วย id
 * ทำให้คนที่ไม่มี event ไม่ค้างหัวคิวถาวร (สแกนแล้วได้ checkedAt ใหม่ → ไปท้ายคิว)
 */
export function orderDigestUsers(users: DigestUser[]): DigestUser[] {
  return [...users].sort((a, b) => {
    const ca = a.checkedAt ?? "";
    const cb = b.checkedAt ?? "";
    if (ca !== cb) return ca < cb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * วนผู้ใช้ → รวมอีเวนต์ที่ยังไม่ส่ง → ส่ง 1 ฉบับ → บันทึก cursor
 * - ส่งไม่สำเร็จ = ไม่บันทึก digest_sent_at (รอบหน้าลองใหม่) แต่บันทึก checkedAt เพื่อหมุนคิว
 * - ไม่มีอีเวนต์ = ข้าม ไม่ส่ง (ยังบันทึก checkedAt เพื่อหมุนคิว)
 * - ไม่มีอีเมล = ข้าม
 */
export async function runDigest(deps: DigestDeps): Promise<DigestResult> {
  const limit = deps.limit ?? 200;
  const users = orderDigestUsers(await deps.listUsers(limit)).slice(0, limit);
  const checkedAt = deps.cursorAt ?? new Date().toISOString();
  const result: DigestResult = {
    users: users.length,
    sent: 0,
    empty: 0,
    failed: 0,
    skippedNoEmail: 0,
    events: 0,
  };

  for (const user of users) {
    try {
      if (!user.email.trim()) {
        result.skippedNoEmail += 1;
        continue;
      }

      const events = dedupeEvents(await deps.listEvents(user));
      if (events.length === 0) {
        result.empty += 1;
        continue;
      }

      const message = buildDigest(user, events, deps.baseUrl);
      const ok = await deps.send(message);
      if (!ok) {
        result.failed += 1;
        deps.log?.(`digest failed: @${user.username}`);
        continue;
      }

      // cursor = เวลาเริ่มรอบ (runAt) กันอีเวนต์ที่มาช้า/ชน ms หลุดไปตลอด
      await deps.markSent(user.id, deps.cursorAt ?? message.latestAt ?? events[0].at);
      result.sent += 1;
      result.events += events.length;
    } finally {
      await deps.markChecked?.(user.id, checkedAt);
    }
  }

  return result;
}
