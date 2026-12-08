import Link from "next/link";
import Avatar from "@/components/Avatar";
import EmptyProjects from "@/components/EmptyProjects";
import FollowButton from "@/components/FollowButton";
import NotFoundView from "@/components/NotFoundView";
import ProjectCard from "@/components/ProjectCard";
import RateStars from "@/components/RateStars";
import {
  getUserByUsername,
  isFollowing,
  listForkedProjects,
  listProfileReviews,
  listProjectsByAuthor,
  myProfileReview,
  myRatingFor,
  reviewStats,
} from "@/lib/queries";
import { saveProfileReviewAction } from "@/app/actions";
import { timeAgo } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const ROLE_LABEL = {
  viewer: "ผู้เข้าชม",
  developer: "นักพัฒนา",
  both: "นักพัฒนา · ผู้เข้าชม",
} as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const dev = await getUserByUsername(username);
  if (!dev) return { title: "ไม่พบนักพัฒนา — Lan Project", robots: { index: false } };
  return { title: `${dev.name} (@${dev.username}) — Lan Project`, description: dev.bio };
}

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { username } = await params;
  const { tab } = await searchParams;
  const activeTab = tab === "forks" ? "forks" : tab === "reviews" ? "reviews" : "projects";
  const dev = await getUserByUsername(username);
  if (!dev) {
    return <NotFoundView title="ไม่พบนักพัฒนาคนนี้" description="บัญชีนี้อาจถูกลบ หรือชื่อผู้ใช้เปลี่ยนไปแล้ว" />;
  }

  const me = await getCurrentUser();
  const isMine = me?.id === dev.id;
  const own = await listProjectsByAuthor(dev.username, me?.id ?? null);
  const forked = await listForkedProjects(dev.id, me?.id ?? null);
  const following = me ? await isFollowing(me.id, dev.id) : false;

  const myRating = !isMine && me ? await myRatingFor(me.id, dev.id) : 0;

  const revStats = await reviewStats(dev.id);
  const reviews = activeTab === "reviews" ? await listProfileReviews(dev.id) : [];
  const myReview =
    activeTab === "reviews" && !isMine && me ? await myProfileReview(me.id, dev.id) : null;

  const blocked =
    !isMine &&
    (dev.visibility === "private" || (dev.visibility === "followers" && !following));

  if (blocked) {
    return (
      <main className="narrow">
        <h1 className="page-title">โปรไฟล์นี้เป็นส่วนตัว</h1>
        <p className="page-sub">
          {dev.visibility === "followers"
            ? "ต้องกดติดตามก่อนจึงจะเห็นผลงาน"
            : "เจ้าของโปรไฟล์ได้ซ่อนผลงานไว้"}
        </p>
        <Link className="btn" href="/">
          กลับหน้าแรก
        </Link>
      </main>
    );
  }

  return (
    <main className="profile">
      {/* ---------- COVER ---------- */}
      <section className="prof-cover">
        {dev.coverUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={dev.coverUrl} alt="" />
        ) : (
          <span className="cover-empty">รูปหน้าปก</span>
        )}
        {isMine && (
          <Link className="cover-edit" href="/settings">
            ✎ แก้ไขรูปภาพหน้าปก
          </Link>
        )}
      </section>

      {/* ---------- HEADER ---------- */}
      <section className="prof-head">
        <Avatar user={dev} className="avatar" />

        <div>
          <div className="name-row">
            <h1>{dev.name}</h1>
            {dev.verified && (
              <span className="verified" title="ยืนยันแล้ว">
                ✓
              </span>
            )}
            <span className="handle">@{dev.username}</span>
            <span className={`role-badge role-${dev.role}`}>{ROLE_LABEL[dev.role]}</span>
          </div>

          <p className="bio">{dev.bio || "ยังไม่มีคำแนะนำตัว"}</p>

          <div className="prof-meta">
            <span>สมาชิก #{dev.memberNo}</span>
            {dev.devRank > 0 && <span>นักพัฒนา #{dev.devRank}</span>}
            {dev.track && <span>สาย {dev.track}</span>}
            {dev.age > 0 && <span>อายุ {dev.age} ปี</span>}
          </div>

          <div className="trust" title={`ความน่าเชื่อถือ ${dev.trust} จาก 5`}>
            <span className="trust-label">ความน่าเชื่อถือ</span>
            <span className="stars" aria-label={`${dev.trust} จาก 5 ดาว`}>
              <span className="stars-base" aria-hidden="true">★★★★★</span>
              <span
                className="stars-on"
                aria-hidden="true"
                style={{ width: `${(dev.trust / 5) * 100}%` }}
              >
                ★★★★★
              </span>
            </span>
            <b>{dev.trust.toFixed(1)}</b>
          </div>

          {!isMine && me && (
            <RateStars username={dev.username} initial={myRating} />
          )}

          {!isMine && !me && (
            <div className="rate-stars">
              <span className="rate-label">
                <Link href={`/login?next=/u/${dev.username}`}>เข้าสู่ระบบ</Link>{" "}
                เพื่อให้ดาวโปรไฟล์นี้
              </span>
            </div>
          )}

          <div className="stats">
            <a href="#projects">
              <b>{dev.projects}</b> ผลงาน
            </a>
            <a href="#projects">
              <b>{dev.followers}</b> ผู้ติดตาม
            </a>
            <a href="#projects">
              <b>{dev.following}</b> กำลังติดตาม
            </a>
            <Link href={`/u/${dev.username}?tab=forks`}>
              <b>{dev.forks}</b> รีโปรเจค
            </Link>
          </div>

          {dev.skills.length > 0 && (
            <div className="skills">
              {dev.skills.map((s) => (
                <span key={s}>{s}</span>
              ))}
            </div>
          )}

          {dev.links.length > 0 && (
            <div className="links">
              {dev.links.map((l) => (
                <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer">
                  {l.label}
                </a>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ---------- ACTIONS ---------- */}
      <div className="prof-actions">
        {isMine ? (
          <>
            <Link className="btn primary" href="/new">
              ＋ ลงโปรเจค
            </Link>
            <Link className="btn soft" href="/settings">
              แก้ไขโปรไฟล์
            </Link>
          </>
        ) : (
          <>
            <FollowButton username={dev.username} following={following} />
            <Link className="btn soft" href={`/chat/${dev.username}`}>
              ✉ ส่งข้อความ
            </Link>
          </>
        )}
      </div>

      {/* ---------- TABS: ผลงาน / รีโปรเจค ---------- */}
      <div className="tabs profile-tabs">
        <Link
          href={`/u/${dev.username}?tab=projects`}
          className={activeTab === "projects" ? "on" : ""}
          scroll={false}
        >
          ผลงาน<span className="n">{own.length}</span>
        </Link>
        <Link
          href={`/u/${dev.username}?tab=forks`}
          className={activeTab === "forks" ? "on" : ""}
          scroll={false}
        >
          รีโปรเจค<span className="n">{forked.length}</span>
        </Link>
        <Link
          href={`/u/${dev.username}?tab=reviews`}
          className={activeTab === "reviews" ? "on" : ""}
          scroll={false}
        >
          รีวิว<span className="n">{revStats.count}</span>
        </Link>
      </div>

      {/* ---------- PROJECTS ---------- */}
      {activeTab === "projects" && (
        <section className="sec" id="projects" data-reveal>
          <div className="sec-head">
            <h2>
              <span className="idx">01</span>ผลงาน ({dev.projects})
            </h2>
            <Link className="more" href="/">
              ดูหน้าหลัก ›
            </Link>
          </div>

          {own.length === 0 ? (
            <EmptyProjects
              compact
              title="ยังไม่มีผลงาน"
              note={isMine ? "ลงโปรเจคแรกแล้วมันจะขึ้นตรงนี้" : "นักพัฒนาท่านนี้ยังไม่เคยลงผลงาน"}
              canCreate={isMine}
            />
          ) : (
            <div className="grid">
              {own.map((p) => (
                <ProjectCard key={p.slug} project={p} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ---------- FORKS (เหมือนรีโพสต์) ---------- */}
      {activeTab === "forks" && (
        <section className="sec" id="forks" data-reveal>
          <div className="sec-head">
            <h2>
              <span className="idx">02</span>รีโปรเจค ({forked.length})
            </h2>
            <span className="more">โปรเจคที่เก็บไว้บนโปรไฟล์นี้</span>
          </div>

          {forked.length === 0 ? (
            <p className="empty">
              ยังไม่มีรีโปรเจค — กดปุ่ม ⑂ รีโปรเจค ในหน้าโปรเจค แล้วมันจะมาแสดงที่นี่
            </p>
          ) : (
            <div className="grid">
              {forked.map((p) => (
                <ProjectCard key={p.slug} project={p} />
              ))}
            </div>
          )}
        </section>
      )}
      {/* ---------- REVIEWS ---------- */}
      {activeTab === "reviews" && (
        <section className="sec" id="reviews" data-reveal>
          <div className="sec-head">
            <h2>
              <span className="idx">03</span>รีวิวจากผู้ใช้ ({revStats.count})
            </h2>
            {revStats.count > 0 && <span className="more">★ {revStats.avg} เฉลี่ย</span>}
          </div>

          {!isMine && me && (
            <form className="review-form" action={saveProfileReviewAction}>
              <input type="hidden" name="username" value={dev.username} />
              <div className="review-stars">
                {[5, 4, 3, 2, 1].map((n) => (
                  <label key={n} className="review-star">
                    <input
                      type="radio"
                      name="stars"
                      value={n}
                      defaultChecked={(myReview?.stars ?? 5) === n}
                      className="sr-only"
                    />
                    <span aria-hidden="true">★</span>
                    {n}
                  </label>
                ))}
              </div>
              <textarea
                name="body"
                rows={3}
                maxLength={400}
                defaultValue={myReview?.body ?? ""}
                placeholder="เล่าประสบการณ์กับนักพัฒนาคนนี้ เช่น งานที่ได้ สื่อสารยังไง น่าเชื่อถือไหม…"
              />
              <button className="btn primary" type="submit">
                {myReview ? "แก้รีวิว" : "ส่งรีวิว"}
              </button>
            </form>
          )}

          {!me && (
            <p className="empty">
              <Link href={`/login?next=/u/${dev.username}`}>เข้าสู่ระบบ</Link> เพื่อเขียนรีวิว
            </p>
          )}

          {reviews.length === 0 ? (
            <p className="empty">ยังไม่มีรีวิว</p>
          ) : (
            <div className="review-list">
              {reviews.map((r) => (
                <article className="review" key={r.id}>
                  <div className="review-head">
                    <Avatar user={r.author} />
                    <Link href={`/u/${r.author.username}`}>{r.author.name}</Link>
                    <span className="review-stars-show" aria-label={`${r.stars} ดาว`}>
                      {"★".repeat(r.stars)}
                      {"☆".repeat(5 - r.stars)}
                    </span>
                    <span className="review-time">{timeAgo(r.createdAt)}</span>
                  </div>
                  {r.body && <p>{r.body}</p>}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
