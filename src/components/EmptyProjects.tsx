import Link from "@/components/Link";

/** ช่องว่างแบบเรียบ ๆ — ไม่ตกแต่งเยอะ */
export default function EmptyProjects({
  compact = false,
  canCreate = false,
}: {
  compact?: boolean;
  canCreate?: boolean;
}) {
  return (
    <div className={`empty-proj ${compact ? "compact" : ""}`}>
      {canCreate ? (
        <Link className="empty-proj-link" href="/new">
          ลงโปรเจค
        </Link>
      ) : (
        <span className="empty-proj-text">ยังไม่มีผลงาน</span>
      )}
    </div>
  );
}
