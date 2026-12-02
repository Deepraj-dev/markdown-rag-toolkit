import type { ReactNode } from 'react';
import Link from 'next/link';
import { CodeBlock } from '../components/code-block';
import { ProviderExamples } from '../components/provider-examples';
import { nextjsGuide } from './nextjs-guide';
import { recipes, troubleshooting } from './recipes';

type DocPage = { title: string; description: string; sections: { id: string; title: string; body: ReactNode }[] };

export const pages = {
  quickstart: {
    title: 'Quickstart',
    description: 'Build an index from the sample Markdown and ask a question with citations.',
    sections: [
      { id: 'setup', title: 'Install from npm', body: <>
        <p>Use Node.js 22 or later. Install <a href="https://www.npmjs.com/package/markdown-rag-toolkit">markdown-rag-toolkit</a> in your project. For a fresh directory, initialize it with <code>npm init -y</code> first.</p>
        <CodeBlock language="Shell" code={`npm install markdown-rag-toolkit
npx mdrag --help`} />
        <p>Set <code>OPENAI_API_KEY</code> in your shell for the default models. See <Link href="/docs/providers/">model providers</Link> for Claude, Gemini, and compatible endpoints, or <Link href="/docs/cli/#env-file">load credentials from an environment file</Link>.</p>
      </> },
      { id: 'first-question', title: 'Index, search, and ask', body: <>
        <p>The package includes sample Markdown. Replace the sample directory with <code>./docs</code> when you want to index your own files.</p>
        <CodeBlock language="Shell" code={`npx mdrag index ./node_modules/markdown-rag-toolkit/examples/docs
npx mdrag search 'How many times are transient jobs retried?'
npx mdrag ask 'How many times are transient jobs retried?'`} />
        <p>Search returns ranked passages. Ask adds a generated answer and numbered citations with the file, heading, exact quote, and line range.</p>
      </> },
      { id: 'where-next', title: 'Continue with your workflow', body: <ul>
        <li><Link href="/docs/conversion/">Convert PDF, Word, HTML, and other files to Markdown</Link></li>
        <li><Link href="/docs/cli/">Explore command options and evaluations</Link></li>
        <li><Link href="/docs/nextjs/">Build a Next.js docs search app</Link></li>
        <li><Link href="/docs/recipes/">Inspect passage rankings and compare two chunk sizes</Link></li>
      </ul> },
    ],
  },
  conversion: {
    title: 'Convert documents',
    description: 'Prepare PDFs, Word documents, HTML, CSV, and text files for a Markdown index.',
    sections: [
      { id: 'cli', title: 'Convert and index from the terminal', body: <>
        <p>Convert locally with no API key. Use <code>--output</code> to save the Markdown or omit it to preview the result. The command protects existing output files from overwrites.</p>
        <CodeBlock language="Shell" code={`npx mdrag convert ./incoming/handbook.pdf --output ./docs/handbook.md
npx mdrag convert ./incoming/guide.docx --output ./docs/guide.md
npx mdrag convert ./incoming/policies.html
npx mdrag index ./docs`} />
        <p>Conversion runs locally. Set your embedding credentials before indexing the converted Markdown.</p>
      </> },
      { id: 'formats', title: 'Supported formats', body: <>
        <div className="table-scroll" role="region" aria-label="Supported document formats" tabIndex={0}><table><thead><tr><th>Input</th><th>Markdown output</th></tr></thead><tbody>
          <tr><td><code>.pdf</code></td><td>Selectable text grouped by original page number</td></tr>
          <tr><td><code>.docx</code></td><td>Text with headings, lists, and inline formatting</td></tr>
          <tr><td><code>.html</code>, <code>.htm</code></td><td>Content with headings, lists, and links</td></tr>
          <tr><td><code>.csv</code></td><td>A table with the first row as column headers</td></tr>
          <tr><td><code>.txt</code>, <code>.md</code>, <code>.markdown</code></td><td>UTF-8 plain text or existing Markdown</td></tr>
        </tbody></table></div>
        <p>PDF conversion requires Node.js 22.3 or later. Run OCR on a scanned PDF before conversion. If only some pages have selectable text, review the skipped-page warnings and check the resulting Markdown before indexing.</p>
      </> },
      { id: 'api', title: 'Convert from TypeScript', body: <>
        <CodeBlock code={`import { convertToMarkdown } from 'markdown-rag-toolkit';

const { format, markdown, warnings } = await convertToMarkdown('./incoming/handbook.pdf');
console.log(format, markdown);
for (const warning of warnings) console.warn(warning);`} />
        <p>Save the returned Markdown in your corpus to index it. Citations point to lines in that Markdown file. For a PDF, the section heading records the original page number.</p>
      </> },
    ],
  },
  retrieval: {
    title: 'Indexing and retrieval',
    description: 'Build a local index and understand what search returns.',
    sections: [
      { id: 'index', title: 'Build an index', body: <>
        <p><code>index()</code> recursively reads <code>.md</code> and <code>.markdown</code> files. It chunks sections by heading and line range, then stores the passages and embeddings in a local JSON index.</p>
        <CodeBlock code={`import { index, isUnsupportedModelCapability } from 'markdown-rag-toolkit';

const result = await index({
  docsDir: './node_modules/markdown-rag-toolkit/examples/docs',
  indexPath: './.mdrag/index.json',
  maxPassageChars: 1200,
  batchSize: 32,
});
if (isUnsupportedModelCapability(result)) throw new Error(result.message);`} />
      </> },
      { id: 'search', title: 'Search for relevant passages', body: <>
        <CodeBlock code={`import { search, isUnsupportedModelCapability } from 'markdown-rag-toolkit';

const hits = await search('How many retries?', { topK: 3 });
if (isUnsupportedModelCapability(hits)) throw new Error(hits.message);

for (const { score, path, startLine, endLine } of hits) {
  console.log(score, path, startLine, endLine);
}`} />
        <p>Cosine similarity ranks the results. Inspect the actual passage before interpreting a high score as useful evidence.</p>
      </> },
      { id: 'rebuild', title: 'When to rebuild', body: <p>Rebuild when the Markdown corpus, chunk settings, embedding provider, embedding model, endpoint, or vector dimensions change. A generation-model change can reuse the existing index.</p> },
    ],
  },
  answers: {
    title: 'Answers and citations',
    description: 'Render answers with their supporting quotes and handle insufficient evidence.',
    sections: [
      { id: 'ask', title: 'Ask a question', body: <CodeBlock code={`import { ask } from 'markdown-rag-toolkit';

const result = await ask('How many times are jobs retried?', { topK: 3 });
if (result.status === 'error') throw new Error(result.message);

console.log(result.answer);
for (const citation of result.citations) {
  console.log(citation.number, citation.path, citation.quote);
}`} /> },
      { id: 'evidence', title: 'Follow a citation', body: <p>Match a citation’s <code>passageId</code> to an item in <code>passages</code>. Use the one-based <code>startLine</code> and <code>endLine</code> to highlight the verified quote.</p> },
      { id: 'insufficient-evidence', title: 'Handle insufficient evidence', body: <p>When the model abstains or a proposed citation fails validation, the response has status <code>insufficient_evidence</code> and an empty citation list. <Link href="/docs/troubleshooting/#missing-evidence">Diagnose missing evidence.</Link></p> },
    ],
  },
  providers: {
    title: 'Model providers',
    description: 'Choose generation and embedding models independently.',
    sections: [
      { id: 'switch', title: 'Switch the generation provider', body: <>
        <p>These examples reuse an index built with OpenAI embeddings. Set the credentials for the model selected in each tab.</p><ProviderExamples />
      </> },
      { id: 'configuration', title: 'Configure providers', body: <>
        <p>Set <code>MDRAG_GENERATION_PROVIDER</code> and <code>MDRAG_GENERATION_MODEL</code> for answers. Use <code>MDRAG_EMBEDDING_PROVIDER</code> and <code>MDRAG_EMBEDDING_MODEL</code> for indexing and search.</p>
        <div className="table-scroll" role="region" aria-label="Model providers and credentials" tabIndex={0}><table><thead><tr><th>Provider</th><th>Generation</th><th>Embeddings</th><th>Credential</th></tr></thead><tbody>
          <tr><td>OpenAI</td><td>Default</td><td>Default</td><td><code>OPENAI_API_KEY</code></td></tr>
          <tr><td>Anthropic</td><td>Claude</td><td>Separate provider</td><td><code>ANTHROPIC_API_KEY</code></td></tr>
          <tr><td>Google</td><td>Gemini</td><td>Gemini embeddings</td><td><code>GOOGLE_GENERATIVE_AI_API_KEY</code></td></tr>
          <tr><td>OpenAI-compatible</td><td>JSON Schema-capable endpoint</td><td>Embeddings endpoint</td><td><code>OPENAI_COMPATIBLE_API_KEY</code></td></tr>
        </tbody></table></div>
        <p>For compatible endpoints, set the role-specific <code>MDRAG_GENERATION_BASE_URL</code> or <code>MDRAG_EMBEDDING_BASE_URL</code>. The role-specific <code>MDRAG_GENERATION_API_KEY</code> and <code>MDRAG_EMBEDDING_API_KEY</code> override the shared compatible credential.</p>
      </> },
      { id: 'capabilities', title: 'Check model capabilities', body: <p><code>UNSUPPORTED_MODEL_CAPABILITY</code> identifies the provider, model, missing capability, and suggested fix. Keep credentials server-side. Hosted providers receive the query and any text relevant to their role.</p> },
    ],
  },
  react: {
    title: 'React and Next.js',
    description: 'Ask questions and search for passages from a React app using a server-side index.',
    sections: [
      { id: 'server', title: 'Create a Next.js route', body: <>
        <p>Build your index first. The route reads that index and your provider settings in the Node.js runtime. For the full workflow and source files, follow the <Link href="/docs/nextjs/">Next.js app tutorial</Link>.</p>
        <CodeBlock filename="app/api/rag/route.ts" code={`import { createRagRoute } from 'markdown-rag-toolkit/next';

export const runtime = 'nodejs';
export const POST = createRagRoute({ indexPath: '.mdrag/index.json', topK: 3 });`} />
      </> },
      { id: 'client', title: 'Use the React hooks', body: <>
        <p>The hooks use <code>/api/rag</code> by default. Both expose <code>status</code>, <code>result</code>, <code>error</code>, and <code>reset()</code>. A new request, reset, or unmount cancels the current request.</p>
        <CodeBlock filename="DocsButtons.tsx" code={`'use client';

import { useRagAsk, useRagSearch } from 'markdown-rag-toolkit/react';

export function DocsButtons() {
  const answer = useRagAsk();
  const passages = useRagSearch();
  const error = answer.error ?? passages.error;
  const question = 'How many times are jobs retried?';
  return (
    <section>
      <button onClick={() => void answer.ask(question)}>Ask</button>
      <button onClick={() => void passages.search(question)}>Search</button>
      {error && <p role="alert">{error.message}</p>}
      {answer.result && <p>{answer.result.status === 'error' ? answer.result.message : answer.result.answer}</p>}
      {Array.isArray(passages.result) && (
        <ul>{passages.result.map((hit) => <li key={hit.id}>{hit.path} · {hit.score.toFixed(2)}</li>)}</ul>
      )}
      {passages.result && !Array.isArray(passages.result) && <p role="alert">{passages.result.message}</p>}
    </section>
  );
}`} />
      </> },
      { id: 'render', title: 'Render citations and retrieved passages', body: <>
        <p><code>resolveCitations()</code> pairs the quote and precise citation line range with the full passage. Use it once you have an answer from a hook or the browser client.</p>
        <CodeBlock filename="Sources.tsx" code={`import { resolveCitations, type RagAnswer } from 'markdown-rag-toolkit/client';

export function Sources({ answer }: { answer: RagAnswer }) {
  return <ol>{resolveCitations(answer).map(({ citation, passage }) => (
    <li key={citation.number}>
      <strong>{citation.path}, lines {citation.startLine}–{citation.endLine}</strong>
      <blockquote>{citation.quote}</blockquote>
      <details><summary>Retrieved passage</summary><pre>{passage.text}</pre></details>
    </li>
  ))}</ol>;
}`} />
      </> },
      { id: 'browser-client', title: 'Call the endpoint without hooks', body: <>
        <p>Use <code>createRagClient()</code> in vanilla TypeScript or pass it to either React hook to use a custom endpoint. An unsupported model capability is a typed result. HTTP and network failures reject with <code>RagClientError</code>.</p>
        <CodeBlock code={`import { createRagClient } from 'markdown-rag-toolkit/client';

const client = createRagClient({ endpoint: '/api/rag' });
const hits = await client.search('job retries', { topK: 3 });
if (!Array.isArray(hits)) throw new Error(hits.message);
console.table(hits);`} />
      </> },
    ],
  },
  tools: {
    title: 'Tools and approvals',
    description: 'Register request-scoped tools and let the user approve the exact arguments.',
    sections: [
      { id: 'register', title: 'Define a tool', body: <CodeBlock code={`import { ask, defineTool } from 'markdown-rag-toolkit';
import { z } from 'zod';

const list = defineTool({
  name: 'list_events',
  description: 'List upcoming events.',
  inputSchema: z.strictObject({}),
  execute: () => [{ title: 'Sprint planning' }],
});
const result = await ask('List upcoming events.', { tools: [list] });`} /> },
      { id: 'approvals', title: 'Approve changes', body: <p>Set <code>requiresApproval: true</code> on a mutating tool. Show the proposal in <code>approveToolCall</code> and resolve the callback with <code>true</code> when the user approves it. Without a callback, the result remains <code>approval_required</code>.</p> },
      { id: 'calendar', title: 'Try the mock calendar', body: <CodeBlock language="Shell" code="node --env-file=.env ./node_modules/markdown-rag-toolkit/examples/calendar-demo.mjs" /> },
    ],
  },
  evaluations: {
    title: 'Evaluations',
    description: 'Measure retrieval separately from answer quality and compare runs.',
    sections: [
      { id: 'dataset', title: 'Define expected results', body: <p>A test case supplies a question, expected source sections, and expected facts. Mark an unanswerable question with <code>unanswerable: true</code> and leave its expected lists empty.</p> },
      { id: 'run', title: 'Run an evaluation', body: <CodeBlock language="Shell" code={`npx mdrag evaluate ./node_modules/markdown-rag-toolkit/examples/questions.json --top-k 5
npx mdrag evaluate ./node_modules/markdown-rag-toolkit/examples/questions.json --retrieval-only`} /> },
      { id: 'compare', title: 'Compare a baseline', body: <>
        <p>Keep the question set, top-k, and judge fixed when isolating a change. The report measures section recall, rank, answer fact coverage, citation coverage, and abstention.</p>
        <CodeBlock language="Shell" code={`npx mdrag evaluate ./node_modules/markdown-rag-toolkit/examples/questions.json > baseline.json
npx mdrag evaluate ./node_modules/markdown-rag-toolkit/examples/questions.json --baseline baseline.json`} />
      </> },
    ],
  },
  nextjs: nextjsGuide,
  recipes,
  troubleshooting,
  api: {
    title: 'TypeScript API',
    description: 'Find public API exports and TypeScript types for Node.js, browsers, React, and Next.js.',
    sections: [
      { id: 'exports', title: 'Public functions', body:
        <div className="table-scroll" role="region" aria-label="TypeScript API functions" tabIndex={0}><table><thead><tr><th>Function</th><th>Result</th></tr></thead><tbody>
          <tr><td><code>parseMarkdown(markdown)</code></td><td>Markdown sections with heading paths and inclusive line ranges.</td></tr>
          <tr><td><Link href="/docs/conversion/#api"><code>convertToMarkdown(inputPath)</code></Link></td><td>Detected format, generated Markdown, and conversion warnings.</td></tr>
          <tr><td><Link href="/docs/react/#browser-client"><code>createRagClient(options)</code></Link></td><td>Browser client for asking questions and searching a remote index.</td></tr>
          <tr><td><Link href="/docs/react/#render"><code>resolveCitations(result)</code></Link></td><td>Citations paired with their retrieved source passages.</td></tr>
          <tr><td><Link href="/docs/recipes/#request-errors"><code>RagClientError</code></Link></td><td>Client error with <code>code</code>, <code>message</code>, and optional HTTP <code>status</code>.</td></tr>
          <tr><td><Link href="/docs/react/#client"><code>useRagAsk()</code> and <code>useRagSearch()</code></Link></td><td>React request state, results, errors, and cancellation.</td></tr>
          <tr><td><Link href="/docs/react/#server"><code>createRagRoute(options)</code></Link></td><td>Next.js POST handler for a server-owned index.</td></tr>
          <tr><td><Link href="/docs/retrieval/"><code>index(options)</code></Link></td><td>Index path, file and passage counts, and embedding metadata.</td></tr>
          <tr><td><Link href="/docs/retrieval/#search"><code>search(query, options)</code></Link></td><td>Ranked passages with similarity scores and source metadata.</td></tr>
          <tr><td><Link href="/docs/answers/"><code>ask(question, options)</code></Link></td><td>Answer status, numbered citations, passages, and optional tool outcomes.</td></tr>
          <tr><td><Link href="#errors"><code>isUnsupportedModelCapability(result)</code></Link></td><td>Type guard for a typed model capability failure.</td></tr>
          <tr><td><Link href="/docs/tools/"><code>defineTool(definition)</code></Link></td><td>A tool definition with a typed executor and a local input schema.</td></tr>
          <tr><td><Link href="/docs/evaluations/"><code>evaluate(cases, options)</code></Link></td><td>Per-case results and separate retrieval and answer summaries.</td></tr>
        </tbody></table></div> },
      { id: 'imports', title: 'Choose an import', body: <>
        <p>Use the root package and <code>/next</code> on the server. Import <code>/client</code> and <code>/react</code> in browser or React client code.</p>
        <CodeBlock code={`// Node.js or a Next.js Route Handler
import { ask, index, search } from 'markdown-rag-toolkit';
import { createRagRoute } from 'markdown-rag-toolkit/next';

// Browser or React client code
import { createRagClient, resolveCitations, RagClientError } from 'markdown-rag-toolkit/client';
import { useRagAsk, useRagSearch } from 'markdown-rag-toolkit/react';`} />
      </> },
      { id: 'types', title: 'Public TypeScript types', body: <>
        <CodeBlock filename="Node.js types" code={`import type {
  MarkdownSection, ConversionResult, DocumentFormat, IndexedPassage,
  IndexOptions, IndexSummary, MarkdownIndex, SearchOptions, SearchResult,
  AnswerPassage, AskOptions, AskResult, Citation, ModelCapability,
  UnsupportedModelCapability, ModelProvider, ModelSelection, ToolApproval,
  ToolDefinition, ToolExecutionContext, ToolProposal, ToolResult,
  EvaluateOptions, EvaluationAnswer, EvaluationCase, EvaluationCaseReport,
  EvaluationReport, EvaluationRetrieval, EvaluationSource, FactJudgment,
} from 'markdown-rag-toolkit';`} />
        <CodeBlock filename="Browser client types" code={`import type {
  RagClient, RagClientOptions, RagRequestOptions, RagAnswer, RagSearchResult,
  RagClientErrorCode, AnswerPassage, Citation, SearchResult, UnsupportedModelCapability,
} from 'markdown-rag-toolkit/client';`} />
        <CodeBlock filename="React and Next.js types" code={`import type { RagRequestState } from 'markdown-rag-toolkit/react';
import type { RagRouteOptions } from 'markdown-rag-toolkit/next';`} />
      </> },
      { id: 'errors', title: 'Handle model capability errors', body: <p>Use <code>isUnsupportedModelCapability(result)</code> to narrow typed capability failures. Authentication, networking, and other runtime errors can reject the call and should be handled at the application boundary.</p> },
    ],
  },
  cli: {
    title: 'CLI reference',
    description: 'Convert documents and run indexing, search, answers, and evaluation from a terminal.',
    sections: [
      { id: 'install', title: 'Install the CLI', body: <>
        <p>Install in a project to keep the CLI version tied to that project. Use a global install if you want <code>mdrag</code> available in any directory.</p>
        <CodeBlock language="Shell" code={`npm install markdown-rag-toolkit
npx mdrag --help

# Optional global installation
npm install -g markdown-rag-toolkit
mdrag --help`} />
      </> },
      { id: 'commands', title: 'Commands', body: <CodeBlock language="Shell" code={`npx mdrag convert ./handbook.pdf --output ./docs/handbook.md
npx mdrag index ./docs --index-path .mdrag/index.json
npx mdrag search 'How many retries?' --top-k 3
npx mdrag ask 'How many retries?' --top-k 3
npx mdrag evaluate ./questions.json --retrieval-only`} /> },
      { id: 'flags', title: 'Useful options', body: <ul>
        <li><code>--output</code> writes converted Markdown to a new file. <Link href="/docs/conversion/">See supported formats</Link>.</li>
        <li><code>--index-path</code> selects the saved index.</li>
        <li><code>--top-k</code> limits passages returned or evaluated.</li>
        <li><code>--max-passage-chars</code> changes the indexing chunk size.</li>
        <li><code>--retrieval-only</code> skips the answer and judge calls during evaluation.</li>
        <li><code>--baseline</code> compares an evaluation with a previous report.</li>
        <li><code>--help</code> lists command options. <code>--debug</code> shows a stack trace on failure.</li>
      </ul> },
      { id: 'env-file', title: 'Load credentials from an environment file', body: <>
        <p>The CLI reads environment variables from your shell. To load a local <code>.env</code> file, pass it to Node.js when starting the installed CLI. Keep this file out of source control.</p>
        <CodeBlock language="Shell" code={`node --env-file=.env ./node_modules/markdown-rag-toolkit/dist/cli.js ask 'How many retries?'`} />
      </> },
    ],
  },
} satisfies Record<string, DocPage>;

export type DocSlug = keyof typeof pages;

export const groups = [
  { title: 'Get started', slugs: ['quickstart', 'conversion', 'retrieval', 'answers'] },
  { title: 'Guides', slugs: ['nextjs', 'react', 'providers', 'tools', 'evaluations', 'recipes', 'troubleshooting'] },
  { title: 'Reference', slugs: ['api', 'cli'] },
] as const satisfies readonly { title: string; slugs: readonly DocSlug[] }[];

export const docSlugs = groups.flatMap(({ slugs }) => [...slugs]);

export function docHref(slug: DocSlug) {
  return slug === 'quickstart' ? '/docs/' : `/docs/${slug}/`;
}

export function isDocSlug(slug: string): slug is DocSlug {
  return Object.hasOwn(pages, slug);
}
