import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ask, index } from '../src/index.js';

let workingDir: string;
let indexPath: string;
let embeddingModel: MockEmbeddingModelV4;

beforeEach(async () => {
  workingDir = await mkdtemp(join(tmpdir(), 'markdown-rag-ask-'));
  indexPath = join(workingDir, 'index.json');
  await writeFile(join(workingDir, 'runner.md'),
    '# Runner\r\n\r\n## Retries\r\nThe runner retries twice.\r\nIt waits 30 seconds.\r\n\r\n## Limits\r\nJobs time out after 15 minutes.');
  embeddingModel = new MockEmbeddingModelV4({
    doEmbed: async ({ values }) => ({
      warnings: [],
      embeddings: values.map((text) => text.startsWith('## Retries') || text.endsWith('?') ? [1, 0] : [0, 1]),
    }),
  });
  await index({ docsDir: workingDir, indexPath, embeddingModel });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(workingDir, { recursive: true, force: true });
});

const evidence = { sourceId: 'S1', quote: 'The runner retries twice.\r\nIt waits 30 seconds.' };
const supportedClaim = { text: 'The runner retries twice.', citations: [evidence] };

function model(output: unknown) {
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

describe('ask', () => {
  it('rejects a blank question before trying model configuration or retrieval', async () => {
    const generate = model({ status: 'insufficient_evidence', claims: [] });
    const before = embeddingModel.doEmbedCalls.length;
    await expect(ask(' \n ', { generationModel: generate, embeddingModel, indexPath })).rejects.toThrow('Question must contain text.');
    await expect(ask('\t', { generation: { provider: 'openai', model: 'gpt-4-turbo' }, indexPath })).rejects.toThrow('Question must contain text.');
    expect(generate.doGenerateCalls).toHaveLength(0);
    expect(embeddingModel.doEmbedCalls).toHaveLength(before);
  });

  it('discards an answer when generation completes after cancellation', async () => {
    const controller = new AbortController();
    const output = model({ status: 'answered', claims: [supportedClaim] });
    const generate = output.doGenerate.bind(output);
    output.doGenerate = async (options) => {
      const result = await generate(options);
      controller.abort();
      return result;
    };
    await expect(ask('How often?', { indexPath, embeddingModel, generationModel: output, abortSignal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
  });
  it('uses exact retrieved passages, labels valid evidence, and resolves quote line ranges', async () => {
    const generationModel = model({
      status: 'answered',
      claims: [
        { ...supportedClaim, citations: [evidence, evidence] },
        { text: 'It waits 30 seconds.', citations: [evidence] },
      ],
    });
    const question = 'How does the runner retry?';
    const result = await ask(question, { indexPath, embeddingModel, generationModel, topK: 2 });

    if (result.status === 'error') throw new Error(result.message);
    expect(result.status).toBe('answered');
    expect(result.answer).toBe('The runner retries twice. [1]\n\nIt waits 30 seconds. [1]');
    expect(result.passages).toHaveLength(2);
    expect(result.passages[0]).toMatchObject({ sourceId: 'S1', path: 'runner.md', startLine: 3, endLine: 5 });
    expect(result.citations).toEqual([{
      number: 1, sourceId: 'S1', passageId: result.passages[0].id, path: 'runner.md',
      headingPath: ['Runner', 'Retries'], startLine: 4, endLine: 5, quote: evidence.quote,
    }]);

    const [{ prompt }] = generationModel.doGenerateCalls;
    const message = prompt.find(({ role }) => role === 'user');
    const part = Array.isArray(message?.content) ? message.content[0] : undefined;
    expect(part).toMatchObject({ type: 'text' });
    if (part?.type !== 'text') throw new Error('Expected a text prompt.');
    expect(JSON.parse(part.text)).toEqual({ question, passages: result.passages });
    expect(result.passages[0]).not.toHaveProperty('embedding');
  });

  it('returns a stable fallback and keeps the sent passages when the model abstains', async () => {
    const generationModel = model({ status: 'insufficient_evidence', claims: [] });
    const result = await ask('What region hosts the backups?', { indexPath, embeddingModel, generationModel });
    expect(result).toMatchObject({
      status: 'insufficient_evidence', reason: 'model_abstained',
      answer: expect.stringContaining('enough evidence'), citations: [],
    });
    if (result.status === 'error') throw new Error(result.message);
    expect(result.passages).toHaveLength(3);
  });

  it.each([
    { name: 'unsent source ID', claim: { ...supportedClaim, citations: [{ ...evidence, sourceId: 'S3' }] } },
    { name: 'invented quote', claim: { ...supportedClaim, citations: [{ ...evidence, quote: 'The runner retries ten times.' }] } },
    { name: 'missing citation', claim: { ...supportedClaim, citations: [] } },
    { name: 'invented inline reference', claim: { ...supportedClaim, text: 'The runner retries twice. [99]' } },
  ])('withholds an answer with an $name', async ({ claim }) => {
    const generationModel = model({ status: 'answered', claims: [supportedClaim, claim] });
    const result = await ask('How does the runner retry?', { indexPath, embeddingModel, generationModel, topK: 1 });
    expect(result).toMatchObject({ status: 'insufficient_evidence', reason: 'unverified_citations', citations: [] });
    if (result.status === 'error') throw new Error(result.message);
    expect(result.answer).not.toContain('[1]');
    expect(result.passages).toHaveLength(1);
  });

  it('requests structured output from the default OpenAI generation adapter', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
      choices: [{
        index: 0,
        message: { role: 'assistant', content: JSON.stringify({ status: 'answered', claims: [supportedClaim] }) },
        finish_reason: 'stop',
      }],
      usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
    }));
    vi.stubGlobal('fetch', fetch);

    const result = await ask('How does the runner retry?', { indexPath, embeddingModel, topK: 1 });
    expect(result.status).toBe('answered');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, { body, headers }] = fetch.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(new Headers(headers).get('authorization')).toBe('Bearer test-key');
    expect(JSON.parse(body as string)).toMatchObject({
      model: 'gpt-4.1-mini', response_format: { type: 'json_schema' },
    });
  });
});
