import Link from "next/link";
import ProjectCard from "@/components/ProjectCard";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";
import { listProjectsByCategory } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { absoluteUrl, SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const name = decodeURIComponent(category);
  const canonicalPath = `/c/${encodeURIComponent(name)}`;
  const ogImage = absoluteUrl(CATEGORY_IMAGES[name] || "/opengraph-image");
  const description = `รวมโปรเจคและแอปหมวด ${name} ที่นักพัฒนาไทยสร้างขึ้นบน ${SITE_NAME}`;

  return {
    title: `หมวด ${name} — ${SITE_NAME}`,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title: `หมวด ${name} — ${SITE_NAME}`,
      description,
      url: canonicalPath,
      siteName: SITE_NAME,
      locale: "th_TH",
      images: [{ url: ogImage, alt: name }],
    },
    twitter: {
      card: "summary_large_image",
      title: `หมวด ${name} — ${SITE_NAME}`,
      description,
      images: [ogImage],
    },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const name = decodeURIComponent(category);
  const me = await getCurrentUser();
  const projects = await listProjectsByCategory(name, me?.id ?? null);

  return (
    <main className="narrow narrow-wide">
      <nav className="crumbs">
        <Link href="/">หน้าแรก</Link>
        <span className="sep">›</span>
        <span className="cur">{name}</span>
      </nav>

      <h1 className="page-title">{name}</h1>
      <p className="page-sub">{projects.length} โปรเจคในหมวดนี้</p>

      {projects.length === 0 ? (
        <p className="empty">ยังไม่มีโปรเจคในหมวดนี้</p>
      ) : (
        <div className="grid">
          {projects.map((p) => (
            <ProjectCard key={p.slug} project={p} />
          ))}
        </div>
      )}
    </main>
  );
}
