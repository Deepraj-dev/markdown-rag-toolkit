import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MockEmbeddingModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { index, isUnsupportedModelCapability } from '../src/index.js';
import type { MarkdownIndex } from '../src/index.js';

let workingDir: string;
let docsDir: string;
let indexPath: string;

beforeEach(async () => {
  workingDir = await mkdtemp(join(tmpdir(), 'markdown-rag-test-'));
  docsDir = join(workingDir, 'docs');
  indexPath = join(workingDir, 'index', 'index.json');
  await mkdir(docsDir);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(workingDir, { recursive: true, force: true });
});

function testModel() {
  return new MockEmbeddingModelV4({
    provider: 'test',
    modelId: 'test-embedding',
    maxEmbeddingsPerCall: null,
    doEmbed: async ({ values }) => ({ warnings: [], embeddings: values.map((value) => [value.length, 1]) }),
  });
}

async function readIndex(): Promise<MarkdownIndex> {
  return JSON.parse(await readFile(indexPath, 'utf8'));
}

describe('index', () => {
  it('batches recursively discovered Markdown in path order and persists source metadata', async () => {
    await mkdir(join(docsDir, 'guides'));
    await writeFile(join(docsDir, 'guides', 'Runner.MARKDOWN'), '# Runner\r\n\r\n## Retries\r\nTry twice.');
    await writeFile(join(docsDir, 'about.md'), 'Start here.');
    await writeFile(join(docsDir, 'ignore.txt'), 'Ignore.');
    await symlink(join(docsDir, 'guides'), join(docsDir, 'ignore'), 'junction');

    const embeddingModel = testModel();
    const summary = await index({ docsDir, indexPath, batchSize: 2, embeddingModel });
    if (isUnsupportedModelCapability(summary)) throw new Error(summary.message);
    expect(summary).toEqual({
      indexPath, fileCount: 2, passageCount: 3,
      embedding: { provider: 'test', model: 'test-embedding', dimensions: 2 },
    });

    const stored = await readIndex();
    expect(stored).toMatchObject({ version: 1, embedding: summary.embedding, chunking: { maxPassageChars: 4000 } });
    expect(stored.passages.map(({ path, headingPath, startLine, endLine, text, embedding }) => (
      { path, headingPath, startLine, endLine, text, embedding }
    ))).toEqual([
      { path: 'about.md', headingPath: [], startLine: 1, endLine: 1, text: 'Start here.', embedding: [11, 1] },
      { path: 'guides/Runner.MARKDOWN', headingPath: ['Runner'], startLine: 1, endLine: 1, text: '# Runner', embedding: [8, 1] },
      {
        path: 'guides/Runner.MARKDOWN', headingPath: ['Runner', 'Retries'], startLine: 3, endLine: 4,
        text: '## Retries\r\nTry twice.', embedding: [22, 1],
      },
    ]);
    expect(embeddingModel.doEmbedCalls.map(({ values }) => values)).toEqual([
      ['Start here.', '# Runner'], ['## Retries\r\nTry twice.'],
    ]);
    await index({ docsDir, indexPath, batchSize: 1, embeddingModel });
    expect(await readIndex()).toEqual(stored);
  });

  it('splits an oversized section and keeps line ranges and Unicode intact', async () => {
    await writeFile(join(docsDir, 'sample.md'), '# Demo\r\nshort\r\nab😀cdefghijklmnop\r\nlast');
    await index({ docsDir, indexPath, maxPassageChars: 13, embeddingModel: testModel() });
    const { passages } = await readIndex();
    expect(passages.map(({ headingPath, text, startLine, endLine }) => ({ headingPath, text, startLine, endLine })))
      .toEqual([
        { headingPath: ['Demo'], text: '# Demo\r\nshort', startLine: 1, endLine: 2 },
        { headingPath: ['Demo'], text: 'ab😀cdefghijk', startLine: 3, endLine: 3 },
        { headingPath: ['Demo'], text: 'lmnop', startLine: 3, endLine: 3 },
        { headingPath: ['Demo'], text: 'last', startLine: 4, endLine: 4 },
      ]);
    expect(new Set(passages.map(({ id }) => id)).size).toBe(passages.length);

    await writeFile(join(docsDir, 'sample.md'), 'a😀b');
    await index({ docsDir, indexPath, maxPassageChars: 2, embeddingModel: testModel() });
    expect((await readIndex()).passages.map(({ text }) => text)).toEqual(['a', '😀', 'b']);
  });

  it.each([
    { embeddings: [[1]], reason: /invalid vector/ },
    { embeddings: [[0, 0]], reason: /invalid vector/ },
    { embeddings: [[0, Infinity]], reason: /invalid vector/ },
    { embeddings: [[1, ,]], reason: /invalid vector/ },
    { embeddings: [], reason: /expected 1 embeddings/i },
  ])(
    'preserves the previous index when a later batch returns $embeddings',
    async ({ embeddings, reason }) => {
      await writeFile(join(docsDir, 'sample.md'), '# First\n\n## Second');
      await index({ docsDir, indexPath, embeddingModel: testModel() });
      const previous = await readFile(indexPath, 'utf8');
      const embeddingModel = new MockEmbeddingModelV4({
        maxEmbeddingsPerCall: null,
        doEmbed: [{ warnings: [], embeddings: [[1, 2]] }, { warnings: [], embeddings }],
      });
      await expect(index({ docsDir, indexPath, batchSize: 1, embeddingModel })).rejects.toThrow(reason);
      expect(await readFile(indexPath, 'utf8')).toBe(previous);
    },
  );

  it('keeps the previous snapshot when a provider finishes after cancellation', async () => {
    const source = join(docsDir, 'runner.md');
    await writeFile(source, 'Old index content');
    await index({ docsDir, indexPath, embeddingModel: testModel() });
    const previous = await readFile(indexPath, 'utf8');
    await writeFile(source, 'New index content');

    const controller = new AbortController();
    const embeddingModel = testModel();
    embeddingModel.doEmbed = async () => {
      controller.abort();
      return { warnings: [], embeddings: [[1, 2]] };
    };
    await expect(index({ docsDir, indexPath, embeddingModel, abortSignal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(await readFile(indexPath, 'utf8')).toBe(previous);
  });

  it('rejects empty corpora before embedding or writing a file', async () => {
    await writeFile(join(docsDir, 'empty.md'), ' \t\n');
    const embeddingModel = testModel();
    await expect(index({ docsDir, indexPath, embeddingModel })).rejects.toThrow('No Markdown passages');
    expect(embeddingModel.doEmbedCalls).toHaveLength(0);
    await expect(readFile(indexPath)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('uses the default OpenAI provider and sends the passage text through the embeddings API', async () => {
    await writeFile(join(docsDir, 'sample.md'), '# Atlas\n\nHello.');
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
      data: [{ embedding: [0.25, 0.5], index: 0 }],
      usage: { prompt_tokens: 4 },
    }));
    vi.stubGlobal('fetch', fetch);

    const summary = await index({ docsDir, indexPath });
    if (isUnsupportedModelCapability(summary)) throw new Error(summary.message);
    expect(summary.embedding).toEqual({ provider: 'openai.embedding', model: 'text-embedding-3-small', dimensions: 2 });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, { body, headers }] = fetch.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/embeddings');
    expect(new Headers(headers).get('authorization')).toBe('Bearer test-key');
    expect(JSON.parse(body as string)).toMatchObject({ model: 'text-embedding-3-small', input: ['# Atlas\n\nHello.'] });
  });
});
