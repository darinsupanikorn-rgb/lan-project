/** Skeleton ระหว่างเปลี่ยนหน้า — ให้เห็นทันทีที่กดลิงก์ (ไม่ค้างหน้าเดิมระหว่างรอ server) */
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-label="กำลังโหลด">
      <span className="pl-bar" aria-hidden="true" />
      <div className="pl-grid" aria-hidden="true">
        <span className="pl-skel" />
        <span className="pl-skel" />
        <span className="pl-skel" />
        <span className="pl-skel" />
        <span className="pl-skel" />
        <span className="pl-skel" />
      </div>
    </div>
  );
}
