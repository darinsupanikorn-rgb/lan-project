import Link from "next/link";
import { notFound } from "next/navigation";
import { adminResolveUserReportAction, adminSetModerationAction } from "@/app/actions";
import { db } from "@/lib/db";
import { isAdminSessionUser } from "@/lib/admin";
import { hasIllegalGuaranteeClaim } from "@/lib/links";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "คิวตรวจสอบ — Lan Project" };

type Row = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string | null;
  problem: string | null;
  moderation_status: string | null;
  author_name: string;
  author_username: string;
  created_at: string;
};

type UserReportRow = {
  target_id: string;
  username: string;
  name: string;
  conduct: number | null;
  reports: number;
  reasons: string;
  last_at: string;
};

type BannedRow = { id: string; username: string; name: string; conduct: number | null };

function UserDecision({ id, decision, label, tone }: { id: string; decision: string; label: string; tone: string }) {
  return (
    <form action={adminResolveUserReportAction}>
      <input type="hidden" name="targetId" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <button className={`btn ${tone}`} type="submit">{label}</button>
    </form>
  );
}

function ActionButtons({ id, mode }: { id: string; mode: "pending" | "flagged-claim" | "rejected" }) {
  return (
    <span className="mod-actions">
      <form action={adminSetModerationAction}>
        <input type="hidden" name="projectId" value={id} />
        <input type="hidden" name="status" value="approved" />
        <button className="btn primary" type="submit">อนุมัติ</button>
      </form>
      {mode === "pending" && (
        <form action={adminSetModerationAction}>
          <input type="hidden" name="projectId" value={id} />
          <input type="hidden" name="status" value="rejected" />
          <button className="btn danger" type="submit">ปฏิเสธ</button>
        </form>
      )}
      {mode === "flagged-claim" && (
        <form action={adminSetModerationAction}>
          <input type="hidden" name="projectId" value={id} />
          <input type="hidden" name="status" value="flagged" />
          <button className="btn danger" type="submit">ส่งกลับให้เจ้าของแก้</button>
        </form>
      )}
    </span>
  );
}

function ProjectRow({ p, mode }: { p: Row; mode: "pending" | "flagged-claim" | "rejected" }) {
  return (
    <li className="mod-row">
      <div>
        <Link href={`/p/${p.slug}`}>
          <b>{p.title}</b>
        </Link>{" "}
        <span className="page-sub" style={{ display: "inline", margin: 0 }}>
          โดย @{p.author_username} ({p.author_name}) · {p.tagline}
        </span>
      </div>
      <ActionButtons id={p.id} mode={mode} />
    </li>
  );
}

export default async function ModerationPage() {
  const me = await getCurrentUser();
  if (!me || !(await isAdminSessionUser(me))) notFound();

  const [rows, userReports, banned, counts, recentUsers] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.slug, p.title, p.tagline, p.description, p.problem,
                p.moderation_status, p.published_at AS created_at,
                u.name AS author_name, u.username AS author_username
         FROM projects p JOIN users u ON u.id = p.author_id
         ORDER BY p.published_at DESC`,
      )
      .all<Row>(),
    db
      .prepare(
        `SELECT r.target_id, u.username, u.name, u.conduct,
                COUNT(*) AS reports,
                string_agg(DISTINCT r.reason, ', ') AS reasons,
                MAX(r.created_at) AS last_at
         FROM reports r JOIN users u ON u.id = r.target_id
         WHERE r.target_type = 'user' AND r.status = 'open'
         GROUP BY r.target_id, u.username, u.name, u.conduct
         ORDER BY COUNT(*) DESC, MAX(r.created_at) DESC`,
      )
      .all<UserReportRow>(),
    db
      .prepare("SELECT id, username, name, conduct FROM users WHERE coalesce(banned, 0) = 1 ORDER BY username")
      .all<BannedRow>(),
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM users) AS users,
                (SELECT COUNT(*) FROM projects) AS projects,
                (SELECT COUNT(*) FROM reports WHERE status = 'open') AS reports`,
      )
      .get<{ users: number; projects: number; reports: number }>(),
    db
      .prepare("SELECT id, username, name, banned, created_at FROM users ORDER BY created_at DESC LIMIT 8")
      .all<{ id: string; username: string; name: string; banned: number | null; created_at: string }>(),
  ]);

  const pending = rows.filter((p) => p.moderation_status === "pending");
  const rejected = rows.filter((p) => p.moderation_status === "rejected");
  const claimFlagged = rows.filter(
    (p) =>
      (p.moderation_status ?? "approved") === "approved" &&
      hasIllegalGuaranteeClaim(p.title, p.tagline, p.description ?? "", p.problem ?? ""),
  );

  return (
    <main className="narrow narrow-wide">
      <h1 className="page-title">คิวตรวจสอบโปรเจค</h1>
      <p className="page-sub">เฉพาะผู้ดูแล — โปรเจคที่ยังไม่ approved จะไม่แสดงต่อสาธารณะ</p>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>ภาพรวมระบบ</h2>
          <p>ตัวเลขสดจากฐานข้อมูล</p>
        </div>
        <ul className="mod-list mod-summary">
          <li className="mod-row"><div><b>ผู้ใช้ทั้งหมด</b> <span className="page-sub" style={{ display: "inline", margin: 0 }}>{counts?.users ?? 0} บัญชี</span></div></li>
          <li className="mod-row"><div><b>โปรเจคทั้งหมด</b> <span className="page-sub" style={{ display: "inline", margin: 0 }}>{counts?.projects ?? 0} โปรเจค</span></div></li>
          <li className="mod-row"><div><b>รอตรวจสอบ</b> <span className="page-sub" style={{ display: "inline", margin: 0 }}>{pending.length} โปรเจค</span></div></li>
          <li className="mod-row"><div><b>รายงานที่ยังเปิดอยู่</b> <span className="page-sub" style={{ display: "inline", margin: 0 }}>{counts?.reports ?? 0} รายการ</span></div></li>
          <li className="mod-row"><div><b>บัญชีถูกระงับ</b> <span className="page-sub" style={{ display: "inline", margin: 0 }}>{banned.length} บัญชี</span></div></li>
        </ul>
      </section>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>ผู้ใช้ล่าสุด</h2>
          <p>8 บัญชีที่สมัครล่าสุด</p>
        </div>
        {recentUsers.length === 0 ? (
          <p className="page-sub">ยังไม่มีผู้ใช้</p>
        ) : (
          <ul className="mod-list">
            {recentUsers.map((u) => (
              <li className="mod-row" key={u.id}>
                <div>
                  <Link href={`/u/${u.username}`}><b>@{u.username}</b></Link>{" "}
                  <span className="page-sub" style={{ display: "inline", margin: 0 }}>
                    ({u.name}){u.banned ? " · ถูกระงับ" : ""}
                  </span>
                </div>
                <span className="page-sub" style={{ margin: 0 }}>
                  {u.created_at ? new Date(u.created_at).toLocaleDateString("th-TH") : "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>รอตรวจสอบ ({pending.length})</h2>
          <p>โปรเจคส่งใหม่ที่ยังไม่เผยแพร่ต่อสาธารณะ</p>
        </div>
        {pending.length === 0 ? (
          <p className="page-sub">ไม่มีโปรเจคค้างตรวจสอบ</p>
        ) : (
          <ul className="mod-list">
            {pending.map((p) => <ProjectRow key={p.id} p={p} mode="pending" />)}
          </ul>
        )}
      </section>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>พบข้อความอ้างการรับประกันทางกฎหมาย ({claimFlagged.length})</h2>
          <p>โปรเจคที่เผยแพร่มีข้อความ “ถูกกฎหมาย 100%” — ส่งกลับให้เจ้าของแก้ไข</p>
        </div>
        {claimFlagged.length === 0 ? (
          <p className="page-sub">ไม่พบโปรเจคที่มีข้อความดังกล่าว</p>
        ) : (
          <ul className="mod-list">
            {claimFlagged.map((p) => <ProjectRow key={p.id} p={p} mode="flagged-claim" />)}
          </ul>
        )}
      </section>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>รายงานผู้ใช้ที่รอตัดสิน ({userReports.length})</h2>
          <p>ระบบไม่หักคะแนนหรือระงับบัญชีอัตโนมัติ — “ยืนยัน” หัก 10 คะแนน (ต่ำกว่า 50 = ระงับ) · บัญชีแอดมินไม่ถูกหัก</p>
        </div>
        {userReports.length === 0 ? (
          <p className="page-sub">ไม่มีรายงานผู้ใช้ค้างอยู่</p>
        ) : (
          <ul className="mod-list">
            {userReports.map((r) => (
              <li className="mod-row" key={r.target_id}>
                <div>
                  <Link href={`/u/${r.username}`}><b>@{r.username}</b></Link>{" "}
                  <span className="page-sub" style={{ display: "inline", margin: 0 }}>
                    ({r.name}) · ถูกรายงาน {r.reports} ครั้ง · {r.reasons} · คะแนน {r.conduct ?? 100}/100
                  </span>
                </div>
                <span className="mod-actions">
                  <UserDecision id={r.target_id} decision="confirm" label="ยืนยัน (หัก 10)" tone="danger" />
                  <UserDecision id={r.target_id} decision="dismiss" label="ยกเลิกรายงาน" tone="" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>บัญชีที่ถูกระงับ ({banned.length})</h2>
          <p>ปลดระงับแล้วคะแนนความประพฤติจะกลับเป็นอย่างน้อย 50</p>
        </div>
        {banned.length === 0 ? (
          <p className="page-sub">ไม่มีบัญชีถูกระงับ</p>
        ) : (
          <ul className="mod-list">
            {banned.map((u) => (
              <li className="mod-row" key={u.id}>
                <div>
                  <b>@{u.username}</b>{" "}
                  <span className="page-sub" style={{ display: "inline", margin: 0 }}>
                    ({u.name}) · คะแนน {u.conduct ?? 0}/100
                  </span>
                </div>
                <span className="mod-actions">
                  <UserDecision id={u.id} decision="unban" label="ปลดระงับ" tone="primary" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel settings-sec">
        <div className="settings-head">
          <h2>ถูกปฏิเสธ ({rejected.length})</h2>
          <p>ซ่อนจากสาธารณะ — อนุมัติกลับได้เมื่อแก้ไขแล้ว</p>
        </div>
        {rejected.length === 0 ? (
          <p className="page-sub">ไม่มีรายการถูกปฏิเสธ</p>
        ) : (
          <ul className="mod-list">
            {rejected.map((p) => <ProjectRow key={p.id} p={p} mode="rejected" />)}
          </ul>
        )}
      </section>
    </main>
  );
}
