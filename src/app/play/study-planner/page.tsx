import Link from "@/components/Link";
import BackButton from "@/components/BackButton";
import StudyBoard, { type StudyTask } from "@/components/StudyBoard";
import StudyGuest from "@/components/StudyGuest";
import { bangkokToday, isRealDay } from "@/lib/day";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import {
  addStudyTaskAction,
  deleteStudyTaskAction,
  toggleStudyTaskAction,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "วางแผนการอ่านหนังสือ" };

export default async function StudyPlannerPage() {
  const me = await getCurrentUser();
  const today = bangkokToday();
  const tasks = me
    ? await db
        .prepare(
          `SELECT id, title, subject, due, minutes, done FROM study_tasks
           WHERE user_id = ? ORDER BY done ASC, due ASC, created_at DESC`,
        )
        .all<StudyTask>(me.id)
    : [];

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

      {me ? (
        <StudyBoard
          tasks={tasks.map((t) => ({ ...t, due: isRealDay(t.due ?? "") ? t.due : "" }))}
          today={today}
          add={addStudyTaskAction}
          toggle={toggleStudyTaskAction}
          remove={deleteStudyTaskAction}
        />
      ) : (
        <>
          <StudyGuest today={today} />
          <p className="ai-note">
            ใช้ได้เลยไม่ต้องสมัคร แผนเก็บไว้ในเครื่องนี้ ถ้าอยากเปิดจากเครื่องอื่น{" "}
            <Link href="/login?next=/play/study-planner">เข้าสู่ระบบ</Link>
          </p>
        </>
      )}
    </main>
  );
}
