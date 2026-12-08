export default function Loading() {
  return (
    <div className="sk-page" aria-busy="true" aria-label="กำลังโหลด">
      <div className="skeleton sk-title" />
      <div className="skeleton sk-sub" />
      <div className="sk-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div className="skeleton sk-card" key={i} />
        ))}
      </div>
    </div>
  );
}
