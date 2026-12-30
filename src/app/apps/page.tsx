import { BrandHead, thaiNum } from "@/components/Brand";
import EmptyProjects from "@/components/EmptyProjects";
import ProjectCard from "@/components/ProjectCard";
import { listAllProjectsForApps } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";
import { localizeProjects } from "@/lib/translate";

export const dynamic = "force-dynamic";

export const metadata = {
  title: `แอปทั้งหมด — ${SITE_NAME}`,
  description: "สำรวจแอปและโปรเจคทั้งหมดบน Lan Project แยกตามหมวดหมู่ ลองใช้งานจริงได้ทันที",
  alternates: { canonical: "/apps" },
  openGraph: {
    title: `แอปทั้งหมด — ${SITE_NAME}`,
    description: "สำรวจแอปและโปรเจคทั้งหมดบน Lan Project แยกตามหมวดหมู่",
    url: "/apps",
  },
};

export default async function AppsPage() {
  const me = await getCurrentUser();
  const projects = await localizeProjects(await listAllProjectsForApps(me?.id ?? null));

  const groups = new Map<string, typeof projects>();
  for (const p of projects) {
    const list = groups.get(p.category) ?? [];
    list.push(p);
    groups.set(p.category, list);
  }
  const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);

  const makers = new Set(projects.map((p) => p.author.username)).size;
  const anchor = (i: number) => `cat-${i + 1}`;

  return (
    <>
      {/* แบนเนอร์หัวหน้า: เต็มความกว้าง ชิดขอบ (อยู่นอกคอลัมน์เนื้อหา) */}
      <header className="apps-banner">
        <div className="ab-inner">
        <div className="ab-kicker">
          <span className="bhero-dot" aria-hidden="true" />
          สำรวจลาน
        </div>
        <h1 className="ab-title">แอปทั้งหมด</h1>
        <p className="ab-sub">ทุกโปรเจคที่คนไทยทำขึ้นมาแก้ปัญหา — เลือกหมวด แล้วกดลองได้เลย</p>
        <dl className="ab-stats">
          <div>
            <dt>โปรเจค</dt>
            <dd>{thaiNum(projects.length, 1)}</dd>
          </div>
          <div>
            <dt>หมวดหมู่</dt>
            <dd>{thaiNum(ordered.length, 1)}</dd>
          </div>
          <div>
            <dt>คนสร้าง</dt>
            <dd>{thaiNum(makers, 1)}</dd>
          </div>
        </dl>
        {ordered.length > 1 && (
          <nav className="ab-jump" aria-label="ไปที่หมวด">
            {ordered.map(([category, list], i) => (
              <a href={`#${anchor(i)}`} key={category}>
                {category}
                <span>{thaiNum(list.length, 1)}</span>
              </a>
            ))}
          </nav>
        )}
        </div>
      </header>

      <main className="narrow narrow-wide apps-page">

      {projects.length === 0 && <EmptyProjects canCreate={Boolean(me)} />}

      {ordered.map(([category, list], i) => (
        <section className="sec apps-sec" key={category} id={anchor(i)}>
          <BrandHead
            num={i + 1}
            kicker={`${thaiNum(list.length, 1)} โปรเจค`}
            title={category}
            href={`/c/${encodeURIComponent(category)}`}
            moreLabel="หมวดนี้ทั้งหมด ›"
          />
          {/* แต่ละหมวดโชว์แค่ 8 ใบแรก ที่เหลือกด "หมวดนี้ทั้งหมด" — หน้าไม่ยาวเป็นกิโล */}
          <div className="grid">
            {list.slice(0, 8).map((p) => (
              <ProjectCard key={p.slug} project={p} />
            ))}
          </div>
        </section>
      ))}
    </main>
    </>
  );
}
