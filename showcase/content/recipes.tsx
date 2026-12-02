import Link from 'next/link';
import { CodeBlock } from '../components/code-block';

export const recipes = {
  title: 'Practical recipes',
  description: 'Copy working patterns for searching, rendering citations, handling HTTP errors, and comparing indexes.',
  sections: [
    { id: 'inspect', title: 'Inspect passages before generating an answer', body: <>
      <p>Start with <code>search()</code> when you want to debug retrieval without calling a generation model. Compare the heading, source path, and line range with the section you expected.</p>
      <CodeBlock filename="inspect-retrieval.ts" code={`import { isUnsupportedModelCapability, search } from 'markdown-rag-toolkit';

const hits = await search('How many retries?', { topK: 5 });
if (isUnsupportedModelCapability(hits)) throw new Error(hits.message);

console.table(hits.map(({ path, headingPath, startLine, endLine, score }) => ({
  section: headingPath.join(' / '),
  source: path + ':' + startLine + '-' + endLine,
  score: score.toFixed(3),
}))); `.trimEnd()} />
    </> },
    { id: 'resolve', title: 'Resolve citations to passages', body: <>
      <p>Map passages by ID and keep the citation’s own line range. The quote can occupy a smaller range than the retrieved passage.</p>
      <CodeBlock filename="citations.ts" code={`import { createRagClient, resolveCitations } from 'markdown-rag-toolkit/client';

const client = createRagClient();
const answer = await client.ask('How many retries?');
if (answer.status === 'error') throw new Error(answer.message);
for (const { citation, passage } of resolveCitations(answer)) {
  console.log(citation.quote, passage.path, citation.startLine, citation.endLine);
}`} />
    </> },
    { id: 'cancel-search', title: 'Cancel a request from plain TypeScript', body: <>
      <p>Pass an <code>AbortSignal</code> if your UI lets the user cancel a request. The same client can call an endpoint mounted at a different path. In React, use the hook’s <code>reset()</code> to cancel and clear the current result.</p>
      <CodeBlock filename="search-client.ts" code={`import { createRagClient } from 'markdown-rag-toolkit/client';

const client = createRagClient({ endpoint: '/api/docs' });

export function startSearch(query: string) {
  const controller = new AbortController();
  return {
    result: client.search(query, { topK: 5, signal: controller.signal }),
    cancel: () => controller.abort(),
  };
}`} />
      <p>The caller should handle rejected requests, including cancelled ones, and display provider capability messages returned as results.</p>
    </> },
    { id: 'request-errors', title: 'Handle rate limits and unsupported models', body: <>
      <p>Unsupported model capability and insufficient evidence arrive as results. Transport and server failures reject with <code>RagClientError</code>. Use these outcomes to give users the relevant next step.</p>
      <CodeBlock filename="request-answer.ts" code={`import { createRagClient, RagClientError } from 'markdown-rag-toolkit/client';

const client = createRagClient();

export async function getAnswerMessage(question: string) {
  try {
    const result = await client.ask(question);
    if (result.status === 'error') return result.message;
    return result.answer;
  } catch (error) {
    if (error instanceof RagClientError && error.code === 'PROVIDER_RATE_LIMIT') {
      return 'The provider is rate-limiting requests. Try again later.';
    }
    if (error instanceof RagClientError && error.code === 'NETWORK_ERROR') {
      return 'Could not reach the docs server. Check your connection.';
    }
    throw error;
  }
}`} />
    </> },
    { id: 'compare', title: 'Compare two chunk sizes', body: <>
      <p>Save each build to a separate index. Keep the expected questions, embedding model, and retrieval count fixed, then compare section recall and inspect any misses.</p>
      <CodeBlock language="Shell" code={`npx mdrag index ./node_modules/markdown-rag-toolkit/examples/docs --index-path .mdrag/wide.json
npx mdrag index ./node_modules/markdown-rag-toolkit/examples/docs --index-path .mdrag/narrow.json --max-passage-chars 200
npx mdrag evaluate ./node_modules/markdown-rag-toolkit/examples/questions.json --index-path .mdrag/wide.json --retrieval-only > baseline.json
npx mdrag evaluate ./node_modules/markdown-rag-toolkit/examples/questions.json --index-path .mdrag/narrow.json --retrieval-only --baseline baseline.json`} />
    </> },
  ],
};

export const troubleshooting = {
  title: 'Troubleshooting',
  description: 'Diagnose missing evidence, index mismatches, incompatible models, and API key errors.',
  sections: [
    { id: 'index-mismatch', title: 'The saved index does not match the embedding model', body: <p>Use the same embedding provider, model, dimensions, and endpoint used to build the index. If your change is intentional, rebuild the index and pass the new path to both search and ask. <Link href="/docs/retrieval/#rebuild">Read when to rebuild</Link>.</p> },
    { id: 'missing-evidence', title: 'A question returns insufficient evidence', body: <>
      <ol>
        <li>Run <code>search</code> for the same question and check whether the expected heading was retrieved.</li>
        <li>If the heading is missing but exists in the corpus, try a wider <code>topK</code> or a different chunk size and compare the results.</li>
        <li>If the passage was retrieved, check whether it contains a verbatim quote that supports the requested detail.</li>
      </ol>
    </> },
    { id: 'model-capability', title: 'The provider rejects the model capability', body: <p>Read the <code>suggestedFix</code> in the typed error. Use a model with structured output for cited answers. For tool calls, select a model that supports tools or repeat the request without tool definitions.</p> },
    { id: 'credentials', title: 'An API key is missing or rejected', body: <p>Check the credential variable for the selected provider and make sure it is available in the Node.js process. If you keep credentials in a local file, <Link href="/docs/cli/#env-file">load it when starting the installed CLI</Link>. Keep <code>.env</code> out of source control and browser bundles.</p> },
  ],
};

