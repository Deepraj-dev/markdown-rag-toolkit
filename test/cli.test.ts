import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EvaluationCase } from '../src/index.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const example = fileURLToPath(new URL('../examples/evaluate-docs.mjs', import.meta.url));
const mock = fileURLToPath(new URL('./fixtures/openai-cli.mjs', import.meta.url));
let directory: string;

const question = 'How often does Atlas retry?';
const cases: readonly EvaluationCase[] = [
  {
    id: 'retry', question,
    expectedSources: [{ path: 'runner.md', headingPath: ['Retries'] }],
    expectedFacts: ['Atlas retries twice'],
  },
  {
    id: 'region', question: 'In which cloud region does Atlas store backups?',
    expectedSources: [], expectedFacts: [], unanswerable: true,
  },
];

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'markdown-rag-cli-'));
  await mkdir(join(directory, 'docs'));
  await writeFile(join(directory, 'docs', 'runner.md'), '## Retries\nAtlas retries twice.\n\n## Runtime\nJobs time out after 15 minutes.');
  await writeFile(join(directory, 'questions.json'), JSON.stringify(cases));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function run(entry: string, args: readonly string[], extraEnv: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, ['--import', mock, entry, ...args], {
    cwd: directory,
    env: { OPENAI_API_KEY: 'cli-fixture', ...extraEnv },
    encoding: 'utf8',
    timeout: 10_000,
  });
}

function success(runResult: ReturnType<typeof run>) {
  expect(runResult.error).toBeUndefined();
  expect(runResult.status, runResult.stderr).toBe(0);
  expect(runResult.stderr).toBe('');
  return JSON.parse(runResult.stdout);
}

describe('mdrag CLI', () => {
  it('converts a PDF without credentials and indexes the generated Markdown', async () => {
    const input = fileURLToPath(new URL('./fixtures/conversion.pdf', import.meta.url));
    const output = 'converted/runner.md';
    const convert = (args: string[]) => spawnSync(process.execPath, [cli, 'convert', input, ...args], {
      cwd: directory, encoding: 'utf8', env: {}, timeout: 10_000,
    });

    const preview = convert([]);
    expect(preview.status, preview.stderr).toBe(0);
    expect(preview.stdout).toMatch(/^## Page 1\n\nThe runner retries twice\./);
    expect(preview.stderr).toContain('Page 2 contains no selectable text');

    const saved = convert(['--output', output]);
    expect(saved.status, saved.stderr).toBe(0);
    expect(saved.stdout).toBe('');
    expect(await readFile(join(directory, output), 'utf8')).toBe(preview.stdout);
    const repeated = convert(['-o', output]);
    expect(repeated.status).toBe(1);
    expect(repeated.stderr).toContain('already exists');
    expect(await readFile(join(directory, output), 'utf8')).toBe(preview.stdout);
    expect(success(run(cli, ['index', 'converted']))).toMatchObject({ fileCount: 1, passageCount: 2 });
  });

  it('indexes, searches, answers with citations, and evaluates through separate CLI invocations', async () => {
    const file = 'indexes/atlas.json';
    const flags = ['--index-path', file, '--top-k', '1'];
    const indexed = success(run(cli, ['index', 'docs', '--index-path', file, '--batch-size', '1']));
    expect(indexed).toMatchObject({ fileCount: 1, passageCount: 2, embedding: { dimensions: 2 } });
    await rm(join(directory, 'docs'), { recursive: true });

    const results = success(run(cli, ['search', question, ...flags]));
    expect(results).toEqual([expect.objectContaining({
      path: 'runner.md', headingPath: ['Retries'], score: 1, startLine: 1, endLine: 2,
    })]);
    const answer = success(run(cli, ['ask', question, ...flags]));
    expect(answer).toMatchObject({
      status: 'answered',
      answer: 'Atlas retries twice. [1]',
      citations: [{ path: 'runner.md', startLine: 2, endLine: 2, quote: 'Atlas retries twice.' }],
    });
    expect(answer.passages[0].id).toBe(results[0].id);

    const report = success(run(cli, ['evaluate', 'questions.json', ...flags, '--judge-model', 'gpt-4.1']));
    expect(report).toMatchObject({
      status: 'evaluated',
      retrieval: { recallAtK: 1 },
      answer: { passRate: 1, factCoverage: 1, abstentionAccuracy: 1 },
    });
    await writeFile(join(directory, 'baseline.json'), JSON.stringify(report));

    const compared = success(run(example, [
      '--questions', 'questions.json', ...flags, '--baseline', 'baseline.json', '--retrieval-only',
    ], { MDRAG_TEST_NO_GENERATION: '1' }));
    expect(compared).toMatchObject({
      status: 'evaluated', answer: null,
      comparison: { retrievalDelta: { recallAtK: 0, hitRateAtK: 0, mrrAtK: 0 }, answerDelta: null },
    });
  });

  it('shows all commands and explains invalid evaluation input without leaking file contents', async () => {
    const help = run(cli, ['--help']);
    expect(help.status).toBe(0);
    for (const name of ['convert', 'index', 'search', 'ask', 'evaluate']) expect(help.stdout).toContain(`mdrag ${name}`);

    await writeFile(join(directory, 'invalid.json'), 'private malformed input');
    const failed = run(cli, ['evaluate', 'invalid.json']);
    expect(failed.error).toBeUndefined();
    expect(failed.status, failed.stderr || `CLI signal: ${failed.signal}`).toBe(1);
    expect(failed.stdout).toBe('');
    expect(failed.stderr).toContain('The questions file "invalid.json" is not valid JSON.');
    expect(failed.stderr).not.toContain('private malformed input');
    expect(failed.stderr).not.toContain('at readJson');
    const debug = run(cli, ['evaluate', 'invalid.json', '--debug']);
    expect(debug.status).toBe(1);
    expect(debug.stderr).toContain('at readJson');
  });
});
