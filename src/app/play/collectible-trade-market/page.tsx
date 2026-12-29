import Link from "@/components/Link";
import BackButton from "@/components/BackButton";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import {
  buyMarketItemAction,
  createMarketItemAction,
  deleteMarketItemAction,
} from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "ตลาดของสะสม" };

type Item = {
  id: string;
  seller_id: string;
  seller_username: string;
  title: string;
  category: string | null;
  price: number;
  item_condition: string | null;
  description: string | null;
  status: string;
  created_at: string;
};

const SORTS = [
  { key: "new", label: "ใหม่สุด" },
  { key: "cheap", label: "ราคาต่ำ" },
  { key: "price", label: "ราคาสูง" },
];

export default async function MarketPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; sort?: string }>;
}) {
  const me = await getCurrentUser();
  const { cat = "", sort = "new" } = await searchParams;

  const where: string[] = [];
  const args: unknown[] = [];
  if (cat) {
    where.push("m.category = ?");
    args.push(cat);
  }

  const order =
    sort === "cheap" ? "m.price ASC" : sort === "price" ? "m.price DESC" : "m.created_at DESC";

  const items = await db
    .prepare(
      `SELECT m.*, s.username AS seller_username
       FROM market_items m JOIN users s ON s.id = m.seller_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY (m.status = 'sold') ASC, ${order}`,
    )
    .all<Item>(...args);

  const cats = await db
    .prepare("SELECT DISTINCT category FROM market_items WHERE category <> '' ORDER BY category")
    .all<{ category: string }>();

  const available = items.filter((i) => i.status === "available");
  const sold = items.filter((i) => i.status === "sold");
  const totalValue = available.reduce((s, i) => s + i.price, 0);

  const qs = (next: { cat?: string; sort?: string }) => {
    const p = new URLSearchParams();
    const c = next.cat ?? cat;
    const s = next.sort ?? sort;
    if (c) p.set("cat", c);
    if (s && s !== "new") p.set("sort", s);
    return `/play/collectible-trade-market${p.toString() ? "?" + p.toString() : ""}`;
  };

  return (
    <main className="narrow planner">
      <BackButton />

      <div className="planner-head">
        <div>
          <h1 className="page-title">ตลาดของสะสม</h1>
          <p className="page-sub">ซื้อ ขาย แลกของสะสมกับคนที่ชอบเหมือนกัน</p>
        </div>
        <Link className="btn soft" href="/p/collectible-trade-market">
          ดูโปรเจค
        </Link>
      </div>

      <div className="planner-sum">
        <div>
          <b>{available.length}</b>
          <span>ประกาศที่ขายอยู่</span>
        </div>
        <div>
          <b>{sold.length}</b>
          <span>ขายแล้ว</span>
        </div>
        <div>
          <b>{totalValue.toLocaleString("th-TH")}</b>
          <span>มูลค่ารวม (บาท)</span>
        </div>
      </div>

      <div className="mk-toolbar">
        <div className="chip-row">
          <Link className={`q-chip ${!cat ? "on" : ""}`} href={qs({ cat: "" })}>
            ทั้งหมด
          </Link>
          {cats.map((c) => (
            <Link
              key={c.category}
              className={`q-chip ${cat === c.category ? "on" : ""}`}
              href={qs({ cat: c.category })}
            >
              {c.category}
            </Link>
          ))}
        </div>

        <div className="chip-row">
          {SORTS.map((s) => (
            <Link
              key={s.key}
              className={`q-chip ${sort === s.key ? "on" : ""}`}
              href={qs({ sort: s.key })}
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>

      {me ? (
        <details className="mk-add" open={items.length === 0}>
          <summary>＋ ลงประกาศขายของสะสม</summary>
          <form className="form mk-form" action={createMarketItemAction}>
            <div className="field-row">
              <label className="field">
                <span className="field-label">ชื่อของ *</span>
                <input name="title" required maxLength={80} placeholder="เช่น การ์ดโปเกมอนชุดแรก" />
              </label>
              <label className="field">
                <span className="field-label">หมวด</span>
                <input name="category" maxLength={30} placeholder="การ์ด / ฟิกเกอร์ / หนังสือ" />
              </label>
            </div>

            <div className="field-row">
              <label className="field">
                <span className="field-label">ราคา (บาท)</span>
                <input name="price" type="number" min={0} max={9999999} defaultValue={0} />
              </label>
              <label className="field">
                <span className="field-label">สภาพ</span>
                <select name="condition" defaultValue="สภาพดี">
                  <option>ใหม่</option>
                  <option>สภาพดี</option>
                  <option>มือสอง</option>
                  <option>มีตำหนิ</option>
                </select>
              </label>
            </div>

            <label className="field">
              <span className="field-label">รายละเอียด</span>
              <textarea name="description" rows={2} maxLength={300} placeholder="เล่าสภาพ ที่มา หรือสิ่งที่อยากแลก…" />
            </label>

            <button className="btn primary" type="submit">
              ลงประกาศ
            </button>
          </form>
        </details>
      ) : (
        <p className="empty">
          <Link href="/login?next=/play/collectible-trade-market">เข้าสู่ระบบ</Link> เพื่อลงประกาศหรือซื้อของ
        </p>
      )}

      {items.length === 0 ? (
        <p className="empty">ยังไม่มีประกาศในหมวดนี้</p>
      ) : (
        <div className="mk-grid">
          {items.map((it) => (
            <article className={`mk-card ${it.status}`} key={it.id}>
              <div className="mk-top">
                <span className="mk-cat">{it.category || "ของสะสม"}</span>
                {it.status === "sold" && <span className="mk-sold">ขายแล้ว</span>}
              </div>

              <h3>{it.title}</h3>
              {it.item_condition && <span className="mk-cond">{it.item_condition}</span>}
              {it.description && <p>{it.description}</p>}

              <div className="mk-price">{it.price.toLocaleString("th-TH")} ฿</div>

              <div className="mk-foot">
                <Link href={`/u/${it.seller_username}`}>@{it.seller_username}</Link>

                {it.status === "available" && me && it.seller_id !== me.id && (
                  <form action={buyMarketItemAction}>
                    <input type="hidden" name="id" value={it.id} />
                    <button className="btn primary mk-btn" type="submit">
                      ซื้อ / สนใจ
                    </button>
                  </form>
                )}

                {it.status === "available" && me && it.seller_id === me.id && (
                  <form action={deleteMarketItemAction}>
                    <input type="hidden" name="id" value={it.id} />
                    <button className="btn soft mk-btn" type="submit">
                      ลบประกาศ
                    </button>
                  </form>
                )}

                {it.status === "sold" && <span className="mk-done">ปิดการขาย</span>}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
