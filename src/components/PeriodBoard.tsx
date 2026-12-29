import { addDays, diffDays, formatDay } from "@/lib/day";

/** start_date ต้องเป็นวันที่มีจริง เรียงเก่า → ใหม่ */
export type PeriodLog = { id: string; start_date: string; note: string | null };

type FormAction = (data: FormData) => void | Promise<void>;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const thDate = (day: string) => formatDay(day, { day: "numeric", month: "short", year: "2-digit" });

function MonthCalendar({
  year,
  month,
  marks,
}: {
  year: number;
  month: number;
  marks: Record<string, string[]>;
}) {
  const first = new Date(Date.UTC(year, month, 1));
  const startDow = first.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: startDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="cal">
      <div className="cal-title">
        {first.toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" })}
      </div>
      <div className="cal-grid">
        {["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"].map((d) => (
          <span key={d} className="cal-dow">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <span key={i} className="cal-cell empty" />;
          const key = iso(new Date(Date.UTC(year, month, d)));
          const tags = marks[key] ?? [];
          return (
            <span key={i} className={`cal-cell ${tags.join(" ")}`}>
              {d}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** ปฏิทินรอบเดือน — หน้าตาเดียวกันทั้งแบบเก็บในบัญชีและแบบเก็บในเครื่อง */
export default function PeriodBoard({
  logs,
  today,
  add,
  remove,
}: {
  logs: PeriodLog[];
  today: string;
  add: FormAction;
  remove: FormAction;
}) {
  const starts = logs.map((l) => l.start_date);

  const diffs = starts
    .slice(1)
    .map((d, i) => diffDays(starts[i], d))
    .filter((n) => n >= 15 && n <= 60);
  const avg = diffs.length ? Math.round(diffs.reduce((a, b) => a + b, 0) / diffs.length) : 28;

  const last = starts.at(-1) ?? "";
  const next = last ? addDays(last, avg) : "";
  const daysUntil = next ? diffDays(today, next) : null;
  const ovulation = next ? addDays(next, -14) : "";
  const fertileStart = ovulation ? addDays(ovulation, -5) : "";
  const fertileEnd = ovulation ? addDays(ovulation, 1) : "";

  const marks: Record<string, string[]> = {};
  const mark = (d: string, tag: string) => {
    (marks[d] ??= []).push(tag);
  };
  for (const l of logs) for (let i = 0; i < 5; i++) mark(addDays(l.start_date, i), "period");
  if (next) for (let i = 0; i < 5; i++) mark(addDays(next, i), "predicted");
  if (fertileStart && fertileEnd) {
    for (let d = fertileStart; d <= fertileEnd; d = addDays(d, 1)) mark(d, "fertile");
  }
  if (ovulation) mark(ovulation, "ovulation");

  const [year, month] = today.split("-").map(Number);
  const months = [
    { y: year, m: month - 1 },
    { y: month === 12 ? year + 1 : year, m: month % 12 },
  ];

  return (
    <>
      <div className="period-status">
        <div className="ps-main">
          <span className="ps-k">รอบถัดไป (คาดการณ์)</span>
          <b>{last ? thDate(next) : "ยังไม่มีข้อมูล"}</b>
          <span className="ps-sub">
            {last
              ? daysUntil !== null && daysUntil >= 0
                ? `อีก ${daysUntil} วัน`
                : `เลยกำหนดมา ${-(daysUntil ?? 0)} วัน`
              : "เพิ่มวันแรกของรอบล่าสุดด้านล่าง"}
          </span>
        </div>
        <div className="ps-facts">
          <div>
            <b>{avg}</b>
            <span>รอบเฉลี่ย (วัน)</span>
          </div>
          <div>
            <b>{last ? thDate(last) : "—"}</b>
            <span>รอบล่าสุด</span>
          </div>
          <div>
            <b>{ovulation ? thDate(ovulation) : "—"}</b>
            <span>คาดว่าไข่ตก</span>
          </div>
        </div>
      </div>

      <div className="cal-grid-2">
        {months.map((m) => (
          <MonthCalendar key={`${m.y}-${m.m}`} year={m.y} month={m.m} marks={marks} />
        ))}
      </div>

      <div className="cal-legend">
        <span><i className="lg-period" />รอบที่บันทึก</span>
        <span><i className="lg-predicted" />รอบที่คาด</span>
        <span><i className="lg-fertile" />ช่วงมีโอกาสมีบุตร</span>
        <span><i className="lg-ovu" />คาดว่าไข่ตก</span>
      </div>

      <form className="planner-add" action={add}>
        <input type="date" name="start" defaultValue={today} required aria-label="วันแรกของรอบ" />
        <input name="note" placeholder="โน้ต (ไม่บังคับ)" maxLength={80} aria-label="โน้ต" />
        <button className="btn primary" type="submit">
          บันทึกรอบ
        </button>
      </form>

      <section className="plan-group">
        <div className="plan-group-head">
          <span>ประวัติ</span>
          <em>{logs.length} รายการ</em>
        </div>

        {logs.length === 0 && <p className="empty">ยังไม่มีข้อมูล — บันทึกรอบแรกได้เลย</p>}

        {[...logs].reverse().map((l) => (
          <div className="plan-row" key={l.id}>
            <div className="plan-main">
              <b>{thDate(l.start_date)}</b>
              <span>{l.note || "รอบเดือน"}</span>
            </div>
            <form action={remove}>
              <input type="hidden" name="id" value={l.id} />
              <button className="plan-del" type="submit" aria-label="ลบรายการนี้">
                ×
              </button>
            </form>
          </div>
        ))}
      </section>

    </>
  );
}
