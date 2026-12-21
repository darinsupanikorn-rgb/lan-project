import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/components/Avatar";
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
import { sizedMediaUrl } from "@/lib/media";
import { getSessionUser } from "@/lib/session";
import { absoluteUrl, SITE_NAME } from "@/lib/site";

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
  const me = await getSessionUser();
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

  // ดึงเฉพาะข้อมูลของแท็บที่เปิดอยู่จริง (ไม่ต้องดึงรายการรีโปรเจคเต็มชุดทุกครั้งที่เปิดหน้าโปรไฟล์)
  const [own, forked, myRating, creditCount, posts] = await Promise.all([
    activeTab === "projects" ? listProjectsByAuthor(dev.id, me?.id ?? null) : Promise.resolve([]),
    activeTab === "forks" ? listForkedProjects(dev.id, me?.id ?? null) : Promise.resolve([]),
    activeTab === "credit" && !isMine && me ? myRatingFor(me.id, dev.id) : Promise.resolve(0),
    profilePostCount(dev.id),
    activeTab === "credit" ? listProfilePosts(dev.id) : Promise.resolve([]),
  ]);
  const ownCount = activeTab === "projects" ? own.length : dev.projects;
  const forkedCount = activeTab === "forks" ? forked.length : dev.forks;

  return (
    <main className="profile profile-clean">
      <section className={`profile-intro ${dev.coverUrl ? "has-cover" : ""}`} aria-label="ข้อมูลโปรไฟล์">
        {dev.coverUrl && (
          <div className="profile-cover-media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sizedMediaUrl(dev.coverUrl, 1280)} alt={`หน้าปกของ ${dev.name}`} decoding="async" />
            {isMine && <Link className="cover-edit" href="/settings">แก้ไขหน้าปก</Link>}
          </div>
        )}
        <div className="profile-summary">
          <div className="prof-head">
            <Avatar user={dev} className="avatar" />
            <div className="profile-identity">
              <div className="name-row">
                <h1>{dev.name}</h1>
                {dev.verified && <span className="verified" title="ยืนยันแล้ว">✓</span>}
                {isMine && (
                  <Link className="profile-settings" href="/settings" aria-label="ตั้งค่าโปรไฟล์">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <path d="m9 3-.7 2.3-2 .9L4 5.7 2.5 8.3 4 10v4l-1.5 1.7L4 18.3l2.3-.5 2 .9L9 21h6l.7-2.3 2-.9 2.3.5 1.5-2.6L20 14v-4l1.5-1.7L20 5.7l-2.3.5-2-.9L15 3Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </Link>
                )}
              </div>
              <p className="profile-handle">@{dev.username}</p>
              <div className="stats">
                <Link href={`/u/${dev.username}?tab=projects`}><b>{dev.projects}</b><span>ผลงาน</span></Link>
                <span><b>{dev.followers}</b><span>ผู้ติดตาม</span></span>
                <span><b>{dev.following}</b><span>กำลังติดตาม</span></span>
              </div>
              {dev.bio && <p className="bio">{dev.bio}</p>}
            </div>
          </div>
          <div className="prof-actions">
            {isMine ? (
              <>
                <Link className="btn soft" href="/settings">แก้ไขโปรไฟล์</Link>
                <Link className="btn soft" href="/new">ลงโปรเจค</Link>
              </>
            ) : (
              <>
                <FollowButton username={dev.username} following={following} guest={!me} />
                <Link className="btn soft" href={`/chat/${dev.username}`}>ส่งข้อความ</Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ---------- TABS: ผลงาน / รีโปรเจค ---------- */}
      <nav className="tabs profile-tabs" aria-label="ส่วนต่าง ๆ ของโปรไฟล์">
        <Link
          href={`/u/${dev.username}?tab=projects`}
          className={activeTab === "projects" ? "on" : ""}
          aria-current={activeTab === "projects" ? "page" : undefined}
          scroll={false}
        >
          <svg className="profile-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
          ผลงาน<span className="n">{ownCount}</span>
        </Link>
        <Link
          href={`/u/${dev.username}?tab=forks`}
          className={activeTab === "forks" ? "on" : ""}
          aria-current={activeTab === "forks" ? "page" : undefined}
          scroll={false}
        >
          <svg className="profile-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3" /></svg>
          รีโปรเจค<span className="n">{forkedCount}</span>
        </Link>
        <Link
          href={`/u/${dev.username}?tab=credit`}
          className={activeTab === "credit" ? "on" : ""}
          aria-current={activeTab === "credit" ? "page" : undefined}
          scroll={false}
        >
          <svg className="profile-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z" /></svg>
          เครดิต<span className="n">{creditCount}</span>
        </Link>
        <Link
          href={`/u/${dev.username}?tab=about`}
          className={activeTab === "about" ? "on" : ""}
          aria-current={activeTab === "about" ? "page" : undefined}
          scroll={false}
        >
          <svg className="profile-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></svg>
          เกี่ยวกับ
        </Link>
      </nav>

      {/* ---------- PROJECTS ---------- */}
      {activeTab === "projects" && (
        <section className="sec" id="projects" data-reveal suppressHydrationWarning>


          {own.length === 0 ? (
            <EmptyProjects compact canCreate={isMine} />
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
                    <img
                      className="credit-img"
                      src={sizedMediaUrl(p.imageUrl, 960)}
                      alt="รูปในโพสต์"
                      loading="lazy"
                      decoding="async"
                    />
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
