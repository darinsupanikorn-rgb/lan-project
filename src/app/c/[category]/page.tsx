import { PageBanner, thaiNum } from "@/components/Brand";
import Link from "@/components/Link";
import ProjectCard from "@/components/ProjectCard";
import { CATEGORY_IMAGES } from "@/lib/categoryImages";
import { listProjectsByCategory } from "@/lib/queries";
import { getCurrentUser } from "@/lib/session";
import { absoluteUrl, SITE_NAME } from "@/lib/site";
import { localizeProjects } from "@/lib/translate";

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
  const projects = await localizeProjects(await listProjectsByCategory(name, me?.id ?? null));

  return (
    <>
      <PageBanner
        kicker={<Link href="/apps">หมวดหมู่ · ดูทุกหมวด ›</Link>}
        title={name}
        sub={`${thaiNum(projects.length, 1)} โปรเจคในหมวดนี้`}
      />
    <main className="narrow narrow-wide cat-page">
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
    </>
  );
}
