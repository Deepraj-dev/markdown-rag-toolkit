import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APICallError } from 'ai';
import { MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRagClient, RagClientError, resolveCitations } from '../src/client.js';
import { index } from '../src/index.js';
import { createRagRoute } from '../src/next.js';

const endpoint = 'https://example.test/api/rag';
let directory: string;
let indexPath: string;
let embeddingModel: MockEmbeddingModelV4;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'mdrag-http-'));
  indexPath = join(directory, 'index.json');
  await writeFile(join(directory, 'runner.md'), '## Retries\nThe runner retries twice.\n\n## Runtime\nJobs time out after 15 minutes.');
  embeddingModel = new MockEmbeddingModelV4({
    doEmbed: async ({ values }) => ({
      warnings: [], embeddings: values.map((text) => /retr(?:ies|y)/i.test(text) ? [1, 0] : [0, 1]),
    }),
  });
  await index({ docsDir: directory, indexPath, embeddingModel });
});

afterEach(() => rm(directory, { recursive: true, force: true }));

function clientFor(handler: (request: Request) => Promise<Response>) {
  const fetch = vi.fn<typeof globalThis.fetch>((input, options) => handler(new Request(input, options)));
  return { client: createRagClient({ endpoint, fetch }), fetch };
}

function generation(shouldAnswer: boolean) {
  const output = shouldAnswer
    ? { status: 'answered', claims: [{ text: 'The runner retries twice.', citations: [{ sourceId: 'S1', quote: 'The runner retries twice.' }] }] }
    : { status: 'insufficient_evidence', claims: [] };
  return new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: 'text', text: JSON.stringify(output) }],
      warnings: [],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 8, text: 8, reasoning: undefined },
      },
    },
  });
}

it('searches without generation and returns cited answers through the same endpoint', async () => {
  const generationModel = generation(true);
  const { client } = clientFor(createRagRoute({ indexPath, embeddingModel, generationModel, topK: 1 }));
  expect(await client.search('retry')).toEqual([expect.objectContaining({ score: 1, headingPath: ['Retries'] })]);
  expect(generationModel.doGenerateCalls).toHaveLength(0);
  const result = await client.ask('  How many retries? ', { topK: 2 });
  expect(result).toMatchObject({ status: 'answered', answer: 'The runner retries twice. [1]' });
  expect(resolveCitations(result)).toEqual([{
    citation: expect.objectContaining({ path: 'runner.md', startLine: 2, endLine: 2 }),
    passage: expect.objectContaining({ startLine: 1, text: '## Retries\nThe runner retries twice.' }),
  }]);
  if (result.status !== 'error') {
    expect(result.passages).toHaveLength(2);
    expect(result.passages[0]).not.toHaveProperty('embedding');
  }
});

it('preserves insufficient evidence and typed provider capability failures', async () => {
  const ready = createRagRoute({ indexPath, embeddingModel, generationModel: generation(false) });
  expect(await clientFor(ready).client.ask('What region do you use?')).toMatchObject({ status: 'insufficient_evidence' });
  const unsupported = createRagRoute({ generation: { provider: 'openai', model: 'gpt-4-turbo' }, indexPath, embeddingModel });
  const result = await clientFor(unsupported).client.ask('How many retries?');
  expect(result).toMatchObject({ status: 'error', code: 'UNSUPPORTED_MODEL_CAPABILITY', capability: 'structured_output' });
  expect(result).not.toHaveProperty('stack');
});

it.each([
  { body: '{', type: 'application/json', status: 400, code: 'INVALID_REQUEST' },
  { body: '{"operation":"ask","query":"q","topK":21}', type: 'application/json', status: 400, code: 'INVALID_REQUEST' },
  { body: '{"operation":"ask","query":"q","indexPath":"private.json","apiKey":"private"}', type: 'application/json', status: 400, code: 'INVALID_REQUEST' },
  { body: '{"operation":"search","query":"q","tools":[]}', type: 'application/json', status: 400, code: 'INVALID_REQUEST' },
  { body: '{"operation":"ask","query":"q"}', type: 'text/plain', status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' },
  { body: 'x'.repeat(17 * 1024), type: 'application/json', status: 413, code: 'PAYLOAD_TOO_LARGE' },
])('rejects invalid requests with $status/$code before calling a provider', async ({ body, type, status, code }) => {
  const previousCalls = embeddingModel.doEmbedCalls.length;
  const route = createRagRoute({ indexPath, embeddingModel });
  const response = await route(new Request(endpoint, { method: 'POST', headers: { 'Content-Type': type }, body }));
  expect(response.status).toBe(status);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toMatchObject({ code });
  expect(embeddingModel.doEmbedCalls).toHaveLength(previousCalls);
});

it.each([[401, 'PROVIDER_AUTHENTICATION', 502], [429, 'PROVIDER_RATE_LIMIT', 429], [undefined, 'PROVIDER_UNAVAILABLE', 502]])(
  'sanitizes provider failures (%s)', async (statusCode, code, status) => {
    embeddingModel.doEmbed = async () => {
      throw new APICallError({ url: 'https://provider.test/private-url', message: 'private provider error', statusCode, requestBodyValues: {}, isRetryable: false });
    };
    const { client } = clientFor(createRagRoute({ indexPath, embeddingModel }));
    const rejected = client.search('retry');
    await expect(rejected).rejects.toMatchObject({ name: 'RagClientError', code, status });
    await expect(rejected).rejects.not.toThrow(/private/);
  },
);

it('keeps index paths out of error responses', async () => {
  const { client } = clientFor(createRagRoute({ indexPath: join(directory, 'private.json'), embeddingModel }));
  const rejected = client.search('Retries');
  await expect(rejected).rejects.toMatchObject({ code: 'INTERNAL_ERROR', status: 500 });
  await expect(rejected).rejects.not.toThrow(/private.json/);
});

it('cancels a pending upload before contacting a provider', async () => {
  const controller = new AbortController();
  const started = Promise.withResolvers<void>();
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({ pull: () => { started.resolve(); }, cancel });
  const route = createRagRoute({ indexPath, embeddingModel });
  const previousCalls = embeddingModel.doEmbedCalls.length;
  const response = route(new Request(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal, duplex: 'half',
  }));
  await started.promise;
  controller.abort();
  const cancelled = await response;
  expect(cancelled.status).toBe(408);
  expect(await cancelled.json()).toMatchObject({ code: 'REQUEST_CANCELLED' });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(embeddingModel.doEmbedCalls).toHaveLength(previousCalls);
});

it('returns cancellation when an aborted request finishes at the provider', async () => {
  const started = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  const controller = new AbortController();
  embeddingModel.doEmbed = async () => {
    started.resolve();
    await finished.promise;
    return { warnings: [], embeddings: [[1, 0]] };
  };
  const route = createRagRoute({ indexPath, embeddingModel });
  const response = route(new Request(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation: 'search', query: 'retry' }), signal: controller.signal,
  }));
  await started.promise;
  controller.abort();
  finished.resolve();
  const cancelled = await response;
  expect(cancelled.status).toBe(408);
  expect(await cancelled.json()).toMatchObject({ code: 'REQUEST_CANCELLED' });
});

it('distinguishes invalid responses, network errors, and caller cancellation', async () => {
  const malformed = createRagClient({ fetch: async () => Response.json([{ id: 'missing-content' }]) });
  await expect(malformed.search('query')).rejects.toBeInstanceOf(RagClientError);
  await expect(malformed.search('query')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  const offline = createRagClient({ fetch: async () => { throw new TypeError('offline'); } });
  await expect(offline.ask('query')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  const controller = new AbortController();
  controller.abort();
  await expect(offline.ask('query', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
});
