import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { convertToMarkdown, parseMarkdown } from '../src/index.js';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'markdown-rag-convert-'));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function convertText(filename: string, contents: string) {
  const path = join(directory, filename);
  await writeFile(path, contents);
  return convertToMarkdown(path);
}

describe('convertToMarkdown', () => {
  it('preserves PDF page numbers across skipped pages', async () => {
    const result = await convertToMarkdown(join(fixtures, 'conversion.pdf'));
    expect(result).toEqual({
      format: 'pdf',
      markdown: '## Page 1\n\nThe runner retries twice.\n\n## Page 3\n\nJobs time out after 15 minutes.\n',
      warnings: ['Page 2 contains no selectable text and was skipped.'],
    });
    expect(parseMarkdown(result.markdown).map(({ headingPath, startLine }) => [headingPath, startLine])).toEqual([
      [['Page 1'], 1], [['Page 3'], 5],
    ]);
    await expect(convertToMarkdown(join(fixtures, 'no-text.pdf'))).rejects.toThrow('run OCR first');
  });

  it('preserves Word headings and inline emphasis', async () => {
    await expect(convertToMarkdown(join(fixtures, 'conversion.docx'))).resolves.toEqual({
      format: 'docx', markdown: '# Runner guide\n\nThe runner retries **twice**.\n', warnings: [],
    });
  });

  it('converts HTML structure and omits scripts, images, and unsafe link targets', async () => {
    const result = await convertText('guide.HTML', `<title>Browser title</title><h2>Usage</h2>
      <ul><li>Choose a runner</li><li>Start the job</li></ul><script>privateScript()</script>
      <p><a href="https://example.com/guide">Reference</a> <a href="javascript:alert(1)">Bad link</a></p>
      <img src="https://example.com/image" alt="Decorative image">`);
    expect(result.format).toBe('html');
    expect(result.markdown).toContain('## Usage\n\n-   Choose a runner\n-   Start the job');
    expect(result.markdown).toContain('[Reference](<https://example.com/guide>) Bad link');
    expect(result.markdown).not.toMatch(/Browser title|privateScript|javascript:|Decorative image/);
  });

  it('converts quoted CSV values to table cells', async () => {
    const result = await convertText('events.csv', '\uFEFFName,Notes\r\n"Deploy, retry","a|b\r\nnext"\r\n');
    expect(result).toEqual({
      format: 'csv', markdown: '| Name | Notes |\n| --- | --- |\n| Deploy, retry | a\\|b / next |\n', warnings: [],
    });
    await expect(convertText('invalid.csv', 'Name,Notes\nDeploy')).rejects.toThrow('number of columns');
  });

  it('escapes plain text and retains existing Markdown', async () => {
    await expect(convertText(' notes.txt', '\uFEFF# Text\r\n1. literal *text*')).resolves.toMatchObject({
      format: 'text', markdown: '\\# Text\n1\\. literal \\*text\\*\n',
    });
    await expect(convertText('guide.markdown', '# Heading\n\n*Text*\n')).resolves.toMatchObject({
      format: 'markdown', markdown: '# Heading\n\n*Text*\n',
    });
  });

  it('does not create indexable text for a CSV of empty cells', async () => {
    await expect(convertText('empty.csv', ',\n""," "')).rejects.toThrow('No text was found');
  });

  it('reports missing files, unsupported formats, and invalid PDFs', async () => {
    await expect(convertToMarkdown(join(directory, 'missing.txt'))).rejects.toThrow('Cannot read');
    await expect(convertToMarkdown(join(directory, 'old.doc'))).rejects.toThrow('Unsupported input format');
    await expect(convertText('invalid.pdf', 'not a PDF')).rejects.toThrow('Could not convert');
  });
});
