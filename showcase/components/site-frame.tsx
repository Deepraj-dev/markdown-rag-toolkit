'use client';

import { BookOpen, Code2, GitFork, LibraryBig, Package } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from './theme-toggle';

const repository = 'https://github.com/Deepraj-dev/markdown-rag-toolkit';
const npmPackage = 'https://www.npmjs.com/package/markdown-rag-toolkit';

export function SiteHeader() {
  const path = usePathname();
  return <header className="site-header"><div className="wrap header-inner">
    <Link className="brand" href="/" aria-label="Markdown RAG Toolkit home">
      <span className="brand-mark"><LibraryBig size={17} aria-hidden /></span>
      <span>Markdown<span className="brand-accent"> RAG</span></span>
    </Link>
    <nav aria-label="Main navigation">
      <Link href="/docs/" aria-current={path.startsWith('/docs') ? 'page' : undefined}><BookOpen size={15} aria-hidden /> Docs</Link>
      <a href={npmPackage}><Package size={15} aria-hidden /> npm</a>
      <a href={repository}><GitFork size={15} aria-hidden /> GitHub</a>
    </nav>
    <ThemeToggle />
  </div></header>;
}

export function SiteFooter() {
  return <footer className="site-footer"><div className="wrap footer-inner">
    <Link href="/" className="brand"><Code2 size={17} aria-hidden /> Markdown RAG Toolkit</Link>
    <span>TypeScript · Node.js 22+ · MIT</span>
  </div></footer>;
}
