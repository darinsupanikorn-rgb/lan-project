import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { createReportAction } from "@/app/actions";
import { getProject } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { localizeProjects } from "@/lib/translate";

export const dynamic = "force-dynamic";

const REASONS = [
  "เนื้อหาไม่เหมาะสม",
  "ลิงก์เสีย / ใช้งานไม่ได้",
  "ไม่ใช่ผลงานของผู้โพสต์",
  "หลอกลวง / อันตราย",
  "อื่น ๆ",
];

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { slug } = await params;
  const { sent, error } = await searchParams;
  const original = await getProject(slug, (await getCurrentUser())?.id);
  if (!original) notFound();
  const [project] = await localizeProjects([original]);

  if (sent) {
    return (
      <main className="narrow">
        <h1 className="page-title">ได้รับรายงานแล้ว</h1>
        <p className="page-sub">
          ขอบคุณที่ช่วยดูแลชุมชน — ทีมงานจะตรวจสอบ “{project.title}” โดยเร็วที่สุด
        </p>
        <div className="nf-links">
          <Link className="btn primary" href={`/p/${project.slug}`}>
            กลับไปที่โปรเจค
          </Link>
          <Link className="btn" href="/">
            หน้าแรก
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="narrow">
      <nav className="crumbs">
        <Link href={`/p/${project.slug}`}>{project.title}</Link>
        <span className="sep">›</span>
        <span className="cur">รายงาน</span>
      </nav>

      <h1 className="page-title">รายงานโปรเจค</h1>
      <p className="page-sub">บอกเราว่ามีปัญหาอะไร — ข้อมูลของคุณจะไม่ถูกเปิดเผย</p>

      {error && <div className="alert bad">เลือกเหตุผลก่อนส่งรายงาน</div>}

      <form className="form" action={createReportAction}>
        <input type="hidden" name="targetType" value="project" />
        <input type="hidden" name="targetId" value={project.id} />
        <input type="hidden" name="slug" value={project.slug} />

        <div className="field">
          <span className="field-label">เหตุผล</span>
          <div className="radio-col">
            {REASONS.map((r) => (
              <label className="radio-row" key={r}>
                <input type="radio" name="reason" value={r} required />
                <span>
                  <strong>{r}</strong>
                </span>
              </label>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">รายละเอียดเพิ่มเติม (ไม่บังคับ)</span>
          <textarea name="detail" rows={4} maxLength={600} placeholder="อธิบายสิ่งที่พบ…" />
        </label>

        <button className="btn primary form-submit" type="submit">
          ส่งรายงาน
        </button>
      </form>
    </main>
  );
}
