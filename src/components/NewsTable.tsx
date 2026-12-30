import Link from "@/components/Link";
import type { NewsItem } from "@/lib/queries";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

export default function NewsTable({ items }: { items: NewsItem[] }) {
  return (
    <div className="table-wrap">
      <table className="news-table">
        <thead>
          <tr>
            <th>วัน</th>
            <th>ข่าว</th>
            <th>หมวด</th>
          </tr>
        </thead>
        <tbody>
          {items.map((n) => (
            <tr key={n.id}>
              <td className="nt-date">{fmtDate(n.publishedAt)}</td>
              <td className="nt-title">
                {n.href ? <Link href={n.href}>{n.title}</Link> : n.title}
                {n.body && <span className="nt-body">{n.body}</span>}
              </td>
              <td>{n.tag && <span className="nt-tag">{n.tag}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
