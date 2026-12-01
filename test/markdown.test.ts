import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parseMarkdown } from '../src/index.js';

describe('parseMarkdown', () => {
  it('captures preamble, formatted headings, and parent paths', () => {
    const markdown = '\nPreamble.\n\n# <em>Build</em> guide\n\n### [Artifacts](/artifacts)\nKeep them.\n\n## Logs\nExport them.\n';
    expect(parseMarkdown(markdown)).toEqual([
      { headingPath: [], startLine: 2, endLine: 2, text: 'Preamble.' },
      { headingPath: ['Build guide'], startLine: 4, endLine: 4, text: '# <em>Build</em> guide' },
      { headingPath: ['Build guide', 'Artifacts'], startLine: 6, endLine: 7, text: '### [Artifacts](/artifacts)\nKeep them.' },
      { headingPath: ['Build guide', 'Logs'], startLine: 9, endLine: 10, text: '## Logs\nExport them.' },
    ]);
  });

  it('preserves line endings and ignores headings inside code fences and quotes', () => {
    const markdown = 'Setext heading\r\n==============\r\n\r\n```md\r\n## Fenced\r\n```\r\n> ## Quoted\r\n\r\n## Next\r\n';
    const [first, second] = parseMarkdown(markdown);
    expect(first).toEqual({
      headingPath: ['Setext heading'], startLine: 1, endLine: 7,
      text: markdown.split('\r\n').slice(0, 7).join('\r\n'),
    });
    expect(second).toEqual({ headingPath: ['Setext heading', 'Next'], startLine: 9, endLine: 9, text: '## Next' });
  });

  it('handles empty input and documents with no headings', () => {
    expect(parseMarkdown(' \n\t\n')).toEqual([]);
    expect(parseMarkdown('\u00a0\nOnly text.')).toEqual([
      { headingPath: [], startLine: 1, endLine: 2, text: '\u00a0\nOnly text.' },
    ]);
  });

  it('resolves every expected sample source to a section', async () => {
    const questions = JSON.parse(await readFile(new URL('../examples/questions.json', import.meta.url), 'utf8'));
    const ids = new Set(questions.map(({ id }) => id));
    expect(ids.size).toBe(questions.length);
    expect(questions.some(({ unanswerable }) => unanswerable)).toBe(true);

    for (const { expectedSources, expectedFacts, unanswerable } of questions) {
      expect(expectedSources.length === 0).toBe(Boolean(unanswerable));
      expect(expectedFacts.length === 0).toBe(Boolean(unanswerable));
      for (const { path, headingPath } of expectedSources) {
        const source = await readFile(new URL(`../examples/docs/${path}`, import.meta.url), 'utf8');
        const section = parseMarkdown(source).find(
          (candidate) => JSON.stringify(candidate.headingPath) === JSON.stringify(headingPath),
        );
        expect(section, path + ' / ' + headingPath.join(' / ')).toBeDefined();
        expect(section!.endLine).toBeGreaterThan(section!.startLine);
      }
    }
  });
});
