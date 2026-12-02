import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { evaluate, index } from '../src/index.js';
import type { EvaluationCase } from '../src/index.js';

let workingDir: string;
let indexPath: string;
let embeddingModel: MockEmbeddingModelV4;

const cases: readonly EvaluationCase[] = [
  {
    id: 'retry',
    question: 'How often does Atlas retry?',
    expectedSources: [{ path: 'runner.md', headingPath: ['Retries'] }],
    expectedFacts: ['Two retries', 'Wait 30 seconds'],
  },
  {
    id: 'logs',
    question: 'How long are logs retained?',
    expectedSources: [{ path: 'storage.md', headingPath: ['Logs'] }],
    expectedFacts: ['Logs expire after 30 days'],
  },
  {
    id: 'region',
    question: 'Which region stores backups?',
    expectedSources: [],
    expectedFacts: [],
    unanswerable: true,
  },
];

function vector(text: string) {
  if (text.startsWith('## Artifacts') || text === cases[1].question) return [0, -1];
  if (text.startsWith('## Logs')) return [0, 1];
  return [1, 0];
}

function model(id: string, outputs: readonly unknown[]) {
  return new MockLanguageModelV4({
    provider: 'test', modelId: id,
    doGenerate: outputs.map((output) => ({
      content: [{ type: 'text', text: JSON.stringify(output) }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 8, text: 8, reasoning: undefined },
      },
      warnings: [],
    })),
  });
}

function written(text: string, quote: string, sourceId = 'S1') {
  return { status: 'answered', claims: [{ text, citations: [{ sourceId, quote }] }] };
}

beforeEach(async () => {
  workingDir = await mkdtemp(join(tmpdir(), 'markdown-rag-eval-'));
  indexPath = join(workingDir, 'index.json');
  await writeFile(join(workingDir, 'runner.md'), '## Retries\nAtlas retries twice, with a 30-second wait.');
  await writeFile(join(workingDir, 'storage.md'), '## Artifacts\nLogs expire after 30 days.\n\n## Logs\nLogs are retained for 30 days.');
  embeddingModel = new MockEmbeddingModelV4({
    maxEmbeddingsPerCall: null,
    doEmbed: async ({ values }) => ({ warnings: [], embeddings: values.map(vector) }),
  });
  await index({ docsDir: workingDir, indexPath, embeddingModel });
});

afterEach(async () => {
  await rm(workingDir, { recursive: true, force: true });
});

describe('evaluate', () => {
  it('reports null retrieval metrics for datasets with only unanswerable questions', async () => {
    const result = await evaluate([cases[2]], { indexPath, embeddingModel, retrievalOnly: true });
    expect(result).toMatchObject({
      status: 'evaluated',
      retrieval: { caseCount: 0, recallAtK: null, hitRateAtK: null, mrrAtK: null },
      answer: null,
      cases: [{ unanswerable: true, retrieval: { recall: null, reciprocalRank: null } }],
    });
  });
  it('separates retrieval misses from correct answers and reports abstention and fact coverage', async () => {
    const generationModel = model('candidate', [
      written('Atlas tries twice after 5 seconds.', 'Atlas retries twice'),
      written('Logs expire after 30 days.', 'Logs expire after 30 days.'),
      { status: 'insufficient_evidence', claims: [] },
    ]);
    const judgeModel = model('judge', [
      { facts: [{ id: 2, status: 'contradicted' }, { id: 1, status: 'present' }] },
      { facts: [{ id: 1, status: 'present' }] },
    ]);
    const report = await evaluate(cases, { indexPath, embeddingModel, generationModel, judgeModel, topK: 2 });
    if (report.status === 'error') throw new Error(report.message);

    expect(report.settings).toMatchObject({
      topK: 2, chunking: { maxPassageChars: 4000 },
      generation: { provider: 'test', model: 'candidate' }, judge: { provider: 'test', model: 'judge' },
    });
    expect(report.retrieval).toEqual({ caseCount: 2, recallAtK: 0.5, hitRateAtK: 0.5, mrrAtK: 0.5 });
    expect(report.answer).toEqual({
      caseCount: 3, passRate: 2 / 3, factCoverage: 2 / 3, abstentionAccuracy: 1, citationRecall: 0.5,
    });
    expect(report.cases[0].answer?.factJudgments).toEqual([
      { fact: 'Two retries', status: 'present' },
      { fact: 'Wait 30 seconds', status: 'contradicted' },
    ]);
    expect(report.cases[1]).toMatchObject({
      retrieval: {
        retrieved: [{ rank: 1, path: 'storage.md', headingPath: ['Artifacts'] }, { rank: 2, path: 'runner.md' }],
        matchedSources: [], missingSources: cases[1].expectedSources, recall: 0,
      },
      answer: { passed: true, citationRecall: 0 },
    });
    expect(report.cases[2]).toMatchObject({
      retrieval: { recall: null, reciprocalRank: null },
      answer: { passed: true, reason: 'model_abstained', factJudgments: [] },
    });
    expect(embeddingModel.doEmbedCalls.slice(1).map(({ values }) => values)).toEqual(cases.map(({ question }) => [question]));
    expect(generationModel.doGenerateCalls).toHaveLength(3);
    expect(judgeModel.doGenerateCalls).toHaveLength(2);
    expect(JSON.stringify(judgeModel.doGenerateCalls)).not.toContain('## Artifacts');
  });

  it('runs retrieval-only without generation and uses one saved index snapshot', async () => {
    const initial = await evaluate(cases, { indexPath, embeddingModel, retrievalOnly: true, topK: 3 });
    if (initial.status === 'error') throw new Error(initial.message);
    embeddingModel.doEmbed = async ({ values }) => {
      await writeFile(indexPath, 'changed during evaluation');
      return { warnings: [], embeddings: values.map(vector) };
    };

    const report = await evaluate(cases, {
      indexPath, embeddingModel, retrievalOnly: true, topK: 3,
      generation: { provider: 'openai', model: 'text-embedding-3-small' },
    });
    expect(report).toEqual(initial);
    expect(initial.retrieval).toEqual({ caseCount: 2, recallAtK: 1, hitRateAtK: 1, mrrAtK: 2 / 3 });
    expect(initial.cases[1].retrieval.matchedSources).toEqual([
      { path: 'storage.md', headingPath: ['Logs'], firstRank: 3 },
    ]);
    expect(initial.answer).toBeNull();
    expect(initial.settings).not.toHaveProperty('generation');
  });

  it('counts duplicate chunks once when a smaller chunk size fills the top results', async () => {
    const variantPath = join(workingDir, 'smaller.json');
    await index({ docsDir: workingDir, indexPath: variantPath, embeddingModel, maxPassageChars: 12 });
    const test = { ...cases[0], expectedSources: [...cases[0].expectedSources, ...cases[1].expectedSources] };
    const options = { embeddingModel, retrievalOnly: true, topK: 3 } as const;
    const baseline = await evaluate([test], { ...options, indexPath });
    const variant = await evaluate([test], { ...options, indexPath: variantPath });
    if (baseline.status === 'error') throw new Error(baseline.message);
    if (variant.status === 'error') throw new Error(variant.message);
    expect(variant.datasetId).toBe(baseline.datasetId);
    expect(variant.settings.chunking.maxPassageChars).toBe(12);
    expect(baseline.retrieval.recallAtK).toBe(1);
    expect(variant.retrieval.recallAtK).toBe(0.5);
    expect(variant.cases[0].retrieval.retrieved.map(({ headingPath }) => headingPath)).toEqual([
      ['Retries'], ['Retries'], ['Retries'],
    ]);
  });

  it('flags invalid citations separately from deliberate abstention', async () => {
    const generationModel = model('candidate', [written('Backups are in Ohio.', 'Backups are in Ohio.')]);
    const judgeModel = model('judge', []);
    const report = await evaluate([cases[2]], { indexPath, embeddingModel, generationModel, judgeModel });
    if (report.status === 'error') throw new Error(report.message);
    expect(report.retrieval).toEqual({ caseCount: 0, recallAtK: null, hitRateAtK: null, mrrAtK: null });
    expect(report.cases[0].answer).toMatchObject({ passed: false, reason: 'unverified_citations' });
    expect(report.answer).toMatchObject({ passRate: 0, abstentionAccuracy: 0, factCoverage: null });
    expect(judgeModel.doGenerateCalls).toHaveLength(0);
  });

  it('rejects malformed datasets and incomplete judge verdicts', async () => {
    await expect(evaluate([cases[0], cases[0]], { indexPath, embeddingModel, retrievalOnly: true }))
      .rejects.toThrow(/case IDs must be unique/i);
    await expect(evaluate([{ ...cases[2], expectedFacts: ['unexpected'] }], { indexPath, embeddingModel }))
      .rejects.toThrow(/unanswerable cases need both lists empty/i);
    const generationModel = model('candidate', [written('Atlas retries twice.', 'Atlas retries twice')]);
    const judgeModel = model('judge', [{ facts: [{ id: 1, status: 'present' }, { id: 1, status: 'present' }] }]);
    await expect(evaluate([cases[0]], { indexPath, embeddingModel, generationModel, judgeModel }))
      .rejects.toThrow(/missing, duplicate, or unknown fact IDs.*retry/i);
  });

  it('returns a typed failure when the judge lacks structured output', async () => {
    const report = await evaluate(cases, {
      indexPath, embeddingModel, generationModel: model('candidate', []),
      judge: { provider: 'openai', model: 'gpt-4-turbo' },
    });
    expect(report).toMatchObject({
      code: 'UNSUPPORTED_MODEL_CAPABILITY', provider: 'openai', model: 'gpt-4-turbo', capability: 'structured_output',
    });
    expect(embeddingModel.doEmbedCalls).toHaveLength(1);
  });
});
