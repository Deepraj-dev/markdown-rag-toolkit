import type { Metadata } from 'next';
import { DocsPage } from '../../components/docs-page';

export const metadata: Metadata = { title: 'Quickstart' };

export default function Quickstart() {
  return <DocsPage slug="quickstart" />;
}
