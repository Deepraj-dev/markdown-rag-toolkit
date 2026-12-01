import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APICallError } from 'ai';
import { MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ask, index, isUnsupportedModelCapability, search } from '../src/index.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
let directory: string;
let indexPath: string;

function model() {
  return new MockEmbeddingModelV4({
    doEmbed: async ({ values }) => ({ warnings: [], embeddings: values.map(() => [1, 0]) }),
  });
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'markdown-rag-models-'));
  indexPath = join(directory, 'index.json');
  await writeFile(join(directory, 'manual.md'), '# Atlas\n\nAtlas retries twice.');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(directory, { recursive: true, force: true });
});

function providerError(statusCode: number | undefined, message: string) {
  return new APICallError({
    message, statusCode, url: 'https://provider.example/v1', requestBodyValues: {}, isRetryable: false,
  });
}

function rejectingModel(error: Error) {
  return new MockLanguageModelV4({
    provider: 'openai-compatible.chat',
    modelId: 'unknown',
    doGenerate: async () => { throw error; },
  });
}

describe('provider capability failures', () => {
  it('returns a typed preflight failure without embedding or loading the index', async () => {
    const embeddingModel = model();
    const result = await ask('How often?', {
      generation: { provider: 'openai', model: 'gpt-4-turbo' }, embeddingModel, indexPath,
    });
    expect(result).toMatchObject({
      status: 'error', code: 'UNSUPPORTED_MODEL_CAPABILITY', provider: 'openai', model: 'gpt-4-turbo',
      capability: 'structured_output', suggestedFix: expect.stringContaining('MDRAG_GENERATION_MODEL'),
    });
    expect(embeddingModel.doEmbedCalls).toHaveLength(0);
    expect(JSON.parse(JSON.stringify(result))).not.toHaveProperty('stack');

    const embedding = { provider: 'anthropic', model: 'claude-sonnet-4-6' } as const;
    expect(await index({ docsDir: directory, indexPath, embedding })).toMatchObject({
      code: 'UNSUPPORTED_MODEL_CAPABILITY', capability: 'embeddings', provider: 'anthropic',
    });
    expect(await search('How often?', { indexPath, embedding })).toMatchObject({
      code: 'UNSUPPORTED_MODEL_CAPABILITY', capability: 'embeddings',
    });
  });

  it('returns the same typed failure when a provider explicitly rejects structured output', async () => {
    const embeddingModel = model();
    await index({ docsDir: directory, indexPath, embeddingModel });
    const generationModel = rejectingModel(providerError(400, 'response_format json_schema is not supported by this model.'));
    const result = await ask('How often?', { embeddingModel, generationModel, indexPath });
    expect(result).toMatchObject({
      code: 'UNSUPPORTED_MODEL_CAPABILITY', provider: 'openai-compatible', model: 'unknown', capability: 'structured_output',
    });
    expect(generationModel.doGenerateCalls).toHaveLength(1);
  });

  it('recognizes an explicit embedding rejection without replacing the index', async () => {
    const embeddingModel = model();
    await index({ docsDir: directory, indexPath, embeddingModel });
    const previous = await readFile(indexPath, 'utf8');
    embeddingModel.doEmbed = async () => { throw providerError(422, 'This model does not support embeddings.'); };
    const failure = { code: 'UNSUPPORTED_MODEL_CAPABILITY', capability: 'embeddings' };
    expect(await index({ docsDir: directory, indexPath, embeddingModel })).toMatchObject(failure);
    expect(await search('How often?', { indexPath, embeddingModel })).toMatchObject(failure);
    expect(await readFile(indexPath, 'utf8')).toBe(previous);
  });

  it.each([401, 403, 429, undefined, 500, 404])('keeps unrelated provider failures distinct (%s)', async (statusCode) => {
    const embeddingModel = model();
    await index({ docsDir: directory, indexPath, embeddingModel });
    const error = providerError(statusCode, statusCode === 404 ? 'model not found' : 'response_format is unsupported');
    const generationModel = rejectingModel(error);
    await expect(ask('How often?', { embeddingModel, generationModel, indexPath })).rejects.toBe(error);
  });

  it('keeps using the same index when the generation model changes', async () => {
    const embeddingModel = model();
    await index({ docsDir: directory, indexPath, embeddingModel });
    const stored = await readFile(indexPath, 'utf8');
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant',
        content: JSON.stringify({ status: 'insufficient_evidence', claims: [] }),
      } }],
    }));
    vi.stubGlobal('fetch', fetch);
    for (const id of ['gpt-4.1-mini', 'gpt-4.1']) {
      vi.stubEnv('MDRAG_GENERATION_MODEL', id);
      expect(await ask('Where is it hosted?', { indexPath, embeddingModel })).toMatchObject({ status: 'insufficient_evidence' });
    }
    expect(fetch.mock.calls.map(([, init]) => JSON.parse(init.body as string).model)).toEqual(['gpt-4.1-mini', 'gpt-4.1']);
    expect(await readFile(indexPath, 'utf8')).toBe(stored);
  });

  it('exits nonzero with an actionable CLI message and reserves the stack for --debug', () => {
    const env = { ...process.env, MDRAG_GENERATION_PROVIDER: 'openai', MDRAG_GENERATION_MODEL: 'text-embedding-3-small' };
    const run = (...args: string[]) => spawnSync(process.execPath, [cli, 'ask', 'A question?', ...args], { env, encoding: 'utf8' });
    const plain = run();
    expect(plain.status).toBe(1);
    expect(plain.stdout).toBe('');
    expect(plain.stderr).toMatch(/does not support structured output.*MDRAG_GENERATION_MODEL/);
    expect(plain.stderr).not.toContain('at checkCapability');
    const debug = run('--debug');
    expect(debug.status).toBe(1);
    expect(debug.stderr).toContain('at checkCapability');
  });

  it('explains a provider rejection through the CLI', async () => {
    const embeddingModel = model();
    const built = await index({ docsDir: directory, indexPath, embeddingModel });
    if (isUnsupportedModelCapability(built)) throw new Error(built.message);
    const content = await readFile(indexPath, 'utf8');
    const stored = JSON.parse(content);
    stored.embedding = { provider: 'openai.embedding', model: 'text-embedding-3-small', dimensions: 2 };
    await writeFile(indexPath, JSON.stringify(stored));
    const mock = `globalThis.fetch = async (url) => url.endsWith('/embeddings')
      ? Response.json({ data: [{ index: 0, embedding: [1, 0] }] })
      : Response.json({ error: { message: 'response_format json_schema is not supported by this model.' } }, { status: 400 });`;
    const env = {
      ...process.env, OPENAI_API_KEY: 'test-key',
      MDRAG_EMBEDDING_PROVIDER: 'openai', MDRAG_EMBEDDING_MODEL: 'text-embedding-3-small',
      MDRAG_GENERATION_PROVIDER: 'openai', MDRAG_GENERATION_MODEL: 'unknown-model',
    };
    const run = spawnSync(process.execPath, [
      '--import', 'data:text/javascript,' + encodeURIComponent(mock), cli, 'ask', 'A question?', '--index-path', indexPath,
    ], { env, encoding: 'utf8', timeout: 5000 });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/openai\/unknown-model does not support structured output.*MDRAG_GENERATION_MODEL/);
    expect(run.stdout).toBe('');
  });
});
