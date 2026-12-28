import AuthShowcase from "@/components/AuthShowcase";
import { BrandTicker, thaiNum } from "@/components/Brand";
import type { ProjectView } from "@/lib/queries";

export type AuthStats = { projects: number; categories: number };

/**
 * หน้านำเสนอ "ลาน" ข้างฟอร์มเข้าสู่ระบบ/สมัคร
 * อยู่บนพื้นน้ำเงินผืนเดียวกับฟอร์ม (ไม่แยกกล่อง) — เลื่อนอ่านต่อลงไปได้
 * เป็น server component ทั้งหมด ยกเว้นสไลด์โปรเจค
 */
export default function AuthStory({
  projects,
  stats,
  mode,
}: {
  projects: ProjectView[];
  stats: AuthStats;
  mode: "login" | "register";
}) {
  return (
    <div className="auth-story">
      <section className="st-hero">
        <div className="st-kicker">
          <span className="st-dot" aria-hidden="true" />
          ที่รวมโปรเจคคนไทย
        </div>
        <h2 className="st-title">
          มีปัญหา
          <br />
          หรือมีทางแก้
          <br />
          <span>ก็มาที่ลาน.</span>
        </h2>
        <p className="st-lead">
          ลานคือที่ที่คนไทยเอาโปรเจคที่ทำขึ้นมาแก้ปัญหาจริงมาวางให้ทุกคนลองใช้ฟรี — เขียนเอง หรือให้ AI ช่วยทำ ก็ลงได้
        </p>
        <dl className="st-stats">
          <div>
            <dd>{thaiNum(stats.projects, 1)}</dd>
            <dt>โปรเจคบนลาน</dt>
          </div>
          <div>
            <dd>{thaiNum(stats.categories, 1)}</dd>
            <dt>หมวดหมู่</dt>
          </div>
          <div>
            <dd>๐</dd>
            <dt>บาท ค่าใช้จ่าย</dt>
          </div>
        </dl>
      </section>

      <BrandTicker />

      <section className="st-block">
        <div className="st-label">
          <b>๐๑</b> ใช้ยังไง
        </div>
        <ol className="st-steps">
          <li>
            <b>พิมพ์ปัญหาที่เจอ</b>
            <span>ไม่ต้องรู้ชื่อแอป เช่น “อยากจดรายจ่าย” หรือ “จำตัวละครไม่ได้”</span>
          </li>
          <li>
            <b>เจอโปรเจคที่แก้ได้</b>
            <span>ทุกโปรเจคบอกไว้ชัดว่าแก้ปัญหาอะไร ใครทำ ใช้ได้แล้วหรือยัง</span>
          </li>
          <li>
            <b>ลอง แล้วคุยกับคนทำ</b>
            <span>กดถูกใจ คอมเมนต์ หรือแชทหาคนทำได้ตรงๆ ช่วยให้แอปดีขึ้น</span>
          </li>
        </ol>
      </section>

      <section className="st-block">
        <div className="st-label">
          <b>๐๒</b> คุณจะได้อะไร
        </div>
        <div className="st-gets">
          <div>
            <small>ถ้าคุณ “มีปัญหา”</small>
            <ul>
              <li>เจอเครื่องมือที่คนไทยทำ เข้าใจบริบทเรา</li>
              <li>ลองฟรี ไม่ต้องติดตั้งก่อน</li>
              <li>ถามผู้ช่วยของลานให้หาให้ก็ได้</li>
            </ul>
          </div>
          <div>
            <small>ถ้าคุณ “มีทางแก้”</small>
            <ul>
              <li>ลงโปรเจคฟรี ให้คนที่เจอปัญหาเจอคุณ</li>
              <li>ได้คนลองจริง ได้คอมเมนต์จริง</li>
              <li>มีหน้าโปรไฟล์รวมผลงานไว้โชว์</li>
            </ul>
          </div>
        </div>
      </section>

      {projects.length > 0 && (
        <section className="st-block">
          <div className="st-label">
            <b>๐๓</b> ตัวอย่างบนลานตอนนี้
          </div>
          <AuthShowcase projects={projects} />
        </section>
      )}

      <section className="st-end">
        <p>
          {mode === "login" ? "พร้อมแล้ว? เข้าสู่ระบบได้เลย" : "สมัครฟรี ใช้เวลาไม่ถึงนาที"}
        </p>
        <a href="#auth-heading" className="st-up">
          ↑ {mode === "login" ? "ไปที่ฟอร์มเข้าสู่ระบบ" : "ไปที่ฟอร์มสมัคร"}
        </a>
      </section>
    </div>
  );
}
