import { BookOpen, ListTree } from 'lucide-react';
import Link from 'next/link';
import { DocsSearch } from './docs-search';
import { docHref, docSlugs, groups, pages, type DocSlug } from '../content/docs';

const searchEntries = docSlugs.flatMap((slug) => {
  const { title, description, sections } = pages[slug];
  const href = docHref(slug);
  return [
    { href, title, description },
    ...sections.map((section) => ({ href: `${href}#${section.id}`, title, description, section: section.title })),
  ];
});

function DocsNav({ current }: { current: DocSlug }) {
  return <nav aria-label="Documentation" className="docs-nav">
    {groups.map(({ title, slugs }) => <div className="docs-nav-group" key={title}>
      <h2>{title}</h2>
      <ul>{slugs.map((slug) => <li key={slug}>
        <Link href={docHref(slug)} aria-current={slug === current ? 'page' : undefined}>{pages[slug].title}</Link>
      </li>)}</ul>
    </div>)}
  </nav>;
}

export function DocsPage({ slug }: { slug: DocSlug }) {
  const { title, description, sections } = pages[slug];
  const position = docSlugs.indexOf(slug);
  const before = docSlugs[position - 1];
  const after = docSlugs[position + 1];
  return <div className="wrap docs-layout">
    <aside className="docs-rail"><DocsNav current={slug} /></aside>
    <main id="main" className="docs-main">
      <details className="mobile-docs">
        <summary><BookOpen size={16} aria-hidden /> Documentation navigation</summary>
        <DocsNav current={slug} />
      </details>
      <div className="docs-toolbar">
        <div className="docs-location"><Link href="/docs/">Docs</Link><span aria-hidden>/</span><span>{title}</span></div>
        <DocsSearch entries={searchEntries} />
      </div>
      <h1>{title}</h1><p className="docs-description">{description}</p>
      <details className="mobile-docs mobile-sections">
        <summary><ListTree size={16} aria-hidden /> On this page</summary>
        <ul>{sections.map(({ id, title }) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}</ul>
      </details>
      {sections.map(({ id, title, body }) => <section className="docs-section" key={id} aria-labelledby={id}>
        <h2 id={id}>{title}</h2>{body}
      </section>)}
      <nav className="docs-pager" aria-label="Adjacent documentation">
        {before && <Link href={docHref(before)}><span>Previous</span>{pages[before].title}</Link>}
        {after && <Link href={docHref(after)}><span>Next</span>{pages[after].title}</Link>}
      </nav>
    </main>
    <aside className="docs-rail docs-toc"><nav aria-label="On this page">
      <h2><ListTree size={16} aria-hidden /> On this page</h2>
      <ul>{sections.map(({ id, title }) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}</ul>
    </nav></aside>
  </div>;
}
