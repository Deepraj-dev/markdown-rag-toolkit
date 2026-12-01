import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ask, index, search } from '../src/index.js';

let docsDir: string;
let indexPath: string;
const quote = 'Atlas retries twice.';
const answer = {
  status: 'answered',
  claims: [{ text: quote, citations: [{ sourceId: 'S1', quote }] }],
};

beforeEach(async () => {
  docsDir = await mkdtemp(join(tmpdir(), 'markdown-rag-providers-'));
  indexPath = join(docsDir, 'index.json');
  await writeFile(join(docsDir, 'runner.md'), '# Atlas\n\n' + quote);
  vi.stubEnv('OPENAI_API_KEY', 'openai-fixture');
  vi.stubEnv('ANTHROPIC_API_KEY', 'anthropic-fixture');
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'google-fixture');
  vi.stubEnv('OPENAI_BASE_URL', '');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(docsDir, { recursive: true, force: true });
});

function chatReply() {
  return Response.json({
    choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(answer) }, finish_reason: 'stop' }],
  });
}

describe('provider adapters', () => {
  it('switches from OpenAI to Anthropic and Google generation over the same Google embedding index', async () => {
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      if (url.includes('generativelanguage.googleapis.com')) {
        expect(headers.get('x-goog-api-key')).toBe('google-fixture');
        if (url.endsWith(':embedContent')) return Response.json({ embedding: { values: [1, 0] } });
        expect(url).toContain('/models/gemini-2.5-flash:generateContent');
        return Response.json({
          candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(answer) }] }, finishReason: 'STOP' }],
        });
      }
      if (url.endsWith('/messages')) {
        expect(headers.get('x-api-key')).toBe('anthropic-fixture');
        const payload = JSON.parse(init.body as string);
        const tool = payload.tools?.[0]?.name;
        return Response.json({
          type: 'message',
          content: tool
            ? [{ type: 'tool_use', name: tool, id: 'fixture-tool', input: answer }]
            : [{ type: 'text', text: JSON.stringify(answer) }],
          stop_reason: tool ? 'tool_use' : 'end_turn',
          usage: { input_tokens: 10, output_tokens: 10 },
        });
      }
      expect(url).toBe('https://api.openai.com/v1/chat/completions');
      expect(headers.get('authorization')).toBe('Bearer openai-fixture');
      return chatReply();
    });
    vi.stubGlobal('fetch', fetch);
    const embedding = { provider: 'google', model: 'gemini-embedding-001' } as const;
    expect(await index({ docsDir, indexPath, embedding })).toMatchObject({
      passageCount: 1, embedding: { model: 'gemini-embedding-001', dimensions: 2 },
    });
    const stored = await readFile(indexPath, 'utf8');
    for (const generation of [
      { provider: 'openai', model: 'gpt-4.1-mini' },
      { provider: 'anthropic', model: 'claude-sonnet-4-6' },
      { provider: 'google', model: 'gemini-2.5-flash' },
    ] as const) {
      expect(await ask('What does Atlas do?', { indexPath, embedding, generation })).toMatchObject({
        status: 'answered', answer: quote + ' [1]',
      });
    }
    expect(await readFile(indexPath, 'utf8')).toBe(stored);
    expect(fetch).toHaveBeenCalledTimes(7);
  });

  it('uses independent compatible URLs and credentials and rejects a changed embedding endpoint', async () => {
    vi.stubEnv('MDRAG_EMBEDDING_API_KEY', 'embedding-fixture');
    vi.stubEnv('MDRAG_GENERATION_API_KEY', 'generation-fixture');
    const embedUrl = 'https://embeddings.example/v1';
    const generationUrl = 'https://generation.example/v1';
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      if (url === embedUrl + '/embeddings') {
        expect(headers.get('authorization')).toBe('Bearer embedding-fixture');
        return Response.json({ data: [{ index: 0, embedding: [1, 0] }] });
      }
      expect(url).toBe(generationUrl + '/chat/completions');
      expect(headers.get('authorization')).toBe('Bearer generation-fixture');
      expect(JSON.parse(init.body as string).response_format.type).toBe('json_schema');
      return chatReply();
    });
    vi.stubGlobal('fetch', fetch);
    const embedding = { provider: 'openai-compatible', model: 'embed-fixture', baseURL: embedUrl } as const;
    const generation = { provider: 'openai-compatible', model: 'chat-fixture', baseURL: generationUrl } as const;
    expect(await index({ docsDir, indexPath, embedding })).toMatchObject({
      embedding: { model: 'embed-fixture', dimensions: 2, endpointId: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
    expect(await ask('What does Atlas do?', { indexPath, embedding, generation })).toMatchObject({
      status: 'answered', answer: quote + ' [1]',
    });
    await expect(search('query', {
      indexPath, embedding: { ...embedding, baseURL: 'https://other.example/v1' },
    })).rejects.toThrow(/different embedding endpoint.*rebuild/i);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(await readFile(indexPath, 'utf8')).not.toContain(embedUrl);
  });
});
