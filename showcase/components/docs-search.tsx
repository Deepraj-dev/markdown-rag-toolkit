'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { FileText, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

export type DocSearchEntry = { href: string; title: string; description: string; section?: string };

export function DocsSearch({ entries }: { entries: readonly DocSearchEntry[] }) {
  const [query, setQuery] = useState('');
  const terms = query.trim().toLowerCase().match(/[\p{L}\p{N}_-]+/gu) ?? [];
  const matches = entries.flatMap((entry) => {
    if (!terms.length) return entry.section ? [] : [{ entry, score: 0 }];
    const title = (entry.section ?? entry.title).toLowerCase();
    const context = (entry.title + ' ' + entry.description).toLowerCase();
    if (!terms.every((term) => title.includes(term) || context.includes(term))) return [];
    const score = terms.reduce((sum, term) => sum + (title.includes(term) ? 2 : 1), 0);
    return [{ entry, score }];
  }).sort((a, b) => b.score - a.score).slice(0, 12);

  return <Dialog.Root onOpenChange={(open) => { if (!open) setQuery(''); }}>
    <Dialog.Trigger className="docs-search-trigger"><Search size={17} aria-hidden /> Search docs</Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="docs-search-overlay" />
      <Dialog.Content className="docs-search-dialog">
        <header><Dialog.Title>Search documentation</Dialog.Title>
          <Dialog.Close className="search-close" aria-label="Close search"><X size={20} aria-hidden /></Dialog.Close>
        </header>
        <Dialog.Description className="sr-only">Find guides and sections by keyword.</Dialog.Description>
        <label className="docs-search-field"><Search size={18} aria-hidden />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label="Search by keyword" placeholder="Try citations, API key, or React" />
        </label>
        <p className="docs-search-count" aria-live="polite">
          {terms.length ? (matches.length ? `Showing ${matches.length} results` : 'No matching guides or sections') : 'Browse guides'}
        </p>
        <ul className="docs-search-results">
          {matches.map(({ entry }) => <li key={entry.href}>
            <Dialog.Close asChild><Link href={entry.href}>
              <FileText size={16} aria-hidden />
              <span><strong>{entry.section ?? entry.title}</strong><small>{entry.section ? entry.title : entry.description}</small></span>
            </Link></Dialog.Close>
          </li>)}
        </ul>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
