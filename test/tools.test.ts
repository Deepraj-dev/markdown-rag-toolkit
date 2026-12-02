import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APICallError } from 'ai';
import { MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ask, defineTool, index } from '../src/index.js';
import type { ToolProposal } from '../src/index.js';

type ModelReply = Awaited<ReturnType<MockLanguageModelV4['doGenerate']>>;
let directory: string;
let indexPath: string;
let embeddingModel: MockEmbeddingModelV4;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'markdown-rag-tools-'));
  indexPath = join(directory, 'index.json');
  await writeFile(join(directory, 'runner.md'), '# Atlas\n\nAtlas retries twice.');
  embeddingModel = new MockEmbeddingModelV4({
    doEmbed: async ({ values }) => ({ warnings: [], embeddings: values.map(() => [1, 0]) }),
  });
  await index({ docsDir: directory, indexPath, embeddingModel });
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 8, text: 8, reasoning: undefined },
};

function plan(...content: { toolName: string; toolCallId: string; input: string }[]): ModelReply {
  return {
    content: content.map((call) => ({ type: 'tool-call', ...call })),
    finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
    usage,
    warnings: [],
  };
}

function written(output: unknown = { status: 'insufficient_evidence', claims: [] }): ModelReply {
  return {
    content: [{ type: 'text', text: JSON.stringify(output) }],
    finishReason: { unified: 'stop', raw: 'stop' },
    usage,
    warnings: [],
  };
}

const reschedule = { toolName: 'move_event', toolCallId: 'call_move', input: '{"details":{"eventId":"PLAN","hour":11}}' };

function moveTool(execute = vi.fn()) {
  return defineTool({
    name: 'move_event',
    description: 'Move the event to the requested hour.',
    requiresApproval: true,
    inputSchema: z.strictObject({
      details: z.strictObject({ eventId: z.string().transform((id) => id.toLowerCase()), hour: z.number().int().min(0).max(23) }),
    }),
    execute(input, context) { return execute(input, context); },
  });
}

describe('request-scoped tools', () => {
  it('shows immutable validated arguments before executing the exact approved action', async () => {
    const output = { moved: true };
    const execute = vi.fn(() => output);
    const generationModel = new MockLanguageModelV4({ doGenerate: [plan(reschedule), written()] });
    let approved: ToolProposal | undefined;
    const result = await ask('Move event PLAN to 11.', {
      indexPath, embeddingModel, generationModel,
      tools: [moveTool(execute)],
      approveToolCall(proposal) {
        expect(execute).not.toHaveBeenCalled();
        expect(generationModel.doGenerateCalls).toHaveLength(2);
        expect(Object.isFrozen(proposal)).toBe(true);
        expect(Object.isFrozen(proposal.input)).toBe(true);
        expect(proposal.input).toEqual({ details: { eventId: 'plan', hour: 11 } });
        expect(() => {
          const input = proposal.input as { details: { hour: number } };
          input.details.hour = 12;
        }).toThrow();
        approved = proposal;
        return true;
      },
    });
    expect(result).toMatchObject({
      status: 'tool_results', answer: 'move_event completed.', citations: [],
      toolResults: [{ name: 'move_event', status: 'executed', proposal: approved, output }],
    });
    expect(execute).toHaveBeenCalledExactlyOnceWith(
      approved?.input, expect.objectContaining({ proposalId: approved?.id }),
    );
    expect(generationModel.doGenerateCalls[0].tools).toMatchObject([
      { type: 'function', name: 'move_event', inputSchema: { type: 'object' } },
    ]);
    expect(generationModel.doGenerateCalls[1].tools ?? []).toEqual([]);
    expect(JSON.stringify(generationModel.doGenerateCalls)).not.toContain('moved');
  });

  it.each([
    { status: 'approval_required', approveToolCall: undefined },
    { status: 'denied', approveToolCall: () => false },
  ])('keeps a proposed action unexecuted with status $status', async ({ status, approveToolCall }) => {
    const execute = vi.fn();
    const generationModel = new MockLanguageModelV4({ doGenerate: [plan(reschedule), written()] });
    const result = await ask('Move event PLAN to 11.', {
      indexPath, embeddingModel, generationModel, tools: [moveTool(execute)], approveToolCall,
    });
    expect(result).toMatchObject({
      status: 'tool_results',
      toolResults: [{ status, proposal: { input: { details: { eventId: 'plan', hour: 11 } } } }],
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not execute a tool if approval arrives after cancellation', async () => {
    const execute = vi.fn();
    const controller = new AbortController();
    const approveToolCall = vi.fn(async () => {
      controller.abort();
      return true;
    });
    const generationModel = new MockLanguageModelV4({ doGenerate: [plan(reschedule), written()] });
    await expect(ask('Move event PLAN to 11.', {
      indexPath, embeddingModel, generationModel, tools: [moveTool(execute)], approveToolCall, abortSignal: controller.signal,
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect(approveToolCall).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
  });

  it('rejects schema violations, malformed JSON, and unregistered tools before approval', async () => {
    const execute = vi.fn();
    const approveToolCall = vi.fn(() => true);
    const generationModel = new MockLanguageModelV4({ doGenerate: [plan(
      { ...reschedule, toolCallId: 'bad-value', input: '{"details":{"eventId":"PLAN","hour":25}}' },
      { ...reschedule, toolCallId: 'bad-json', input: '{' },
      { toolName: 'unknown', toolCallId: 'unknown', input: '{}' },
    ), written()] });
    const result = await ask('Move event PLAN to 11.', {
      indexPath, embeddingModel, generationModel, tools: [moveTool(execute)], approveToolCall,
    });
    expect(result).toMatchObject({
      status: 'tool_results',
      toolResults: [{ status: 'invalid_input' }, { status: 'invalid_input' }, { status: 'invalid_input' }],
    });
    expect(approveToolCall).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('executes non-approval tools and preserves a separately cited answer', async () => {
    const approveToolCall = vi.fn(() => false);
    const list = defineTool({
      name: 'list_events', description: 'List the current calendar events.',
      inputSchema: z.strictObject({}), execute: () => [{ id: 'planning' }],
    });
    const generationModel = new MockLanguageModelV4({ doGenerate: [
      plan({ toolName: 'list_events', toolCallId: 'call_list', input: '{}' }),
      written({ status: 'answered', claims: [{
        text: 'Atlas retries twice.', citations: [{ sourceId: 'S1', quote: 'Atlas retries twice.' }],
      }] }),
    ] });
    const result = await ask('List events and tell me how many times Atlas retries.', {
      indexPath, embeddingModel, generationModel, tools: [list], approveToolCall,
    });
    expect(result).toMatchObject({
      status: 'answered', answer: 'Atlas retries twice. [1]\n\nlist_events completed.',
      citations: [{ quote: 'Atlas retries twice.' }],
      toolResults: [{ status: 'executed', output: [{ id: 'planning' }] }],
    });
    expect(approveToolCall).not.toHaveBeenCalled();
  });

  it('stops before retrieval when the model is known to lack tool calling', async () => {
    const execute = vi.fn();
    const approveToolCall = vi.fn(() => true);
    const calls = embeddingModel.doEmbedCalls.length;
    const result = await ask('Move event PLAN to 11.', {
      indexPath, embeddingModel, generation: { provider: 'openai', model: 'gpt-3.5-turbo-instruct' },
      tools: [moveTool(execute)], approveToolCall,
    });
    expect(result).toMatchObject({
      code: 'UNSUPPORTED_MODEL_CAPABILITY', capability: 'tool_calling',
      suggestedFix: expect.stringContaining('retry without tools'),
    });
    expect(embeddingModel.doEmbedCalls).toHaveLength(calls);
    expect(approveToolCall).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('returns the capability failure when the adapter explicitly drops tool calling', async () => {
    const execute = vi.fn();
    const approveToolCall = vi.fn(() => true);
    const generationModel = new MockLanguageModelV4({
      doGenerate: { ...written(), warnings: [{ type: 'unsupported', feature: 'toolCalling' }] },
    });
    const result = await ask('Move event PLAN to 11.', {
      indexPath, embeddingModel, generationModel, tools: [moveTool(execute)], approveToolCall,
    });
    expect(result).toMatchObject({ code: 'UNSUPPORTED_MODEL_CAPABILITY', capability: 'tool_calling' });
    expect(generationModel.doGenerateCalls).toHaveLength(1);
    expect(approveToolCall).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    { capability: 'tool_calling', message: 'This model does not support function calling.' },
    { capability: 'structured_output', message: 'response_format json_schema is not supported.' },
  ])('executes nothing after an explicit $capability rejection', async ({ capability, message }) => {
    const approveToolCall = vi.fn(() => true);
    const execute = vi.fn();
    const generationModel = new MockLanguageModelV4({
      provider: 'openai-compatible.chat', modelId: 'unknown',
      doGenerate: async ({ tools }) => {
        if (capability === 'structured_output' && tools?.length) return plan(reschedule);
        throw new APICallError({
          message, url: 'https://provider.example/v1', statusCode: 400,
          requestBodyValues: {}, isRetryable: false,
        });
      },
    });
    const result = await ask('Move event PLAN to 11.', {
      indexPath, embeddingModel, generationModel, tools: [moveTool(execute)], approveToolCall,
    });
    expect(result).toMatchObject({ code: 'UNSUPPORTED_MODEL_CAPABILITY', capability, model: 'unknown' });
    expect(approveToolCall).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
});
