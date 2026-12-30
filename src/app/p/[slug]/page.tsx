import Link from "@/components/Link";
import { notFound } from "next/navigation";
import BackButton from "@/components/BackButton";
import Avatar from "@/components/Avatar";
import DeleteProjectButton from "@/components/DeleteProjectButton";
import ShareButton from "@/components/ShareButton";
import AutoText from "@/components/AutoText";
import ViewPing from "@/components/ViewPing";
import CommentForm from "@/components/CommentForm";
import CommentActions from "@/components/CommentActions";
import CommentLikeButton from "@/components/CommentLikeButton";
import ReplyButton from "@/components/ReplyButton";
import FollowButton from "@/components/FollowButton";
import ForkButton from "@/components/ForkButton";
import LikeButton from "@/components/LikeButton";
import { timeAgo } from "@/lib/format";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";
import { effectiveStatusBadge } from "@/lib/links";
import { parseVideo } from "@/lib/media";
import { getProject, isFollowing, listComments } from "@/lib/queries";
import { isPlayable } from "@/lib/playables";
import { getCurrentUser } from "@/lib/session";
import { absoluteUrl, SITE_NAME } from "@/lib/site";
import { statusMeta } from "@/lib/status";
import { currentLang, localizeProjects, translateTexts } from "@/lib/translate";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const found = await getProject(slug, (await getCurrentUser())?.id);
  if (!found) return { title: `ไม่พบโปรเจค — ${SITE_NAME}`, robots: { index: false } };
  const [project] = await localizeProjects([found]);

  const isPublicIndexable =
    project.moderationStatus === "approved" &&
    project.author.visibility === "public" &&
    !project.author.banned;

  const ogImage = absoluteUrl(
    project.coverUrl || CATEGORY_IMAGES[project.category] || "/opengraph-image",
  );
  const canonicalPath = `/p/${encodeURIComponent(project.slug)}`;

  return {
    title: `${project.title} — ${SITE_NAME}`,
    description: project.tagline,
    alternates: { canonical: canonicalPath },
    robots: isPublicIndexable ? undefined : { index: false, follow: false },
    openGraph: {
      title: project.title,
      description: project.tagline,
      url: canonicalPath,
      siteName: SITE_NAME,
      locale: "th_TH",
      type: "article",
      images: [{ url: ogImage, alt: project.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${project.title} — ${SITE_NAME}`,
      description: project.tagline,
      images: [ogImage],
    },
  };
}

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string; tab?: string; original?: string }>;
}) {
  const { slug } = await params;
  const { error, tab: tabParam, original } = await searchParams;
  // แท็บแยกหน้ากันจริง (?tab=comments / ?tab=tech) — ค่าอื่นหรือไม่ใส่ = ภาพรวม
  const tab: "overview" | "comments" | "tech" =
    tabParam === "comments" || tabParam === "tech" ? tabParam : "overview";
  const user = await getCurrentUser();
  const source = await getProject(slug, user?.id);
  if (!source) {
    notFound();
  }
  const [localized] = await localizeProjects([source], true);
  const project = original ? source : localized;
  const translated = (["title", "tagline", "problem", "description"] as const).some((k) => localized[k] !== source[k]);

  const dev = project.author;
  const status = statusMeta[project.status];
  // ป้ายสถานะตามลิงก์จริง/cron link_status (เดโมในเว็บ, ลิงก์ใช้ได้, เปิดไม่ได้, ยังไม่มีลิงก์)
  const badge = effectiveStatusBadge(project);
  const disclaimerKind = /สุขภาพ/.test(project.category)
    ? "health"
    : /การเงิน/.test(project.category)
      ? "finance"
      : null;
  const lang = await currentLang();
  const [comments, following] = await Promise.all([
    listComments(project.id, user?.id ?? null),
    user ? isFollowing(user.id, dev.id) : Promise.resolve(false),
  ]);
  const t = await translateTexts(
    tab === "comments"
      ? comments.flatMap((c) => [c, ...c.replies]).map((c) => ({ text: c.body, send: source.moderationStatus === "approved" && dev.visibility === "public" }))
      : [],
    lang,
  );
  const video = parseVideo(project.videoUrl);
  const isMine = user?.id === dev.id;
  // ยังไม่มีรูปปก → ใช้ประโยคที่เจ้าของเขียนเป็นปกแทน (ยาวเกินไปใช้คำโปรย แล้วคงหัวข้อ "แก้ปัญหาอะไร" ไว้ข้างล่าง)
  const problem = project.problem?.trim() ?? "";
  const problemOnCover = !project.coverUrl && problem.length > 0 && problem.length <= 160;
  const say = project.coverUrl ? "" : (problemOnCover ? problem : project.tagline || project.title).replace(/[\s.]+$/, "");

  return (
    <main className="page pj">
      <BackButton />

      <nav className="crumbs">
        <Link href="/">หน้าแรก</Link>
        <span className="sep">›</span>
        <Link href={`/c/${encodeURIComponent(project.category)}`}>{project.category}</Link>
        <span className="sep">›</span>
        <span className="cur">{project.title}</span>
      </nav>

      <ViewPing slug={project.slug} />

      <div className={`pj-cover ${project.coverUrl ? "" : "pj-say"}`}>
        {project.coverUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={project.coverUrl} alt={project.title} />
        ) : (
          <p className={say.length > 70 ? "long" : undefined}>
            {problemOnCover && <span className="sr-only">แก้ปัญหาอะไร</span>}
            {say}
            <span className="dot" aria-hidden="true" />
          </p>
        )}
      </div>

      <div className="pj-grid">
        <header className="pj-head">
          <h1>{project.title}</h1>
          {(!project.coverUrl && !problemOnCover) || <p className="pj-tagline">{project.tagline}</p>}
          {translated && (
            <Link className="tr-note" href={original ? `/p/${project.slug}` : `/p/${project.slug}?original=1`} scroll={false} replace>
              {original ? "ดูคำแปล" : "แปลอัตโนมัติ · ดูต้นฉบับ"}
            </Link>
          )}

          <div className="pj-by">
            <Link className="pj-who" href={`/u/${dev.username}`}>
              <Avatar user={dev} />
              <span>
                <b>{dev.name}</b>
                <span className="pj-count">{`${dev.projects} ผลงาน · ${dev.followers} ผู้ติดตาม`}</span>
              </span>
            </Link>
            {!isMine && <FollowButton username={dev.username} following={following} guest={!user} />}
          </div>

          {project.moderationStatus !== "approved" && (
            <p className={`alert ${project.moderationStatus === "pending" ? "" : "bad"}`} role="note">
              {project.moderationStatus === "pending" &&
                "รอตรวจสอบ — โปรเจคนี้ยังไม่แสดงต่อสาธารณะจนกว่าจะผ่านการตรวจสอบ"}
              {project.moderationStatus === "rejected" &&
                "ถูกปฏิเสธ/รอแก้ไข — โปรเจคนี้ถูกซ่อนจากสาธารณะ กรุณาแก้ไขเนื้อหาแล้วรอตรวจสอบอีกครั้ง"}
              {project.moderationStatus === "flagged" &&
                "ถูกส่งกลับให้แก้ไข — โปรเจคนี้ถูกซ่อนจากสาธารณะ กรุณาแก้ไขเนื้อหาแล้วบันทึกใหม่เพื่อรอตรวจสอบ"}
            </p>
          )}

          {disclaimerKind && (
            <p className="alert disclaimer" role="note">
              ข้อสงวนสิทธิ์: โปรเจคนี้เป็นเพียงตัวอย่างเพื่อการศึกษาและการสาธิตเท่านั้น
              {disclaimerKind === "health"
                ? " ไม่ใช่คำแนะนำทางการแพทย์ การวินิจฉัย หรือการรักษา — โปรดปรึกษาผู้เชี่ยวชาญด้านสุขภาพสำหรับการตัดสินใจเรื่องสุขภาพของคุณ"
                : " ไม่ใช่คำแนะนำทางการเงินหรือการลงทุน และไม่ใช่ข้อเสนอให้ใช้บริการทางการเงินใด ๆ — โปรดปรึกษาผู้เชี่ยวชาญด้านการเงินสำหรับการตัดสินใจของคุณ"}
            </p>
          )}

          {isMine && error === "wrongpass" && (
            <p className="alert bad" role="alert">
              รหัสผ่านไม่ถูกต้อง — โปรเจคยังอยู่ครบ กรุณาลองอีกครั้ง
            </p>
          )}

          {isMine && error === "slowpass" && (
            <p className="alert bad" role="alert">
              ลองรหัสผ่านหลายครั้งเกินไป — รอ 15 นาทีแล้วลองใหม่
            </p>
          )}
        </header>

          <div className="pj-cta">
            {isPlayable(project.slug) ? (
              <Link className="btn green" href={`/play/${project.slug}`}>
                เล่นเลย ↗
              </Link>
            ) : (
              (() => {
                const live = project.links.find(
                  (l) => l.kind === "live" && l.href && l.href !== "#",
                );
                return live ? (
                  <a className="btn green" href={live.href} target="_blank" rel="noopener noreferrer">
                    ลองใช้เลย ↗
                  </a>
                ) : (
                  <button className="btn green" disabled>
                    ยังไม่เปิดให้ใช้
                  </button>
                );
              })()
            )}

            <LikeButton
              projectId={project.id}
              slug={project.slug}
              liked={project.liked}
              count={project.likes}
              guest={!user}
            />

            <ForkButton
              projectId={project.id}
              slug={project.slug}
              forked={project.forked}
              count={project.forks}
              guest={!user}
            />

            {!isMine && (
              <Link className="btn" href={`/chat/${dev.username}`}>
                ✉ ส่งข้อความ
              </Link>
            )}

            <ShareButton title={project.title} />

            {(() => {
              const repo = project.links.find((l) => l.kind === "repo" && l.href && l.href !== "#");
              return repo ? (
                <a className="btn" href={repo.href} target="_blank" rel="noopener noreferrer">
                  ดูโค้ด
                </a>
              ) : null;
            })()}

            {isMine && (
              <>
                <Link className="btn soft" href={`/p/${project.slug}/edit`}>
                  แก้ไขโปรเจค
                </Link>
                <DeleteProjectButton slug={project.slug} />
              </>
            )}
          </div>

          <div className="pj-body">
          <nav className="tabs" aria-label="ส่วนของหน้าโปรเจค">
            <Link href={`/p/${project.slug}`} scroll={false} className={tab === "overview" ? "on" : undefined} aria-current={tab === "overview" ? "page" : undefined}>
              ภาพรวม
            </Link>
            <Link href={`/p/${project.slug}?tab=comments`} scroll={false} className={tab === "comments" ? "on" : undefined} aria-current={tab === "comments" ? "page" : undefined}>
              คอมเมนต์<span className="n">{project.comments}</span>
            </Link>
            <Link href={`/p/${project.slug}?tab=tech`} scroll={false} className={tab === "tech" ? "on" : undefined} aria-current={tab === "tech" ? "page" : undefined}>
              รายละเอียดเทคนิค
            </Link>
          </nav>

          {tab === "overview" && (
          <>
          {video && (
            <div className="block video-block">
              <h2>{video.kind === "link" ? "วิดีโอตัวอย่าง" : "วิดีโอแนะนำโปรเจค"}</h2>
              {video.kind === "youtube" && (
                <div className="video-frame">
                  <iframe
                    src={video.src}
                    title={project.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              )}
              {video.kind === "file" && (
                <video className="video-frame" src={video.src} controls preload="metadata" />
              )}
              {video.kind === "link" && (
                <a className="btn" href={video.src} target="_blank" rel="noopener noreferrer">
                  เปิดวิดีโอ ↗
                </a>
              )}
            </div>
          )}

          {problem && !problemOnCover && (
            <div className="block pj-problem" data-reveal suppressHydrationWarning>
              <h2>แก้ปัญหาอะไร</h2>
              <p>{problem}</p>
            </div>
          )}

          <div className="block about" data-reveal suppressHydrationWarning>
            <h2>เกี่ยวกับโปรเจค</h2>
            <p>{project.description || "ยังไม่มีคำอธิบาย"}</p>
            {project.features.length > 0 && (
              <ul>
                {project.features.map((f) => {
                  const [head, ...rest] = f.split(" — ");
                  return (
                    <li key={f}>
                      <strong>{head}</strong>
                      {rest.length ? ` — ${rest.join(" — ")}` : ""}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          </>
          )}

          {tab === "tech" && (
            <div className="block" id="tech">
              <h2>เทคโนโลยีที่ใช้</h2>
              {project.tech.length > 0 ? (
                <div className="tech">
                  {project.tech.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              ) : (
                <p className="cmt-login">เจ้าของโปรเจคยังไม่ได้ระบุเทคโนโลยีที่ใช้</p>
              )}
            </div>
          )}

          {/* ---------------- COMMENTS (แสดงเฉพาะแท็บคอมเมนต์) ---------------- */}
          {tab === "comments" && (
          <div className="block" id="comments">
            <div className="cmt-head">
              <h2>ความคิดเห็น</h2>
              <span className="cnt">{project.comments} ความคิดเห็น</span>
            </div>

            <CommentForm
              slug={project.slug}
              projectId={project.id}
              userName={user?.name}
              userInitial={user?.initial}
              avatar={user?.avatar}
            />

            {comments.length === 0 && (
              <p className="cmt-login">ยังไม่มีความคิดเห็น — เป็นคนแรกที่แสดงความคิดเห็น</p>
            )}

            {comments.map((c) => (
              <div className="cmt" key={c.id}>
                <Avatar user={c.author} />
                <div className="cmt-main">
                  <div className="cmt-top">
                    <Link className="cmt-name" href={`/u/${c.author.username}`}>
                      {c.author.name}
                    </Link>
                    <span className="cmt-time">{timeAgo(c.createdAt)}</span>
                    {c.author.id === dev.id && (
                      <span className="tag" style={{ fontSize: 9, padding: "2px 7px" }}>
                        ผู้สร้าง
                      </span>
                    )}
                  </div>
                  <AutoText className="cmt-body" text={c.body} translated={t(c.body)} />
                  <div className="cmt-acts">
                    <CommentLikeButton
                      commentId={c.id}
                      slug={project.slug}
                      likes={c.likes}
                      liked={c.likedByMe}
                      guest={!user}
                    />
                    {user && c.author.id === user.id ? (
                      <CommentActions id={c.id} slug={project.slug} body={c.body} />
                    ) : (
                      <ReplyButton id={c.id} name={c.author.name} />
                    )}
                  </div>

                  {c.replies.map((r) => (
                    <div className="reply" key={r.id}>
                      <div className="cmt">
                        <Avatar user={r.author} />
                        <div className="cmt-main">
                          <div className="cmt-top">
                            <Link className="cmt-name" href={`/u/${r.author.username}`}>
                              {r.author.name}
                            </Link>
                            <span className="cmt-time">{timeAgo(r.createdAt)}</span>
                          </div>
                          <AutoText className="cmt-body" text={r.body} translated={t(r.body)} />
                          <div className="cmt-acts">
                            <CommentLikeButton
                              commentId={r.id}
                              slug={project.slug}
                              likes={r.likes}
                              liked={r.likedByMe}
                              guest={!user}
                            />
                            {user && r.author.id === user.id ? (
                              <CommentActions id={r.id} slug={project.slug} body={r.body} />
                            ) : (
                              <ReplyButton id={r.id} name={r.author.name} />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          )}
        </div>

        {/* ---------------- รายละเอียด ---------------- */}
        <aside className="pj-facts">
            <h2>รายละเอียด</h2>
            <div className="meta-row">
              <span className="k">สถานะ</span>
              <span
                className="v"
                style={{
                  color:
                    project.status === "live"
                      ? "var(--green)"
                      : project.status === "building"
                        ? "var(--amber)"
                        : "var(--ink-3)",
                }}
              >
                {status.th}
              </span>
            </div>
            {badge.className === "dead" && (
              <div className="meta-row">
                <span className="k">ลิงก์ใช้งาน</span>
                <span className="v bad">{badge.label}</span>
              </div>
            )}
            <div className="meta-row">
              <span className="k">หมวดหมู่</span>
              <span className="v link">
                <Link href={`/c/${encodeURIComponent(project.category)}`}>{project.category}</Link>
              </span>
            </div>
            <div className="meta-row">
              <span className="k">ราคา</span>
              <span className={project.free ? "v free" : "v"}>
                {project.free ? "ฟรี" : "มีค่าใช้จ่าย"}
              </span>
            </div>
            {project.verifiedAt && (
              <div className="meta-row">
                <span className="k">ตรวจล่าสุด</span>
                <span className="v" style={{ color: "var(--green)" }}>
                  ✓ {new Date(project.verifiedAt).toLocaleDateString("th-TH", {
                    day: "numeric",
                    month: "short",
                    year: "2-digit",
                  })}
                </span>
              </div>
            )}
            <div className="meta-row">
              <span className="k">ผู้เข้าชม</span>
              <span className="v">{project.views.toLocaleString("th-TH")}</span>
            </div>
            <div className="meta-row">
              <span className="k">เข้าเล่น</span>
              <span className="v">{project.plays.toLocaleString("th-TH")}</span>
            </div>
            <div className="meta-row">
              <span className="k">รีโปรเจค</span>
              <span className="v">{project.forks.toLocaleString("th-TH")} ครั้ง</span>
            </div>
            <div className="meta-row">
              <span className="k">เผยแพร่</span>
              <span className="v">{timeAgo(project.published)}</span>
            </div>
            {project.links
              .filter((l) => l.href && l.href !== "#")
              .map((l) => (
                <div className="meta-row" key={l.label}>
                  <span className="k">ลิงก์</span>
                  <span className="v link">
                    <a href={l.href} target="_blank" rel="noopener noreferrer">
                      {l.label}
                    </a>
                  </span>
                </div>
              ))}
            <Link className="report" href={`/report/${project.slug}`}>
              ⚑ รายงานโปรเจคนี้
            </Link>
        </aside>
      </div>
    </main>
  );
}
