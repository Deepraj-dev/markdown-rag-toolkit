import Link from 'next/link';
import { CodeBlock } from '../components/code-block';

const exampleSource = 'https://github.com/Deepraj-dev/markdown-rag-toolkit/tree/main/examples/nextjs';

export const nextjsGuide = {
  title: 'Build a Next.js docs search app',
  description: 'Index two Markdown runbooks, add a query endpoint, and build a page that shows answers, citations, and ranked passages.',
  sections: [
    { id: 'run-example', title: 'Run the complete example', body: <>
      <p>Atlas Docs Search is a runnable Next.js App Router app with a sample corpus, an index command, and a page with both question and search modes. It requires Node.js 22+ and model credentials. <a href={exampleSource}>View the example source</a>.</p>
      <p>From a project with <code>markdown-rag-toolkit</code> installed, copy the bundled example into a fresh directory. The app installs its own dependencies from npm.</p>
      <CodeBlock language="Shell" code={`cp -R ./node_modules/markdown-rag-toolkit/examples/nextjs ./atlas-docs-search
cd atlas-docs-search
npm install
printf '%s\\n' node_modules/ .next/ .mdrag/ .env.local >> .gitignore
cp .env.example .env.local
# Set OPENAI_API_KEY in .env.local before running the next command.
npm run index:docs
npm run dev`} />
      <p>Open <a href="http://localhost:3000">localhost:3000</a> and ask how many times Atlas retries. The answer should cite <code>runner.md</code>. Try the same question with Search passages to see the ranked excerpt and its score.</p>
    </> },
    { id: 'create-app', title: 'Create your own app and index', body: <>
      <p>For a fresh app, use the App Router and TypeScript and install the toolkit from npm.</p>
      <CodeBlock language="Shell" code={`npx create-next-app@latest docs-search --ts --app --no-src-dir --use-npm --yes
cd docs-search
npm install markdown-rag-toolkit
mkdir -p docs`} />
      <p>Add a Markdown file with a heading so you can confirm which source section retrieval uses.</p>
      <CodeBlock language="Markdown" filename="docs/runner.md" code={`# Atlas runner

## Retries

Atlas retries twice. It waits 30 seconds before the first retry and 60 seconds before the second.`} />
      <p>Set <code>OPENAI_API_KEY</code> in <code>.env.local</code> for the default models, then run the CLI from the project root.</p>
      <CodeBlock language="Shell" code="node --env-file=.env.local node_modules/markdown-rag-toolkit/dist/cli.js index ./docs" />
    </> },
    { id: 'route', title: 'Serve the index through an API route', body: <>
      <p>The route reads the index and model configuration on the Node.js server. Both question and search requests use this endpoint.</p>
      <CodeBlock filename="app/api/rag/route.ts" code={`import { createRagRoute } from 'markdown-rag-toolkit/next';

export const runtime = 'nodejs';
export const POST = createRagRoute({ indexPath: '.mdrag/index.json', topK: 3 });`} />
      <p>For deployment, run the app on a Next.js server with provider credentials and make the index available at the configured path. Rebuild the index whenever the Markdown or embedding configuration changes.</p>
    </> },
    { id: 'ui', title: 'Build the question form and search results', body: <>
      <p>The client hooks use <code>/api/rag</code> by default. The form submits a cited question. The second button runs search independently and displays the scores.</p>
      <CodeBlock filename="app/page.tsx" code={`'use client';

import { useState } from 'react';
import { resolveCitations } from 'markdown-rag-toolkit/client';
import { useRagAsk, useRagSearch } from 'markdown-rag-toolkit/react';

export default function DocsPage() {
  const [query, setQuery] = useState('');
  const answer = useRagAsk();
  const hits = useRagSearch();
  const pending = answer.status === 'pending' || hits.status === 'pending';
  const error = answer.error ?? hits.error;

  return <main>
    <h1>Atlas Docs Search</h1>
    <form onSubmit={(event) => {
      event.preventDefault();
      if (!query.trim()) return;
      hits.reset();
      void answer.ask(query);
    }}>
      <label htmlFor="query">Question or keywords</label>
      <input id="query" value={query} maxLength={2000}
        onChange={(event) => setQuery(event.target.value)} required />
      <button type="submit">Ask</button>
      <button type="button" disabled={!query.trim()} onClick={() => {
        answer.reset();
        void hits.search(query);
      }}>Search passages</button>
    </form>
    {pending && <p role="status">Querying the docs…</p>}
    {error && <p role="alert">{error.message}</p>}
    {answer.result?.status === 'error' && <p role="alert">{answer.result.message}</p>}
    {answer.result && answer.result.status !== 'error' && <section aria-label="Answer">
      <p>{answer.result.answer}</p>
      <ol>{resolveCitations(answer.result).map(({ citation, passage }) => <li key={citation.number}>
        <strong>{citation.path}, lines {citation.startLine}–{citation.endLine}</strong>
        <blockquote>{citation.quote}</blockquote>
        <details><summary>Retrieved passage</summary><pre>{passage.text}</pre></details>
      </li>)}</ol>
    </section>}
    {hits.result && (Array.isArray(hits.result)
      ? <ul>{hits.result.map((hit) => <li key={hit.id}>{hit.path} · {hit.score.toFixed(2)}</li>)}</ul>
      : <p role="alert">{hits.result.message}</p>)}
  </main>;
}`} />
    </> },
    { id: 'verify', title: 'Test both operations', body: <>
      <p>Run <code>npm run dev</code>, then send requests directly to the route. This helps isolate an indexing or model issue from a rendering issue.</p>
      <CodeBlock language="Shell" code={`curl -sS http://localhost:3000/api/rag \\
  -H 'Content-Type: application/json' \\
  -d '{"operation":"search","query":"runner retry","topK":2}'

curl -sS http://localhost:3000/api/rag \\
  -H 'Content-Type: application/json' \\
  -d '{"operation":"ask","query":"How many times does Atlas retry?"}'`} />
      <p>Search returns a list of scored passages. Ask returns an answer with citations or an <code>insufficient_evidence</code> result. Ask where backup data is hosted to try an unsupported question about the sample corpus.</p>
      <p>For custom endpoints, cancellation, and handling provider errors, see the <Link href="/docs/react/">React integration reference</Link> and <Link href="/docs/recipes/">practical recipes</Link>.</p>
    </> },
  ],
};
