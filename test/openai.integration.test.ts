import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { ask, index, isUnsupportedModelCapability, search } from '../src/index.js';

it.skipIf(process.env.MDRAG_RUN_OPENAI_INTEGRATION !== '1')(
  'indexes sample docs and returns a cited answer using live OpenAI models',
  async () => {
    const output = await mkdtemp(join(tmpdir(), 'markdown-rag-openai-'));
    try {
      const docsDir = fileURLToPath(new URL('../examples/docs', import.meta.url));
      const indexPath = join(output, 'index.json');
      const baseURL = 'https://api.openai.com/v1';
      const embedding = { provider: 'openai', model: 'text-embedding-3-small', baseURL } as const;
      const generation = { provider: 'openai', model: 'gpt-4.1-mini', baseURL } as const;
      const question = 'How many times does Atlas retry transient job failures?';
      const abortSignal = AbortSignal.timeout(60_000);

      const built = await index({ docsDir, indexPath, embedding, abortSignal });
      if (isUnsupportedModelCapability(built)) throw new Error(built.message);
      expect(built.fileCount).toBe(3);
      expect(built.passageCount).toBe(10);

      const matches = await search(question, { indexPath, embedding, abortSignal });
      if (isUnsupportedModelCapability(matches)) throw new Error(matches.message);
      expect(matches).toContainEqual(expect.objectContaining({ path: 'runner.md', headingPath: ['Runner configuration', 'Retries'] }));

      const answer = await ask(question, { indexPath, embedding, generation, abortSignal });
      if (answer.status !== 'answered') throw new Error(`Expected a cited answer, received ${answer.status}.`);
      expect(answer.answer).toMatch(/\b(?:twice|two|2)\b/i);
      const citation = answer.citations.find(({ path, headingPath }) => path === 'runner.md' && headingPath.at(-1) === 'Retries');
      expect(citation).toBeDefined();
      const passage = answer.passages.find(({ id }) => id === citation?.passageId);
      expect(passage?.text).toContain(citation?.quote);

      const unanswerable = await ask('In which cloud region does Atlas store artifact backups?', {
        indexPath, embedding, generation, abortSignal,
      });
      expect(unanswerable).toMatchObject({ status: 'insufficient_evidence', reason: 'model_abstained', citations: [] });
    } finally {
      await rm(output, { recursive: true, force: true });
    }
  },
  65_000,
);
