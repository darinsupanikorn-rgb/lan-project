import Link from "@/components/Link";
import { createFeedbackAction } from "@/app/actions";
import { safeLocalPath } from "@/lib/safe-path";
import { getCurrentUser } from "@/lib/session";

export const metadata = { title: "ส่งความคิดเห็น — Lan Project" };
export const dynamic = "force-dynamic";

const KINDS = [
  { value: "bug", label: "ปัญหาการใช้งาน" },
  { value: "idea", label: "ข้อเสนอแนะ" },
  { value: "other", label: "อื่น ๆ" },
];

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string; from?: string; to?: string }>;
}) {
  const { sent, error, from, to } = await searchParams;
  const toAdmin = to === "admin";
  const safeFrom = safeLocalPath(from);

  if (sent) {
    return (
      <main className="narrow">
        <h1 className="page-title">ได้รับความคิดเห็นแล้ว</h1>
        <p className="page-sub">
          ขอบคุณที่สละเวลาบอกเรา — ทีมงานจะอ่านทุกข้อความ และนำไปปรับปรุงเว็บให้ดีขึ้น
        </p>
        <div className="nf-links">
          <Link className="btn primary" href="/">
            กลับหน้าแรก
          </Link>
          <Link className="btn" href={safeFrom || "/"}>
            กลับหน้าก่อน
          </Link>
        </div>
      </main>
    );
  }

  const user = await getCurrentUser();

  return (
    <main className="narrow">
      <h1 className="page-title">{toAdmin ? "ติดต่อแอดมิน" : "ส่งความคิดเห็น"}</h1>
      <p className="page-sub">
        {toAdmin ? (
          <>
            ฝากเรื่องไว้ได้เลย ไม่ต้องมีบัญชี ถ้าอยากให้ตอบกลับ ใส่ช่องทางติดต่อด้วย หรือ{" "}
            <Link href="/login?next=/contact">เข้าสู่ระบบเพื่อแชท</Link>
          </>
        ) : (
          "เจอปัญหา อะไรติดขัด หรืออยากให้ปรับอะไร บอกเราได้เลย — ส่งได้ทั้งสมาชิกและผู้เยี่ยมชม"
        )}
      </p>

      {error === "missing" && <div className="alert bad">พิมพ์ข้อความก่อนส่งนะ</div>}
      {error === "limit" && <div className="alert bad">ส่งบ่อยเกินไป — ลองใหม่ภายหลัง</div>}

      <form className="form" action={createFeedbackAction}>
        {safeFrom && <input type="hidden" name="pagePath" value={safeFrom} />}

        <div className="field">
          <span className="field-label">ประเภท</span>
          <div className="radio-col">
            {KINDS.map((k) => (
              <label className="radio-row" key={k.value}>
                <input type="radio" name="kind" value={k.value} defaultChecked={toAdmin && k.value === "other"} required />
                <span>
                  <strong>{k.label}</strong>
                </span>
              </label>
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">รายละเอียด</span>
          <textarea
            name="body"
            rows={5}
            maxLength={1000}
            required
            placeholder="เล่าสิ่งที่เจอหรือสิ่งที่อยากให้ปรับ…"
          />
        </label>

        <label className="field">
          <span className="field-label">ช่องทางติดต่อ (ไม่บังคับ)</span>
          <input
            name="contact"
            maxLength={120}
            placeholder="อีเมลหรือช่องทางติดต่อ (ไม่บังคับ)"
          />
        </label>

        {user && (
          <p className="page-sub">
            ส่งในชื่อ @{user.username} — แอดมินจะตอบกลับทางแชท หรือ <Link href="/contact">แชทกับแอดมินเลย</Link>
          </p>
        )}

        <button className="btn primary form-submit" type="submit">
          ส่งความคิดเห็น
        </button>
      </form>
    </main>
  );
}
