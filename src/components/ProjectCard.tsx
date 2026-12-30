import Link from "@/components/Link";
import Avatar from "@/components/Avatar";
import CoverArt from "@/components/CoverArt";
import { formatCount } from "@/lib/format";
import { effectiveStatusBadge } from "@/lib/links";
import type { ProjectView } from "@/lib/queries";
import { HeartIcon } from "@/components/icons";

export default function ProjectCard({ project, preview }: { project: ProjectView; /** ตัวอย่างในฟอร์ม: ยังไม่มีหน้าจริง กดไม่ได้และไม่โหลดล่วงหน้า */ preview?: boolean }) {
  const dev = project.author;
  const badge = effectiveStatusBadge(project);

  return (
    <article className="card project-card" data-reveal suppressHydrationWarning inert={preview}>
      <Link prefetch={preview ? false : undefined} href={`/p/${project.slug}`} aria-label={project.title}>
        <div className={`cover ${project.gradient}`}>
          {project.moderationStatus === "approved" ? (
            <span className={`badge ${badge.className}`}>{badge.label}</span>
          ) : (
            <span className="badge modpending">
              {project.moderationStatus === "rejected"
                ? "ถูกปฏิเสธ"
                : project.moderationStatus === "flagged"
                  ? "รอแก้ไข"
                  : "รอตรวจสอบ"}
            </span>
          )}
          {project.verifiedAt && <span className="verif-badge">✓ ตรวจแล้ว</span>}
          {project.coverUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img className="cover-img" src={project.coverUrl} alt={project.title} loading="lazy" />
          ) : (
            <CoverArt seed={project.slug} title={project.title} />
          )}
        </div>
      </Link>

      <div className="card-body">
        <span className="cat">{project.category}</span>

        <Link prefetch={preview ? false : undefined} href={`/p/${project.slug}`}>
          <h3>{project.title}</h3>
        </Link>

        {/* มีช่องปัญหา → โชว์ "แก้ปัญหา: …" / โปรเจคเก่าที่ยังไม่ได้กรอก → โชว์คำโปรยเหมือนเดิม */}
        {project.problem?.trim() ? (
          <p className="what solves">
            <b>แก้ปัญหา:</b> {project.problem.trim()}
          </p>
        ) : (
          <p className="what">{project.tagline}</p>
        )}

        <div className="card-foot">
          <Link prefetch={preview ? false : undefined} href={`/u/${dev.username}`} className="dev">
            <Avatar user={dev} />
            <span className="dev-name">{dev.name}</span>
          </Link>

          {(project.likes > 0 || project.views > 0 || project.plays > 0) && (
            <div className="stats-mini">
              {project.likes > 0 && (
                <span title={`${project.likes} ถูกใจ`} aria-label={`${project.likes} ถูกใจ`}>
                  <span className="heart"><HeartIcon size={13} filled /></span> {formatCount(project.likes)}
                </span>
              )}
              {project.views > 0 && (
                <span title={`${project.views} เข้าชม`} aria-label={`${project.views} เข้าชม`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>{formatCount(project.views)}</span>
              )}
              {project.plays > 0 && (
                <span title={`${project.plays} เข้าใช้งาน`} aria-label={`${project.plays} เข้าใช้งาน`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m8 4 12 8-12 8Z" /></svg>{formatCount(project.plays)}</span>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
