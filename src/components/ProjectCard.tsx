import Link from "next/link";
import Avatar from "@/components/Avatar";
import CoverArt from "@/components/CoverArt";
import { formatCount } from "@/lib/format";
import { statusMeta } from "@/lib/status";
import type { ProjectView } from "@/lib/queries";

export default function ProjectCard({ project }: { project: ProjectView }) {
  const dev = project.author;
  const status = statusMeta[project.status];

  return (
    <article className="card" data-reveal>
      <Link href={`/p/${project.slug}`} aria-label={project.title}>
        <div className={`cover ${project.gradient}`}>
          <span className={`badge ${status.className}`}>{status.label}</span>
          {project.verifiedAt && <span className="verif-badge">✓ ตรวจแล้ว</span>}
          {project.coverUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img className="cover-img" src={project.coverUrl} alt={project.title} loading="lazy" />
          ) : (
            <CoverArt seed={project.slug} />
          )}
        </div>
      </Link>

      <div className="card-body">
        <span className="cat">{project.category}</span>

        <Link href={`/p/${project.slug}`}>
          <h3>{project.title}</h3>
        </Link>

        <p className="what">{project.tagline}</p>

        <div className="card-foot">
          <Link href={`/u/${dev.username}`} className="dev">
            <Avatar user={dev} />
            <span className="dev-name">{dev.name}</span>
          </Link>

          <div className="stats-mini">
            <span title={`${project.likes} ถูกใจ`}>
              <span className="heart">♥</span> {formatCount(project.likes)}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
