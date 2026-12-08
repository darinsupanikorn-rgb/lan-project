import Link from "next/link";

/**
 * EmptyProjects — ข้อความเชิญชวนให้ลงโปรเจค
 * ใช้ตอนยังไม่มีโปรเจคในที่นั้น ๆ
 */
export default function EmptyProjects({
  compact = false,
  title = "มีโปรเจคอยากแชร์ไหม?",
  note = "ลงโปรเจคแรกของคุณ แล้วให้คนอื่นค้นเจอ ลองใช้ และคอมเมนต์ได้เลย",
  canCreate = false,
}: {
  compact?: boolean;
  title?: string;
  note?: string;
  canCreate?: boolean;
}) {
  return (
    <div className={`empty-proj ${compact ? "compact" : ""}`}>
      <div className="ep-glow" aria-hidden="true">
        <span className="ep-spark s1">✦</span>
        <span className="ep-spark s2">✦</span>
        <span className="ep-spark s3">✧</span>
      </div>

      <b className="ep-title">{title}</b>
      <span className="ep-note">{note}</span>

      <div className="ep-actions">
        {canCreate ? (
          <Link className="btn primary" href="/new">
            ＋ ลงโปรเจค
          </Link>
        ) : (
          <Link className="btn primary" href="/login?next=/new">
            เข้าสู่ระบบเพื่อลงโปรเจค
          </Link>
        )}
        <Link className="btn soft" href="/apps">
          ดูโปรเจคทั้งหมด
        </Link>
      </div>
    </div>
  );
}
