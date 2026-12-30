import Link from "@/components/Link";
import { notFound } from "next/navigation";
import Avatar from "@/components/Avatar";
import { Motif } from "@/components/Brand";
import EmptyProjects from "@/components/EmptyProjects";
import FollowButton from "@/components/FollowButton";
import ProjectCard from "@/components/ProjectCard";
import RateStars from "@/components/RateStars";
import {
  getUserByUsername,
  isFollowing,
  listForkedProjects,
  listProfilePosts,
  listProjectsByAuthor,
  myRatingFor,
  profilePostCount,
} from "@/lib/queries";
import { createProfilePostAction, deleteProfilePostAction } from "@/app/actions";
import { timeAgo } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";
import { absoluteUrl, SITE_NAME } from "@/lib/site";
import { localizeProjects, translateFields } from "@/lib/translate";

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
  if (!dev) return { title: `ไม่พบนักพัฒนา — ${SITE_NAME}`, robots: { index: false } };

  const isPublic = dev.visibility === "public" && !dev.banned;
  const desc = isPublic
    ? dev.bio || `ดูผลงานและโปรไฟล์ของ ${dev.name} (@${dev.username}) บน ${SITE_NAME}`
    : undefined;
  const ogImage = absoluteUrl(
    isPublic ? dev.coverUrl || dev.avatarUrl || "/opengraph-image" : "/opengraph-image",
  );
  const canonicalPath = `/u/${encodeURIComponent(dev.username)}`;

  return {
    title: `${dev.name} (@${dev.username}) — ${SITE_NAME}`,
    description: desc,
    alternates: { canonical: canonicalPath },
    robots: isPublic ? undefined : { index: false, follow: false },
    openGraph: {
      title: `${dev.name} (@${dev.username})`,
      description: desc,
      url: canonicalPath,
      siteName: SITE_NAME,
      locale: "th_TH",
      type: "profile",
      images: [{ url: ogImage, alt: dev.name }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${dev.name} (@${dev.username}) — ${SITE_NAME}`,
      description: desc,
      images: [ogImage],
    },
  };
}

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string; error?: string }>;
}) {
  const { username } = await params;
  const { tab, error } = await searchParams;
  const activeTab =
    tab === "forks" ? "forks" : tab === "credit" ? "credit" : tab === "about" ? "about" : "projects";
  const me = await getCurrentUser();
  const dev = await getUserByUsername(username, me?.id);
  if (!dev) {
    notFound();
  }

  const isMine = me?.id === dev.id;
  const following = me && !isMine ? await isFollowing(me.id, dev.id) : false;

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

  // โปรไฟล์ที่ไม่ได้เปิดสาธารณะไม่ถูกส่งไปแปล
  const send = () => dev.visibility === "public";
  // ยิงทุกคิวรีของโปรไฟล์พร้อมกัน (และข้ามทั้งหมดถ้าโปรไฟล์ถูกซ่อนด้านบน)
  const [own, forked, myRating, creditCount, posts, [about]] = await Promise.all([
    listProjectsByAuthor(dev.id, me?.id ?? null).then((l) => localizeProjects(l)),
    listForkedProjects(dev.id, me?.id ?? null).then((l) => localizeProjects(l)),
    !isMine && me ? myRatingFor(me.id, dev.id) : Promise.resolve(0),
    profilePostCount(dev.id),
    activeTab === "credit" ? listProfilePosts(dev.id).then((l) => translateFields(l, ["body"], { send })) : Promise.resolve([]),
    translateFields([{ bio: dev.bio }], ["bio"], { send }),
  ]);

  return (
    <main className="profile profile-clean">
      <section className="profile-intro" aria-label="ข้อมูลโปรไฟล์">
        <div className={`profile-cover-media ${dev.coverUrl ? "" : "is-blank"}`}>
          {dev.coverUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={dev.coverUrl} alt={`หน้าปกของ ${dev.name}`} />
          ) : (
            <Motif name="prasat" />
          )}
          {isMine && (
            <Link className="cover-edit" href="/settings?s=photo" aria-label={dev.coverUrl ? "แก้ไขหน้าปก" : "เพิ่มหน้าปก"}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 8h3l1.6-2.5h6.8L17 8h3v11H4z" />
                <circle cx="12" cy="13" r="3.4" />
              </svg>
            </Link>
          )}
        </div>
        <div className="profile-summary">
          <div className="prof-top">
            <Avatar user={dev} className="avatar" />
            <div className="prof-actions">
              {isMine ? (
                <Link className="btn soft" href="/settings?s=profile">แก้ไขโปรไฟล์</Link>
              ) : (
                <>
                  <Link className="btn soft" href={`/chat/${dev.username}`}>ส่งข้อความ</Link>
                  <FollowButton username={dev.username} following={following} guest={!me} />
                </>
              )}
            </div>
          </div>
          <div className="name-row">
            <h1>{dev.name}</h1>
            {dev.verified && <span className="verified" title="ยืนยันแล้ว">✓</span>}
          </div>
          <p className="profile-handle">@{dev.username}</p>
          {about.bio && <p className="bio">{about.bio}</p>}
          <div className="stats">
            <span><b>{dev.followers.toLocaleString("th-TH")}</b> ผู้ติดตาม</span>
            <span><b>{dev.following.toLocaleString("th-TH")}</b> กำลังติดตาม</span>
          </div>
        </div>
      </section>

      {/* ---------- TABS ---------- */}
      <nav className="tabs profile-tabs" aria-label="ส่วนต่าง ๆ ของโปรไฟล์">
        {(
          [
            ["projects", "ผลงาน", own.length],
            ["forks", "รีโปรเจค", forked.length],
            ["credit", "เครดิต", creditCount],
            ["about", "เกี่ยวกับ", 0],
          ] as const
        ).map(([key, label, n]) => (
          <Link
            key={key}
            href={`/u/${dev.username}?tab=${key}`}
            className={activeTab === key ? "on" : ""}
            aria-current={activeTab === key ? "page" : undefined}
            scroll={false}
          >
            {label}
            {n > 0 && <span className="n">{n}</span>}
          </Link>
        ))}
      </nav>

      {/* ---------- PROJECTS ---------- */}
      {activeTab === "projects" && (
        <section className="sec" id="projects" data-reveal suppressHydrationWarning>
          {own.length === 0 ? (
            isMine ? (
              <div className="prof-empty">
                <b>ลงผลงานชิ้นแรกของคุณ</b>
                <p>เคยทำอะไรไว้แก้ปัญหาตัวเองไหม ลงได้เลย แม้ยังเป็นแค่ไอเดีย</p>
                <Link className="btn primary" href="/new">ลงโปรเจค</Link>
              </div>
            ) : (
              <EmptyProjects compact />
            )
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
        <section className="sec" id="forks" data-reveal suppressHydrationWarning>
          <div className="sec-head">
            <h2>
              รีโปรเจค ({forked.length})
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
      {/* ---------- ABOUT ---------- */}
      {activeTab === "about" && (
        <section className="sec" id="about" data-reveal suppressHydrationWarning>
          <div className="sec-head">
            <h2>
              เกี่ยวกับ
            </h2>
          </div>

          <div className="about-grid">
            <div className="about-row">
              <span>บทบาท</span>
              <b>{ROLE_LABEL[dev.role]}</b>
            </div>
            <div className="about-row">
              <span>สมาชิก</span>
              <b>#{dev.memberNo}</b>
            </div>
            <div className="about-row">
              <span>อันดับนักพัฒนา</span>
              <b>{dev.devRank > 0 ? `#${dev.devRank}` : "ยังไม่จัดอันดับ"}</b>
            </div>
            <div className="about-row">
              <span>สายงาน</span>
              <b>{dev.track || "ไม่ระบุ"}</b>
            </div>
            <div className="about-row">
              <span>อายุ</span>
              <b>{dev.age > 0 ? `${dev.age} ปี` : "ไม่ระบุ"}</b>
            </div>
            <div className="about-row">
              <span>เข้าชม / เข้าเล่น</span>
              <b>
                {dev.viewsTotal.toLocaleString("th-TH")} / {dev.playsTotal.toLocaleString("th-TH")}
              </b>
            </div>
            <div className="about-row">
              <span>รีโปรเจค</span>
              <b>{dev.forks}</b>
            </div>
          </div>

          {dev.skills.length > 0 && (
            <div className="skills">
              {dev.skills.map((sk) => (
                <span key={sk}>{sk}</span>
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
        </section>
      )}

      {/* ---------- CREDIT POSTS ---------- */}
      {activeTab === "credit" && (
        <section className="sec" id="credit" data-reveal suppressHydrationWarning>
          <div className="sec-head">
            <h2>
              เครดิตโปรไฟล์ ({creditCount})
            </h2>
          </div>

          <div className="trust-row">
            <div className="trust" title={dev.ratingCount ? `ความน่าเชื่อถือ ${dev.trust} จาก 5` : "ยังไม่มีใครให้คะแนน"}>
              <span className="trust-label">ความน่าเชื่อถือ</span>
              {dev.ratingCount ? (
                <>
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
                </>
              ) : (
                <span style={{ fontSize: 13, color: "var(--ink-3)" }}>ยังไม่มีคะแนน</span>
              )}
            </div>

            {!isMine && me && <RateStars username={dev.username} initial={myRating} />}
            {!isMine && !me && (
              <Link className="trust-login" href={`/login?next=/u/${dev.username}`}>
                เข้าสู่ระบบเพื่อให้ดาว
              </Link>
            )}
          </div>

          {error === "image" && (
            <div className="alert bad">รูปไม่ผ่าน — ต้องเป็น PNG/JPG/WebP/GIF และไม่เกิน 4 MB</div>
          )}
          {error === "slow" && (
            <div className="alert bad">อัปโหลดรูปถี่เกินไป — กรุณารอสักครู่แล้วลองใหม่</div>
          )}
          {error === "blocked" && (
            <div className="alert bad">เขียนถึงผู้ใช้นี้ไม่ได้ เพราะมีการบล็อกกันอยู่</div>
          )}
          {error === "empty" && (
            <div className="alert bad">เขียนข้อความหรือแนบรูปอย่างน้อยหนึ่งอย่าง</div>
          )}

          {!isMine && me && (
            <form className="credit-form" action={createProfilePostAction}>
              <input type="hidden" name="username" value={dev.username} />
              <textarea
                name="body"
                aria-label="ข้อความเครดิตโปรไฟล์"
                rows={3}
                maxLength={600}
                placeholder="เขียนถึงนักพัฒนาคนนี้ เช่น ทำงานดี สื่อสารไว น่าเชื่อถือ…"
              />
              <div className="credit-form-row">
                <input
                  type="file"
                  name="image"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  aria-label="แนบรูป"
                />
                <button className="btn primary" type="submit">
                  โพสต์
                </button>
              </div>
            </form>
          )}

          {!me && (
            <p className="empty">
              <Link href={`/login?next=/u/${dev.username}`}>เข้าสู่ระบบ</Link> เพื่อเขียนโพสต์
            </p>
          )}

          {posts.length === 0 ? (
            <p className="empty">ยังไม่มีเครดิตโปรไฟล์</p>
          ) : (
            <div className="credit-list">
              {posts.map((p) => (
                <article className="credit-post" key={p.id}>
                  <div className="credit-head">
                    <Avatar user={p.author} />
                    <Link href={`/u/${p.author.username}`}>{p.author.name}</Link>
                    <span className="credit-time">{timeAgo(p.createdAt)}</span>
                    {p.author.id === me?.id && (
                      <form action={deleteProfilePostAction} className="credit-del">
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="username" value={dev.username} />
                        <button type="submit">ลบ</button>
                      </form>
                    )}
                  </div>
                  {p.body && <p>{p.body}</p>}
                  {p.imageUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img className="credit-img" src={p.imageUrl} alt="รูปในโพสต์" />
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

    </main>
  );
}
