import Link from "next/link";
import { createHash, randomBytes } from "node:crypto";
import Avatar from "@/components/Avatar";
import { submitGameResultAction } from "@/app/actions";
import { db, uid } from "@/lib/db";
import { currentGame } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata = { title: "มินิเกมประจำสัปดาห์ — Lan Project" };

export default async function GamePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const me = await getCurrentUser();
  const game = await currentGame(me?.id ?? null);
  const { saved, error } = await searchParams;

  // ออก play session token สำหรับบันทึกผล (เก็บแค่ hash ใน DB, token จริงอยู่ในฟอร์มของผู้เล่นเอง)
  let playToken = "";
  if (me && game.id) {
    try {
      await db.prepare("DELETE FROM game_sessions WHERE expires_at < now()").run();
      playToken = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(playToken).digest("hex");
      await db
        .prepare("INSERT INTO game_sessions (id, token_hash, user_id, game_id, expires_at) VALUES (?, ?, ?, ?, now() + interval '45 minutes')")
        .run(uid(), tokenHash, me.id, game.id);
    } catch {
      playToken = "";
    }
  }

  const live = game.featured?.links.find(
    (l) => l.kind === "live" && l.href && l.href !== "#",
  );
  const playHref = live?.href ?? (game.featured ? `/p/${game.featured.slug}` : "/");
  const playExternal = Boolean(live);

  return (
    <main className="narrow narrow-wide game-page">
      <div className="game-head">
        <div>
          <h1 className="page-title">มินิเกมประจำสัปดาห์</h1>
          <p className="page-sub">
            สัปดาห์นี้ระบบสุ่มโปรเจคเกมมา 1 ตัว — เข้าไปเล่นในโปรเจคนั้น แล้วกลับมาบันทึกว่าใครชนะ
          </p>
        </div>
        <div className="game-week">
          <span>สัปดาห์นี้</span>
          <b>{game.label}</b>
          <em>{game.week}</em>
        </div>
      </div>

      {saved && <div className="alert ok">บันทึกผลการเล่นแล้ว</div>}
      {error === "empty" && (
        <div className="alert bad">ใส่ผลอย่างน้อยหนึ่งอย่าง: ชนะ / คะแนน / โน้ต</div>
      )}
      {error === "token" && (
        <div className="alert bad">เซสชันการเล่นไม่ถูกต้องหรือหมดอายุ — เปิดหน้านี้ใหม่อีกครั้งก่อนบันทึกผล</div>
      )}
      {error === "toosoon" && (
        <div className="alert bad">บันทึกเร็วเกินไป — กรุณาเล่นอย่างน้อย 10 วินาทีก่อนบันทึกผล</div>
      )}
      {error === "cap" && (
        <div className="alert bad">คะแนนเกินขีดสูงสุดของเกมนี้</div>
      )}

      {game.featured && (
        <section className="game-featured">
          <span className="gf-kicker">🎲 โปรเจคเกมที่ถูกสุ่มสัปดาห์นี้</span>
          <Link className="gf-title" href={`/p/${game.featured.slug}`}>
            {game.featured.title}
          </Link>
          <p className="gf-tagline">{game.featured.tagline}</p>
          <div className="gf-by">
            โดย{" "}
            <Link href={`/u/${game.featured.author.username}`}>
              {game.featured.author.name}
            </Link>
          </div>
          <div className="gf-actions">
            <a
              className="btn primary"
              href={playHref}
              {...(playExternal
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
            >
              เข้าไปเล่น ↗
            </a>
            <Link className="btn" href={`/p/${game.featured.slug}`}>
              ดูรายละเอียด
            </Link>
          </div>
        </section>
      )}

      <section className="sec">
        <div className="sec-head">
          <h2>
            <span className="idx">01</span>ตารางผู้ชนะ
          </h2>
          <span className="more">{game.players.length} ผู้เล่นสัปดาห์นี้</span>
        </div>

        {game.players.length === 0 ? (
          <p className="empty">ยังไม่มีผู้เล่นสัปดาห์นี้ — เป็นคนแรกที่บันทึกผล</p>
        ) : (
          <div className="game-board">
            {game.players.map((p, i) => (
              <div className={`game-row ${i === 0 ? "voted" : ""}`} key={p.user.id}>
                <span className={`gr-rank ${i < 3 ? "top" : ""}`}>
                  {i === 0 ? "♛" : i + 1}
                </span>
                <Avatar user={p.user} />
                <div className="gr-main">
                  <Link className="gr-title" href={`/u/${p.user.username}`}>
                    {p.user.name}
                  </Link>
                  <span className="gr-sub">{p.note || "ผู้เล่น"}</span>
                </div>
                <span className="gr-score">
                  <b>{p.wins}</b> ชนะ · <b>{p.score.toLocaleString("th-TH")}</b> คะแนน
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="sec">
        <div className="sec-head">
          <h2>
            <span className="idx">02</span>บันทึกผลการเล่น
          </h2>
        </div>

        {!me ? (
          <p className="empty">
            <Link href="/login?next=/game">เข้าสู่ระบบ</Link> ก่อนเพื่อบันทึกผล
          </p>
        ) : (
          <form className="game-result" action={submitGameResultAction}>
            <input type="hidden" name="token" value={playToken} />
            <label className="gr-check">
              <input type="checkbox" name="win" />
              ชนะรอบนี้
            </label>
            <input
              name="score"
              type="number"
              min={0}
              max={10000}
              placeholder="คะแนน (ถ้ามี)"
              aria-label="คะแนน"
            />
            <input
              name="note"
              maxLength={80}
              placeholder="โน้ตสั้น ๆ (ไม่บังคับ)"
              aria-label="โน้ต"
            />
            <button className="btn primary" type="submit">
              บันทึกผล
            </button>
          </form>
        )}

        <p className="page-sub">
          บันทึกได้สัปดาห์ละครั้ง — ส่งใหม่ได้เฉพาะเมื่อคะแนนดีกว่าเดิม ระบบเก็บค่าสูงสุดไว้ · คะแนนต้องมาจากรอบที่เล่นในรอบนี้เท่านั้น
        </p>
      </section>
    </main>
  );
}
