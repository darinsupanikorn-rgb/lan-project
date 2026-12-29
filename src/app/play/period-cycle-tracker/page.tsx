import Link from "@/components/Link";
import BackButton from "@/components/BackButton";
import PeriodBoard, { type PeriodLog } from "@/components/PeriodBoard";
import PeriodGuest from "@/components/PeriodGuest";
import { bangkokToday, isRealDay } from "@/lib/day";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { addPeriodAction, deletePeriodAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "นับรอบประจำเดือน" };

export default async function PeriodTrackerPage() {
  const me = await getCurrentUser();
  const today = bangkokToday();
  const logs = me
    ? await db
        .prepare("SELECT id, start_date, note FROM period_logs WHERE user_id = ? ORDER BY start_date ASC")
        .all<PeriodLog>(me.id)
    : [];

  return (
    <main className="narrow planner">
      <BackButton />

      <div className="planner-head">
        <div>
          <h1 className="page-title">นับรอบประจำเดือน</h1>
          <p className="page-sub">บันทึกวันแรกของรอบ แล้วดูรอบถัดไปและช่วงที่มีโอกาสมีบุตรได้</p>
        </div>
        <Link className="btn soft" href="/p/period-cycle-tracker">
          ดูโปรเจค
        </Link>
      </div>

      {me ? (
        <PeriodBoard
          logs={logs.filter((l) => isRealDay(l.start_date))}
          today={today}
          add={addPeriodAction}
          remove={deletePeriodAction}
        />
      ) : (
        <PeriodGuest today={today} />
      )}

      <p className="ai-note">
        {me ? (
          "ข้อมูลเห็นเฉพาะบัญชีคุณ"
        ) : (
          <>
            ใช้ได้เลยไม่ต้องสมัคร ข้อมูลอยู่ในเครื่องนี้เท่านั้น ไม่ส่งขึ้นเซิร์ฟเวอร์ ถ้าใช้เครื่องร่วมกับคนอื่น แนะนำให้{" "}
            <Link href="/login?next=/play/period-cycle-tracker">เข้าสู่ระบบ</Link>
          </>
        )}{" "}
        · เป็นการคาดการณ์จากรอบที่บันทึกไว้ ไม่ใช่คำแนะนำทางการแพทย์
      </p>
    </main>
  );
}
