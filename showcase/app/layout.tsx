import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './global.css';
import { SiteHeader, SiteFooter } from '../components/site-frame';

export const metadata: Metadata = {
  title: { default: 'Markdown RAG Toolkit', template: '%s · Markdown RAG Toolkit' },
  description: 'Index Markdown, search by meaning, and generate answers with citations to the original source lines.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>
    <a className="skip-link" href="#main">Skip to content</a>
    <SiteHeader />
    {children}
    <SiteFooter />
  </body></html>;
}
