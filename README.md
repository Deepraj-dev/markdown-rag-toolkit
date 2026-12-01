# Markdown RAG Toolkit

An MIT-licensed TypeScript toolkit for Node.js 22 and later. Index Markdown, search for relevant passages, and generate answers with citations to the original source lines.

## Development

```sh
npm install
npm run build
npm test
```

## Index Markdown

Set `OPENAI_API_KEY` in your environment and run the sample after building the package.

```sh
node examples/index-docs.mjs
```

```ts
import { index } from 'markdown-rag-toolkit';

const summary = await index({
  docsDir: './examples/docs',
  indexPath: './.mdrag/index.json',
  batchSize: 32,
  maxPassageChars: 4000,
});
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
import { search } from 'markdown-rag-toolkit';

const results = await search('How many times are transient jobs retried?', {
  indexPath: './.mdrag/index.json',
  topK: 3,
});

for (const { score, path, headingPath, startLine, endLine } of results) {
  console.log(score, path, headingPath.join(' / '), startLine, endLine);
}
```

`search()` embeds the query and ranks passages from the local index by cosine similarity. Scores range from −1 to 1, with higher scores indicating closer matches. Each result includes its exact passage text and source metadata. Search defaults to five matches and uses only the embedding provider, which receives the query text. If you indexed with a custom `embeddingModel`, pass the same model into search. Rebuild the index if you change embedding models or vector dimensions.

## Ask for a cited answer

Run the sample after indexing. Use the same OpenAI key for the default embedding and generation models.

```sh
node --env-file=.env examples/ask-docs.mjs
node --env-file=.env examples/ask-docs.mjs "In which cloud region does Atlas store artifact backups?"
```

```ts
import { ask } from 'markdown-rag-toolkit';

const result = await ask('How many times are transient jobs retried?', { topK: 3 });
console.log(result.answer);
for (const citation of result.citations) {
  console.log(citation.number, citation.path, citation.startLine, citation.endLine, citation.quote);
}
```

`ask()` returns a status, the answer, numbered citations, and the exact passage records sent to the generation model. Each citation resolves to a retrieved passage and includes a verified verbatim quote and its source line range. The model judges whether each quote supports its claim. If the model abstains or any citation fails validation, the method returns `insufficient_evidence` with a reason and an empty citation list.

The default generation model is OpenAI’s `gpt-4.1-mini`. Pass an AI SDK `generationModel` that supports structured output to choose a different one while retaining the existing embedding configuration. The embedding provider receives the question. The generation provider receives that question and the retrieved passage text and source metadata.

## Parse Markdown

```ts
import { parseMarkdown, type MarkdownSection } from 'markdown-rag-toolkit';

const sections: MarkdownSection[] = parseMarkdown(
  '# Runner\n\n## Retries\nTransient failures are retried twice.',
);
```

Each section includes `headingPath`, `startLine`, `endLine`, and `text`. Line ranges are one-based and inclusive. The section text includes the heading line, preserves the original line separators inside the range, and omits surrounding blank lines. Content before the first heading has an empty heading path. The parser recognizes top-level ATX and Setext headings, including formatted titles, and keeps headings inside blockquotes and code fences within the surrounding section.

The fictional Atlas workspace docs in [examples/docs](examples/docs) accompany [four sample questions](examples/questions.json) with expected source sections and answer facts. Source paths are relative to the sample document directory. One question has no answer in the corpus. Parsing and the tests run locally without API credentials.
