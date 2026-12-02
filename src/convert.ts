import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, sep } from 'node:path';

export type DocumentFormat = 'pdf' | 'docx' | 'html' | 'csv' | 'text' | 'markdown';

export interface ConversionResult {
  format: DocumentFormat;
  markdown: string;
  warnings: string[];
}

const formats = new Map<string, DocumentFormat>([
  ['.pdf', 'pdf'], ['.docx', 'docx'], ['.html', 'html'], ['.htm', 'html'],
  ['.csv', 'csv'], ['.txt', 'text'], ['.md', 'markdown'], ['.markdown', 'markdown'],
]);

function escapeText(text: string): string {
  return text.replace(/[\\`*_[\]<>~&]/g, '\\$&')
    .replace(/^( {0,3})([#=+-])/gm, '$1\\$2')
    .replace(/^( {0,3}\d{1,9})([.)])(?=\s)/gm, '$1\\$2');
}

async function htmlToMarkdown(html: string): Promise<string> {
  const { default: Turndown } = await import('turndown');
  const converter = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  const omitted = ['head', 'title', 'script', 'style', 'noscript', 'template', 'iframe', 'svg', 'img'];
  converter.addRule('omitNonTextContent', {
    filter: (node) => omitted.includes(node.nodeName.toLowerCase()),
    replacement: () => '',
  });
  converter.addRule('documentLink', {
    filter: 'a',
    replacement(content, node) {
      const href = node.getAttribute('href')?.trim();
      if (!href || !content.trim() || /[\u0000-\u001F\u007F]/.test(href)) return content;
      if (!URL.canParse(href, 'https://document.invalid/')) return content;
      const protocol = new URL(href, 'https://document.invalid/').protocol;
      if (!['https:', 'http:', 'mailto:'].includes(protocol)) return content;
      const destination = href.replace(/[<>\\]/g, (character) => encodeURIComponent(character));
      return `[${content}](<${destination}>)`;
    },
  });
  return converter.turndown(html);
}

async function pdfToMarkdown(buffer: Buffer, warnings: string[]): Promise<string> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const packageRoot = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const task = getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: join(packageRoot, 'cmaps') + sep,
    cMapPacked: true,
    standardFontDataUrl: join(packageRoot, 'standard_fonts') + sep,
    isEvalSupported: false,
    verbosity: 0,
  });
  const sections: string[] = [];
  try {
    const pdf = await task.promise;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const { items } = await page.getTextContent();
      const text = items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('').trim();
      page.cleanup();
      if (text) sections.push(`## Page ${number}\n\n${escapeText(text)}`);
      else warnings.push(`Page ${number} contains no selectable text and was skipped.`);
    }
  } finally {
    await task.destroy();
  }
  return sections.join('\n\n');
}

async function csvToMarkdown(text: string): Promise<string> {
  const { parse } = await import('csv-parse/sync');
  const rows: string[][] = parse(text, { bom: true, skip_empty_lines: true });
  if (!rows.some((cells) => cells.some((cell) => cell.trim()))) return '';
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
  const [header, ...records] = rows;
  const formatRow = (cells: string[]) => row(cells.map((cell) =>
    escapeText(cell.trim().replace(/\r\n?|\n/g, ' / ')).replace(/\|/g, '\\|')));
  return [formatRow(header), row(header.map(() => '---')), ...records.map(formatRow)].join('\n');
}

/** Converts a local document to Markdown without model credentials or provider calls. */
export async function convertToMarkdown(inputPath: string): Promise<ConversionResult> {
  const format = formats.get(extname(inputPath).toLowerCase());
  if (!format) {
    throw new Error(`Unsupported input format for "${inputPath}". Use PDF, DOCX, HTML, CSV, TXT, or Markdown.`);
  }
  if (format === 'pdf' && typeof process.getBuiltinModule !== 'function') {
    throw new Error('PDF conversion requires Node.js 22.3 or later. Upgrade Node.js and try again.');
  }
  let buffer: Buffer;
  try {
    buffer = await readFile(inputPath);
  } catch (error) {
    throw new Error(`Cannot read "${inputPath}". Check the path and file permissions.`, { cause: error });
  }

  const warnings: string[] = [];
  let markdown: string;
  try {
    switch (format) {
      case 'pdf':
        markdown = await pdfToMarkdown(buffer, warnings);
        break;
      case 'docx': {
        const { default: mammoth } = await import('mammoth');
        const result = await mammoth.convertToHtml({ buffer }, {
          externalFileAccess: false,
          includeEmbeddedStyleMap: false,
          convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
        });
        warnings.push(...result.messages.map(({ message }) => message));
        markdown = await htmlToMarkdown(result.value);
        break;
      }
      case 'html':
        markdown = await htmlToMarkdown(buffer.toString('utf8'));
        break;
      case 'csv':
        markdown = await csvToMarkdown(buffer.toString('utf8'));
        break;
      case 'text':
        markdown = escapeText(buffer.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
        break;
      case 'markdown':
        markdown = buffer.toString('utf8');
        break;
    }
  } catch (error) {
    let detail = '';
    if (format === 'csv') detail = ' Check the CSV quoting and number of columns.';
    if (format === 'pdf' && error instanceof Error && error.name === 'PasswordException') {
      detail = ' The PDF is password protected. Save an unlocked copy and try again.';
    }
    throw new Error(`Could not convert "${inputPath}".${detail}`, { cause: error });
  }

  if (!markdown.trim()) {
    const suggestion = format === 'pdf' ? ' If this is a scan, run OCR first and try again.' : '';
    throw new Error(`No text was found in "${inputPath}".${suggestion}`);
  }
  return { format, markdown: markdown.endsWith('\n') ? markdown : markdown + '\n', warnings };
}
