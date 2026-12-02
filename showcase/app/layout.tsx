import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './global.css';
import { CursorTrail } from '../components/cursor-trail';
import { SiteHeader, SiteFooter } from '../components/site-frame';
import { themeInitScript } from '../components/theme';

export const metadata: Metadata = {
  title: { default: 'Markdown RAG Toolkit', template: '%s · Markdown RAG Toolkit' },
  description: 'Index Markdown, search by meaning, and generate answers with citations to the original source lines.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning><head>
    <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
  </head><body>
    <a className="skip-link" href="#main">Skip to content</a>
    <SiteHeader />
    {children}
    <SiteFooter />
    <CursorTrail />
  </body></html>;
}
