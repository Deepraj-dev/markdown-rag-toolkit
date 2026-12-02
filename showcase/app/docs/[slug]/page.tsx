import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsPage } from '../../../components/docs-page';
import { docSlugs, isDocSlug, pages } from '../../../content/docs';

type RouteProps = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return docSlugs.filter((slug) => slug !== 'quickstart').map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const { slug } = await params;
  if (!isDocSlug(slug)) notFound();
  return { title: pages[slug].title, description: pages[slug].description };
}

export default async function GuideRoute({ params }: RouteProps) {
  const { slug } = await params;
  if (!isDocSlug(slug)) notFound();
  return <DocsPage slug={slug} />;
}
