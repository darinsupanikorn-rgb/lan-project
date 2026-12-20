import Link from "next/link";
import BackButton from "@/components/BackButton";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import {
  addStudyTaskAction,
  deleteStudyTaskAction,
  toggleStudyTaskAction,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "วางแผนการอ่านหนังสือ" };

type Task = {
  id: string;
  title: string;
  subject: string | null;
  due: string | null;
  minutes: number;
  done: number;
};

const fmtDay = (d: string) =>
  d
    ? new Date(d + "T00:00:00").toLocaleDateString("th-TH", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })
    : "ไม่มีกำหนด";

const today = () => new Date().toISOString().slice(0, 10);

export default async function StudyPlannerPage() {
  const me = await getCurrentUser();
  if (!me) redirect("/login?next=/play/study-planner");

  const tasks = await db
    .prepare(
      `SELECT id, title, subject, due, minutes, done FROM study_tasks
       WHERE user_id = ? ORDER BY done ASC, due ASC, created_at DESC`,
    )
    .all<Task>(me.id);

  const pending = tasks.filter((t) => !t.done);
  const doneList = tasks.filter((t) => t.done);
  const minutesLeft = pending.reduce((s, t) => s + (t.minutes ?? 0), 0);

  const groups = new Map<string, Task[]>();
  for (const t of pending) {
    const key = t.due || "";
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  }

  return (
    <main className="narrow planner">
      <BackButton />

      <div className="planner-head">
        <div>
          <h1 className="page-title">วางแผนการอ่านหนังสือ</h1>
          <p className="page-sub">
            จัดตารางอ่านหนังสือหรือชีวิตประจำวัน ตั้งเวลา แล้วติ๊กเมื่อทำเสร็จ
          </p>
        </div>
        <Link className="btn soft" href="/p/study-planner">
          ดูโปรเจค
        </Link>
      </div>

      <div className="planner-sum">
        <div>
          <b>{pending.length}</b>
          <span>งานที่ยังไม่เสร็จ</span>
        </div>
        <div>
          <b>{minutesLeft}</b>
          <span>นาทีที่เหลือ</span>
        </div>
        <div>
          <b>{doneList.length}</b>
          <span>ทำเสร็จแล้ว</span>
        </div>
      </div>

      <form className="planner-add" action={addStudyTaskAction}>
        <input name="title" placeholder="อ่านอะไรดี…" required maxLength={120} aria-label="งานที่ต้องทำ" />
        <input name="subject" placeholder="วิชา (ไม่บังคับ)" maxLength={40} aria-label="วิชา" />
        <input name="due" type="date" defaultValue={today()} aria-label="วันที่" />
        <input name="minutes" type="number" min={5} max={600} defaultValue={30} aria-label="นาที" />
        <button className="btn primary" type="submit">
          เพิ่มแผน
        </button>
      </form>

      {tasks.length === 0 && (
        <p className="empty">ยังไม่มีแผน — เพิ่มงานแรกด้านบนได้เลย</p>
      )}

      {[...groups.entries()].map(([due, list]) => (
        <section className="plan-group" key={due || "none"}>
          <div className="plan-group-head">
            <span>{fmtDay(due)}</span>
            <em>
              {list.length} งาน · {list.reduce((s, t) => s + t.minutes, 0)} นาที
            </em>
          </div>

          {list.map((t) => (
            <div className="plan-row" key={t.id}>
              <form action={toggleStudyTaskAction}>
                <input type="hidden" name="id" value={t.id} />
                <button className="plan-check" type="submit" aria-label="ทำเสร็จแล้ว" />
              </form>

              <div className="plan-main">
                <b>{t.title}</b>
                <span>
                  {t.subject ? <em className="plan-subj">{t.subject}</em> : null}
                  {t.minutes} นาที
                </span>
              </div>

              <form action={deleteStudyTaskAction}>
                <input type="hidden" name="id" value={t.id} />
                <button className="plan-del" type="submit" aria-label="ลบงานนี้">
                  ×
                </button>
              </form>
            </div>
          ))}
        </section>
      ))}

      {doneList.length > 0 && (
        <section className="plan-group">
          <div className="plan-group-head">
            <span>เสร็จแล้ว</span>
            <em>{doneList.length} งาน</em>
          </div>

          {doneList.map((t) => (
            <div className="plan-row done" key={t.id}>
              <form action={toggleStudyTaskAction}>
                <input type="hidden" name="id" value={t.id} />
                <button className="plan-check" type="submit" aria-label="ยกเลิกการเสร็จ">
                  ✓
                </button>
              </form>

              <div className="plan-main">
                <b>{t.title}</b>
                <span>
                  {t.subject ? <em className="plan-subj">{t.subject}</em> : null}
                  {t.minutes} นาที
                </span>
              </div>

              <form action={deleteStudyTaskAction}>
                <input type="hidden" name="id" value={t.id} />
                <button className="plan-del" type="submit" aria-label="ลบงานนี้">
                  ×
                </button>
              </form>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
