import { redirect } from "next/navigation";
import { createProjectAction } from "@/app/actions";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const CATEGORIES = [
  "เครื่องมือ",
  "การศึกษา",
  "ธุรกิจ",
  "การเงิน",
  "ครีเอทีฟ",
  "เกม",
  "สุขภาพ",
  "ท่องเที่ยว",
  "อื่น ๆ",
];

const GRADIENTS = ["g1", "g2", "g3", "g4", "g5", "g6", "g7", "g8"];

const ERRORS: Record<string, string> = {
  cover: "ภาพปกไม่ผ่าน — ต้องเป็น PNG/JPG/WebP/GIF และไม่เกิน 4 MB",
  video: "วิดีโอไม่ผ่าน — ต้องเป็น MP4/WebM และไม่เกิน 12 MB",
  missing: "กรอกชื่อโปรเจคและคำอธิบายสั้นให้ครบ",
};

export default async function NewProjectPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/new");

  const { error } = await searchParams;

  return (
    <main className="narrow">
      <h1 className="page-title">ลงโปรเจค</h1>
      <p className="page-sub">
        เล่าให้คนอื่นรู้ว่ามันแก้อะไร — บรรทัด “ทำอะไรได้บ้าง” สำคัญที่สุด
      </p>

      {error && ERRORS[error] && <div className="alert bad">{ERRORS[error]}</div>}

      <form className="form" action={createProjectAction}>
        <label className="field">
          <span className="field-label">ชื่อโปรเจค *</span>
          <input name="title" required maxLength={80} placeholder="เช่น ติวเตอร์ AI" />
        </label>

        <label className="field">
          <span className="field-label">ทำอะไรได้บ้าง * (1 บรรทัด)</span>
          <input
            name="tagline"
            required
            maxLength={160}
            placeholder="อัปไฟล์เรียน แล้วให้ AI ออกข้อสอบให้ทบทวน"
          />
        </label>

        <label className="field">
          <span className="field-label">แก้ปัญหาอะไร</span>
          <input
            name="problem"
            maxLength={400}
            placeholder="ช่วงสอบเพื่อนต้องเสียเงินซื้อแอปติว"
          />
        </label>

        <label className="field">
          <span className="field-label">รายละเอียด</span>
          <textarea name="description" rows={5} maxLength={2000} placeholder="เล่าเพิ่มเติม…" />
        </label>

        <div className="field-row">
          <label className="field">
            <span className="field-label">หมวดหมู่ (พิมพ์หมวดใหม่ได้)</span>
            <input
              name="category"
              list="category-options"
              defaultValue="เครื่องมือ"
              maxLength={40}
              placeholder="เช่น การศึกษา / เกม / งานบ้าน"
            />
            <datalist id="category-options">
              {CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>

          <label className="field">
            <span className="field-label">สถานะ</span>
            <select name="status" defaultValue="live">
              <option value="live">ใช้งานได้แล้ว</option>
              <option value="building">กำลังพัฒนา</option>
              <option value="idea">แนวคิด</option>
            </select>
          </label>

          <label className="field">
            <span className="field-label">สีภาพปก</span>
            <select name="gradient" defaultValue="g1">
              {GRADIENTS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="field-row">
          <label className="field">
            <span className="field-label">ภาพปก (≤ 4 MB)</span>
            <input type="file" name="cover" accept="image/png,image/jpeg,image/webp,image/gif" />
          </label>
          <label className="field">
            <span className="field-label">วิดีโอ (≤ 12 MB)</span>
            <input type="file" name="video" accept="video/mp4,video/webm" />
          </label>
        </div>

        <label className="field">
          <span className="field-label">หรือลิงก์วิดีโอ (YouTube / Loom)</span>
          <input name="videoUrl" type="url" placeholder="https://youtube.com/watch?v=..." />
        </label>

        <label className="field">
          <span className="field-label">ลิงก์ใช้งานจริง</span>
          <input name="liveUrl" type="url" placeholder="https://…" />
        </label>

        <label className="field">
          <span className="field-label">ลิงก์โค้ด (ถ้ามี)</span>
          <input name="repoUrl" type="url" placeholder="https://github.com/…" />
        </label>

        <label className="field">
          <span className="field-label">เทคโนโลยี (คั่นด้วย comma)</span>
          <input name="tech" placeholder="Next.js, Supabase, Tailwind" />
        </label>

        <button className="btn primary form-submit" type="submit">
          เผยแพร่โปรเจค
        </button>
      </form>
    </main>
  );
}
