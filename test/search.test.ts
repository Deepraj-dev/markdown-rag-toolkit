import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MockEmbeddingModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { index, isUnsupportedModelCapability, search } from '../src/index.js';

let workingDir: string;
let docsDir: string;
let indexPath: string;

beforeEach(async () => {
  workingDir = await mkdtemp(join(tmpdir(), 'markdown-rag-search-'));
  docsDir = join(workingDir, 'docs');
  indexPath = join(workingDir, 'vectors.json');
  await mkdir(docsDir);
});

afterEach(async () => {
  await rm(workingDir, { recursive: true, force: true });
});

function model(
  vectorFor: (text: string) => number[],
  provider = 'fixture',
  modelId = 'embedding',
) {
  return new MockEmbeddingModelV4({
    provider,
    modelId,
    maxEmbeddingsPerCall: null,
    doEmbed: async ({ values }) => ({ warnings: [], embeddings: values.map(vectorFor) }),
  });
}

async function saveIndex(vectorFor: (text: string) => number[] = () => [1, 2]) {
  await writeFile(join(docsDir, 'runner.md'), '# Runner\n\n## Retries\nTry twice.\n\n## Timeout\nWait 15 minutes.');
  await index({ docsDir, indexPath, embeddingModel: model(vectorFor) });
}

describe('search', () => {
  it('ranks the persisted passages by cosine, preserves ties, and returns source metadata', async () => {
    await saveIndex((text) => {
      if (text.includes('Retries')) return [6, 8];
      if (text.includes('Timeout')) return [-3, -4];
      return [3, 4];
    });
    await rm(docsDir, { recursive: true });

    const embeddingModel = model(() => [3, 4]);
    const results = await search('  How many retries?  ', { indexPath, embeddingModel, topK: 2 });
    expect(embeddingModel.doEmbedCalls.map(({ values }) => values)).toEqual([['How many retries?']]);
    if (isUnsupportedModelCapability(results)) throw new Error(results.message);
    expect(results.map(({ headingPath }) => headingPath)).toEqual([['Runner'], ['Runner', 'Retries']]);
    expect(results[1]).toMatchObject({
      id: expect.any(String), path: 'runner.md', startLine: 3, endLine: 4, text: '## Retries\nTry twice.',
    });
    expect(results[1].score).toBeCloseTo(1);
    expect(results[1]).not.toHaveProperty('embedding');

    const all = await search('query', { indexPath, embeddingModel, topK: 20 });
    if (isUnsupportedModelCapability(all)) throw new Error(all.message);
    expect(all).toHaveLength(3);
    expect(all[2].score).toBeCloseTo(-1);
  });

  it('keeps cosine scores finite for very small and large vectors', async () => {
    await saveIndex((text) => text.includes('Retries') ? [1e308, 1e308] : [0, 1e308]);
    const results = await search('query', { indexPath, embeddingModel: model(() => [1e-300, 1e-300]) });
    if (isUnsupportedModelCapability(results)) throw new Error(results.message);
    expect(results[0].headingPath).toEqual(['Runner', 'Retries']);
    expect(results[0].score).toBeCloseTo(1);
    expect(results[1].score).toBeCloseTo(Math.SQRT1_2);
  });

  it.each([
    { provider: 'foreign', modelId: 'embedding' },
    { provider: 'fixture', modelId: 'foreign' },
  ])('rejects a different embedding configuration before calling the provider', async ({ provider, modelId }) => {
    await saveIndex();
    const embeddingModel = model(() => [1, 2], provider, modelId);
    await expect(search('query', { indexPath, embeddingModel })).rejects.toThrow(/fixture\/embedding.*rebuild/i);
    expect(embeddingModel.doEmbedCalls).toHaveLength(0);
  });

  it('rejects a query vector with a different dimension or a zero magnitude', async () => {
    await saveIndex();
    await expect(search('query', { indexPath, embeddingModel: model(() => [1]) }))
      .rejects.toThrow(/1 dimensions.*expects 2.*rebuild/i);
    await expect(search('query', { indexPath, embeddingModel: model(() => [0, 0]) }))
      .rejects.toThrow(/invalid query vector/i);
    await expect(search('query', { indexPath, embeddingModel: model(() => [1, ,]) }))
      .rejects.toThrow(/invalid query vector/i);
  });

  it('discards retrieval when an embedding finishes after cancellation', async () => {
    await saveIndex();
    const controller = new AbortController();
    const embeddingModel = model(() => {
      controller.abort();
      return [1, 0];
    });
    await expect(search('query', { indexPath, embeddingModel, abortSignal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
  });

  it('explains how to recover from missing, malformed, or unsupported index files', async () => {
    const embeddingModel = model(() => [1, 2]);
    const options = { indexPath, embeddingModel };
    await expect(search('query', options)).rejects.toThrow(/not found.*run index/i);

    await writeFile(indexPath, '[');
    await expect(search('query', options)).rejects.toThrow(/valid JSON.*rebuild/i);

    await writeFile(indexPath, '{"version":2}');
    await expect(search('query', options)).rejects.toThrow(/version.*rebuild/i);

    await saveIndex();
    const data = JSON.parse(await readFile(indexPath, 'utf8'));
    data.passages[0].embedding = [1];
    await writeFile(indexPath, JSON.stringify(data));
    await expect(search('query', options)).rejects.toThrow(/incorrect vector dimensions.*rebuild/i);
    expect(embeddingModel.doEmbedCalls).toHaveLength(0);
  });

  it('validates the query and topK before reading the index', async () => {
    await expect(search('   ', { indexPath })).rejects.toThrow(/query must contain text/i);
    for (const topK of [0, -1, 1.5, Infinity]) {
      await expect(search('query', { indexPath, topK })).rejects.toThrow(/positive integer/i);
    }
  });
});
