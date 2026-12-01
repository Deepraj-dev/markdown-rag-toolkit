import remarkParse from 'remark-parse';
import { unified } from 'unified';

export interface MarkdownSection {
  /** Heading hierarchy from the outermost heading to this section. Empty for preamble text. */
  readonly headingPath: readonly string[];
  /** One-based, inclusive line numbers in the original Markdown. */
  readonly startLine: number;
  readonly endLine: number;
  /** Verbatim source from startLine through endLine, excluding the final line separator. */
  readonly text: string;
}

const parser = unified().use(remarkParse).freeze();
type Heading = Extract<ReturnType<typeof parser.parse>['children'][number], { type: 'heading' }>;
type HeadingInline = Heading['children'][number];

function headingText(node: HeadingInline): string {
  if (node.type === 'html') return '';
  if ('value' in node) return node.value;
  if ('alt' in node) return node.alt ?? '';
  if ('children' in node) return node.children.map(headingText).join('');
  return node.type === 'break' ? ' ' : '';
}

/** Split CommonMark at top-level headings, preserving source text and line numbers. */
export function parseMarkdown(markdown: string): MarkdownSection[] {
  const tree = parser.parse(markdown);
  const lines = markdown.split(/\r\n|\n|\r/);
  const separators = markdown.match(/\r\n|\n|\r/g) ?? [];
  const lineOffsets = [0];

  for (const [index, separator] of separators.entries()) {
    lineOffsets.push(lineOffsets[index] + lines[index].length + separator.length);
  }

  const sections: MarkdownSection[] = [];
  const headings: { depth: number; title: string }[] = [];
  let sectionStart = 1;

  function addSection(sectionEnd: number) {
    let first = sectionStart;
    let last = sectionEnd;
    while (first <= last && /^[ \t]*$/.test(lines[first - 1])) first++;
    while (last >= first && /^[ \t]*$/.test(lines[last - 1])) last--;
    if (first > last) return;

    sections.push({
      headingPath: headings.map(({ title }) => title),
      startLine: first,
      endLine: last,
      text: markdown.slice(lineOffsets[first - 1], lineOffsets[last - 1] + lines[last - 1].length),
    });
  }

  for (const node of tree.children) {
    if (node.type !== 'heading' || !node.position) continue;
    addSection(node.position.start.line - 1);
    while (headings.length > 0 && headings[headings.length - 1].depth >= node.depth) {
      headings.pop();
    }
    headings.push({ depth: node.depth, title: node.children.map(headingText).join('').trim() });
    sectionStart = node.position.start.line;
  }

  addSection(lines.length);
  return sections;
}
