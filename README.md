# Markdown RAG Toolkit

An MIT-licensed TypeScript toolkit for Node.js 22 and later. Index Markdown, search for relevant passages, and generate answers with citations to the original source lines.

## Development

```sh
npm install
npm run build
npm test
```

`npm test` uses mocked providers and runs without credentials. To run the optional live test with OpenAI, set `OPENAI_API_KEY` in your environment or local `.env` and run:

```sh
npm run test:integration:openai
```

The live test sends the fictional sample passages and questions to OpenAI, so normal API charges apply. It builds a temporary index and checks retrieval, citations, and abstention.

## Index Markdown

Set `OPENAI_API_KEY` in your environment and run the sample after building the package.

```sh
node examples/index-docs.mjs
```

```ts
import { index, isUnsupportedModelCapability } from 'markdown-rag-toolkit';

const summary = await index({
  docsDir: './examples/docs',
  indexPath: './.mdrag/index.json',
  batchSize: 32,
  maxPassageChars: 4000,
});
if (isUnsupportedModelCapability(summary)) throw new Error(summary.message);
console.log(summary.passageCount, summary.indexPath);
```

`index()` scans `.md` and `.markdown` files recursively and skips symbolic links. It splits each file at headings and breaks longer sections into smaller passages. Overlong lines can span multiple passages with the same source line number. The saved JSON contains the passage text, a stable ID, relative path, heading hierarchy, inclusive line range, and embedding. It also records the embedding provider, model, vector dimensions, and chunk size.

The default model is OpenAI’s `text-embedding-3-small`. Pass an AI SDK `embeddingModel` to use a different model. The embedding provider receives the passage text in batches, including any heading lines inside each passage. The index stays on disk and contains the full passage text. A successful rebuild replaces the previous index in one operation.

## Search an index

After indexing, run the sample with the same embedding credentials.

```sh
node --env-file=.env examples/search-docs.mjs "How many times are transient jobs retried?"
```

```ts
import { search, isUnsupportedModelCapability } from 'markdown-rag-toolkit';

const results = await search('How many times are transient jobs retried?', {
  indexPath: './.mdrag/index.json',
  topK: 3,
});

if (isUnsupportedModelCapability(results)) throw new Error(results.message);
for (const { score, path, headingPath, startLine, endLine } of results) {
  console.log(score, path, headingPath.join(' / '), startLine, endLine);
}
```

`search()` embeds the query and ranks passages from the local index by cosine similarity. Scores range from −1 to 1, with higher scores indicating closer matches. Each result includes its exact passage text and source metadata. Search defaults to five matches and uses only the embedding provider, which receives the query text. If you indexed with a custom `embeddingModel`, pass the same model into search. Rebuild the index if you change the embedding provider, model, endpoint, or vector dimensions.

## Ask for a cited answer

Run the sample after indexing. Use the same OpenAI key for the default embedding and generation models.

```sh
node --env-file=.env examples/ask-docs.mjs
node --env-file=.env examples/ask-docs.mjs "In which cloud region does Atlas store artifact backups?"
```

```ts
import { ask } from 'markdown-rag-toolkit';

const result = await ask('How many times are transient jobs retried?', { topK: 3 });
if (result.status === 'error') throw new Error(result.message);
console.log(result.answer);
for (const citation of result.citations) {
  console.log(citation.number, citation.path, citation.startLine, citation.endLine, citation.quote);
}
```

`ask()` returns a status, the answer, numbered citations, and the exact passage records sent to the generation model. Each citation resolves to a retrieved passage and includes a verified verbatim quote and its source line range. The model judges whether each quote supports its claim. If the model abstains or any citation fails validation, the method returns `insufficient_evidence` with a reason and an empty citation list.

The default generation model is OpenAI’s `gpt-4.1-mini`. Pass an AI SDK `generationModel` that supports structured output to choose a different one while retaining the existing embedding configuration. The embedding provider receives the question. The generation provider receives that question and the retrieved passage text and source metadata.

## Configure model providers

Generation and embeddings use separate settings. See [.env.example](.env.example) for the environment variable names. The OpenAI defaults keep existing OpenAI indexes usable.

| Provider | Generation | Embeddings | Credential |
| --- | --- | --- | --- |
| `openai` | `gpt-4.1-mini` by default | `text-embedding-3-small` by default | `OPENAI_API_KEY` |
| `anthropic` | Claude models, such as `claude-sonnet-4-6` | Use a separate embedding provider | `ANTHROPIC_API_KEY` |
| `google` | Gemini models, such as `gemini-2.5-flash` | Gemini embedding models, such as `gemini-embedding-001` | `GOOGLE_GENERATIVE_AI_API_KEY` |
| `openai-compatible` | A chat model whose endpoint supports JSON Schema | A model exposed by the endpoint’s embeddings API | `OPENAI_COMPATIBLE_API_KEY`, or a role-specific key |

Set `MDRAG_GENERATION_PROVIDER` and `MDRAG_GENERATION_MODEL` for answers. Set `MDRAG_EMBEDDING_PROVIDER` and `MDRAG_EMBEDDING_MODEL` for indexing and search. Non-OpenAI selections need an explicit model name. For compatible endpoints, set the API root using `MDRAG_GENERATION_BASE_URL` or `MDRAG_EMBEDDING_BASE_URL`. Each role can use its own `MDRAG_GENERATION_API_KEY` or `MDRAG_EMBEDDING_API_KEY`. Leave compatible credentials unset when the endpoint requires none.

Pass a provider selection directly to override environment model selection for that role. This example switches generation to Claude while using the index previously built with OpenAI embeddings.

```ts
import { ask } from 'markdown-rag-toolkit';

const result = await ask('How often are failed jobs retried?', {
  generation: { provider: 'anthropic', model: 'claude-sonnet-4-6' },
  embedding: { provider: 'openai', model: 'text-embedding-3-small' },
});
if (result.status === 'error') throw new Error(result.message);
console.log(result.answer);
```

The index records the embedding model, provider, dimensions, and a fingerprint of any configured custom embedding endpoint. You can switch generation models or rotate credentials without rebuilding. Hosted embedding providers receive passage text during indexing and the query during search. Hosted generation providers receive the question and the retrieved text, paths, headings, and line ranges during `ask()`. The local index contains passage text and vectors. Keep the index private when the source documents are private.

### Capability errors

`index()`, `search()`, and `ask()` return a typed `UNSUPPORTED_MODEL_CAPABILITY` result for a known missing capability or an explicit provider rejection. It contains `provider`, `model`, `capability`, `suggestedFix`, and `message`. Use `isUnsupportedModelCapability()` to narrow the result, or check for `status === 'error'` on an ask result. Authentication, rate-limit, and network errors continue through the error path.

### CLI

After building the checkout, run these commands with your local `.env`. Once installed as an npm package, the binary is named `mdrag` and reads the same environment variables.

```sh
node --env-file=.env dist/cli.js index examples/docs
node --env-file=.env dist/cli.js search "How many times are transient jobs retried?" --top-k 3
node --env-file=.env dist/cli.js ask "How many times are transient jobs retried?"
node --env-file=.env dist/cli.js evaluate examples/questions.json
```

The CLI prints successful results as JSON. Errors go to stderr with a nonzero exit status. Add `--debug` to print a stack trace. Run `mdrag --help` to see the command options.

## Register tools

Define tools with a Zod input schema and pass them to `ask()` for one request. For actions that change state, set `requiresApproval: true` and present the proposal from `approveToolCall` to the person making the decision.

```ts
import { ask, defineTool, type ToolApproval } from 'markdown-rag-toolkit';
import { z } from 'zod';

export function reschedule(
  calendar: { move(eventId: string, newStartsAt: string): Promise<unknown> },
  approveToolCall: ToolApproval,
) {
  const moveEvent = defineTool({
    name: 'move_event',
    description: 'Reschedule an event by ID to a new ISO date and time.',
    inputSchema: z.strictObject({ eventId: z.string(), newStartsAt: z.iso.datetime({ offset: true }) }),
    requiresApproval: true,
    execute: ({ eventId, newStartsAt }) => calendar.move(eventId, newStartsAt),
  });

  return ask('Move event planning to 2027-01-12T11:00:00Z.', {
    tools: [moveEvent],
    approveToolCall,
  });
}
```

The toolkit validates tool arguments locally. Approval receives an immutable snapshot of the validated arguments, and the executor receives those same values. The callback must return `true` for that proposal. Without a callback, the tool returns an `approval_required` preview and leaves the action unexecuted. Pass an async callback to keep the original request open while your UI waits for approval.

Each request has one tool-planning round. Use a follow-up `ask()` if an action depends on the output of a prior tool. Planning and cited generation finish before any local tools execute, so an unsupported capability result leaves all tools unexecuted. Tool outcomes appear in `toolResults`. When the request produces tool outcomes and there is no supported Markdown answer, the status is `tool_results` with a short execution summary and an empty citation list. The planner receives the question and tool schemas. Tool outputs stay local unless your app includes them in a later request.

Run the mock demo after building and indexing the sample docs. It lists two in-memory calendar events and proposes moving one event by an hour.

```sh
node --env-file=.env examples/calendar-demo.mjs
```

For a real calendar, follow the [Google OAuth setup guide](examples/google-calendar.md).

## Evaluate retrieval and answers

The [sample question set](examples/questions.json) contains expected source sections and answer facts for three answerable questions, plus one question marked `unanswerable`. Each expected section is identified by the file path relative to the indexed directory and the full heading path. Set both expected lists to empty for unanswerable cases.

Build and index the sample docs, then run an evaluation with the same embedding credentials. A full evaluation also uses your configured generation credentials.

```sh
node --env-file=.env examples/evaluate-docs.mjs --top-k 5
node --env-file=.env examples/evaluate-docs.mjs --top-k 5 --retrieval-only
```

`evaluate(cases, options)` returns per-case results and separate retrieval and answer summaries.

- **Retrieval** reports recall, hit rate, and mean reciprocal rank at `topK`. Multiple passages from one expected section count as a single match. Unanswerable cases have no expected sections, so their retrieval scores are omitted from the averages.
- **Answers** report fact coverage, pass rate, expected section coverage in citations, and abstention accuracy. The judge classifies each expected fact as present, missing, or contradicted. An answerable case passes when it returns a cited answer with every expected fact present. An unanswerable case passes when the model explicitly abstains. Judge scores are model judgments and can vary across runs.

Pass `retrievalOnly: true` to run only the embedding and ranking checks. In full mode, the judge receives the question, answer, and expected facts. Set `judge` or `judgeModel` to use a separate evaluator. By default, the generation model also grades the answers.

To compare runs, save a baseline and pass it to the next run. Keep the question set, top-k, and judge fixed when isolating a change. The report records model names and the saved index’s chunk size. You can use `--index-path` to compare different indexes.

```sh
node --env-file=.env examples/evaluate-docs.mjs --judge-model gpt-4.1-mini > baseline.json
MDRAG_GENERATION_MODEL=gpt-4.1 node --env-file=.env examples/evaluate-docs.mjs \
  --judge-model gpt-4.1-mini --baseline baseline.json
```

Pass a questions file to `mdrag evaluate` or use `--questions <file>` with the example script. To try different chunking, build a second index with `mdrag index examples/docs --index-path .mdrag/smaller.json --max-passage-chars 200` and pass that path to the evaluation script.

## Parse Markdown

```ts
import { parseMarkdown, type MarkdownSection } from 'markdown-rag-toolkit';

const sections: MarkdownSection[] = parseMarkdown(
  '# Runner\n\n## Retries\nTransient failures are retried twice.',
);
```

Each section includes `headingPath`, `startLine`, `endLine`, and `text`. Line ranges are one-based and inclusive. The section text includes the heading line, preserves the original line separators inside the range, and omits surrounding blank lines. Content before the first heading has an empty heading path. The parser recognizes top-level ATX and Setext headings, including formatted titles, and keeps headings inside blockquotes and code fences within the surrounding section.

The fictional Atlas workspace docs in [examples/docs](examples/docs) accompany [four sample questions](examples/questions.json) with expected source sections and answer facts. Source paths are relative to the sample document directory. One question has no answer in the corpus. Parsing and the tests run locally without API credentials.
