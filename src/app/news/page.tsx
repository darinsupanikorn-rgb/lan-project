import { PageBanner } from "@/components/Brand";
import Link from "@/components/Link";
import NewsTable from "@/components/NewsTable";
import { weeklyNews } from "@/lib/queries";
import { weekId } from "@/lib/week";
import { translateFields } from "@/lib/translate";

export const metadata = { title: "ข่าวประจำสัปดาห์ — Lan Project" };

export default async function NewsPage() {
  const all = await translateFields(await weeklyNews(undefined, 60), ["title", "body"]);
  const groups = new Map<string, typeof all>();
  for (const n of all) {
    const list = groups.get(n.week) ?? [];
    list.push(n);
    groups.set(n.week, list);
  }

  const thisWeek = weekId();

  return (
    <>
      <PageBanner kicker="อัปเดตจากลาน" title="ข่าวประจำสัปดาห์" sub="สรุปสิ่งที่เกิดขึ้นบนลานในแต่ละสัปดาห์" />
    <main className="narrow narrow-wide">
      {groups.size === 0 && <p className="empty">ยังไม่มีข่าว</p>}

      {[...groups.entries()].map(([week, items]) => (
        <section className="sec" key={week}>
          <div className="sec-head">
            <h2>
              <span className="idx">{week === thisWeek ? "ใหม่" : "เก่า"}</span>
              สัปดาห์ {week}
              {week === thisWeek ? " (สัปดาห์นี้)" : ""}
            </h2>
          </div>
          <NewsTable items={items} />
        </section>
      ))}

      <p className="page-sub">
        <Link href="/">← กลับหน้าแรก</Link>
      </p>
    </main>
    </>
  );
}
