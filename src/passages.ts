import type { MarkdownSection } from './markdown.js';

interface SourceRange {
  start: number;
  end: number;
  startLine: number;
  endLine: number;
}

/** Keep complete lines together whenever they fit within the passage limit. */
export function chunkSection(section: MarkdownSection, maxChars: number): MarkdownSection[] {
  if (section.text.length <= maxChars) return [section];

  const chunks: MarkdownSection[] = [];
  let group: SourceRange | undefined;
  let lineNumber = section.startLine;

  function add(range: SourceRange) {
    const text = section.text.slice(range.start, range.end);
    if (/^[ \t\r\n]*$/.test(text)) return;
    chunks.push({
      headingPath: section.headingPath,
      startLine: range.startLine,
      endLine: range.endLine,
      text,
    });
  }

  for (const match of section.text.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/g)) {
    if (match[0] === '') break;
    const start = match.index;
    const end = start + match[0].replace(/[\r\n]+$/, '').length;

    if (group && end - group.start > maxChars) {
      add(group);
      group = undefined;
    }

    if (end - start > maxChars) {
      let fragmentStart = start;
      while (fragmentStart < end) {
        let fragmentEnd = Math.min(end, fragmentStart + maxChars);
        const next = section.text.charCodeAt(fragmentEnd);
        if (fragmentEnd < end && next >= 0xdc00 && next <= 0xdfff) fragmentEnd--;
        add({ start: fragmentStart, end: fragmentEnd, startLine: lineNumber, endLine: lineNumber });
        fragmentStart = fragmentEnd;
      }
    } else if (group) {
      group.end = end;
      group.endLine = lineNumber;
    } else {
      group = { start, end, startLine: lineNumber, endLine: lineNumber };
    }
    lineNumber++;
  }

  if (group) add(group);
  return chunks;
}
