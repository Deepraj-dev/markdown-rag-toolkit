import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { embedMany } from 'ai';
import { checkCapability, isUnsupportedModelCapability, withModelCapability } from './capabilities.js';
import type { UnsupportedModelCapability } from './capabilities.js';
import { isEmbeddingVector } from './embeddings.js';
import { selectEmbedding } from './models.js';
import type { ModelSelection, ProviderEmbeddingModel } from './models.js';
import { DEFAULT_INDEX_PATH } from './index-file.js';
import { parseMarkdown } from './markdown.js';
import type { MarkdownSection } from './markdown.js';
import { chunkSection } from './passages.js';

export interface IndexOptions {
  /** Directory containing the Markdown files to index. */
  readonly docsDir: string;
  /** Destination JSON file. Defaults to .mdrag/index.json relative to the working directory. */
  readonly indexPath?: string;
  /** Provider selection for embeddings. Defaults to the environment configuration. */
  readonly embedding?: ModelSelection;
  /** An AI SDK provider model. Defaults to OpenAI text-embedding-3-small. */
  readonly embeddingModel?: ProviderEmbeddingModel;
  /** Maximum passages per embedding batch. Defaults to 64. */
  readonly batchSize?: number;
  /** Maximum UTF-16 code units per passage. Defaults to 4,000. */
  readonly maxPassageChars?: number;
  readonly abortSignal?: AbortSignal;
}

export interface IndexedPassage extends MarkdownSection {
  readonly id: string;
  /** Slash-delimited path relative to docsDir. */
  readonly path: string;
  readonly embedding: readonly number[];
}

export interface IndexSummary {
  readonly indexPath: string;
  readonly fileCount: number;
  readonly passageCount: number;
  readonly embedding: {
    readonly provider: string;
    readonly model: string;
    readonly dimensions: number;
    /** Fingerprint of a custom embedding endpoint, when configured. */
    readonly endpointId?: string;
  };
}

export interface MarkdownIndex {
  readonly version: 1;
  readonly embedding: IndexSummary['embedding'];
  readonly chunking: { readonly maxPassageChars: number };
  readonly passages: readonly IndexedPassage[];
}

async function markdownPaths(root: string, segments: string[] = []): Promise<string[]> {
  const entries = await readdir(join(root, ...segments), { withFileTypes: true });
  const paths: string[] = [];

  for (const entry of entries) {
    const child = [...segments, entry.name];
    if (entry.isDirectory()) paths.push(...await markdownPaths(root, child));
    if (entry.isFile() && /\.(md|markdown)$/i.test(entry.name)) paths.push(child.join('/'));
  }
  return paths;
}

async function writeIndex(indexPath: string, data: MarkdownIndex, signal?: AbortSignal): Promise<void> {
  const parent = dirname(indexPath);
  await mkdir(parent, { recursive: true });
  const temporaryDirectory = await mkdtemp(join(parent, '.mdrag-'));
  try {
    const temporaryFile = join(temporaryDirectory, 'index.json');
    await writeFile(temporaryFile, JSON.stringify(data) + '\n', { mode: 0o600, signal });
    signal?.throwIfAborted();
    await rename(temporaryFile, indexPath);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

/** Rebuild a local JSON index and replace the destination only after all embeddings succeed. */
export async function index({
  docsDir,
  indexPath = DEFAULT_INDEX_PATH,
  embedding: selection,
  embeddingModel,
  batchSize = 64,
  maxPassageChars = 4000,
  abortSignal,
}: IndexOptions): Promise<IndexSummary | UnsupportedModelCapability> {
  if (!Number.isSafeInteger(batchSize) || batchSize < 1) {
    throw new RangeError('batchSize must be a positive integer.');
  }
  if (!Number.isSafeInteger(maxPassageChars) || maxPassageChars < 2) {
    throw new RangeError('maxPassageChars must be an integer of at least 2.');
  }
  abortSignal?.throwIfAborted();
  const selected = selectEmbedding(selection, embeddingModel);
  const unsupported = checkCapability(selected.identity, 'embeddings');
  if (unsupported) return unsupported;

  const destination = resolve(indexPath);
  if (/\.(md|markdown)$/i.test(destination)) {
    throw new Error('indexPath must point to an index file, separate from Markdown source files.');
  }

  abortSignal?.throwIfAborted();
  const root = resolve(docsDir);
  const paths = (await markdownPaths(root)).sort();
  const passages: Omit<IndexedPassage, 'embedding'>[] = [];

  for (const path of paths) {
    abortSignal?.throwIfAborted();
    const source = await readFile(join(root, ...path.split('/')), { encoding: 'utf8', signal: abortSignal });
    const sections = parseMarkdown(source).flatMap((section) => chunkSection(section, maxPassageChars));
    for (const [ordinal, section] of sections.entries()) {
      const id = createHash('sha256').update(JSON.stringify([path, ordinal, section])).digest('hex');
      passages.push({ ...section, path, id });
    }
  }
  if (passages.length === 0) {
    throw new Error(`No Markdown passages found in "${root}". Add a nonempty .md or .markdown file and try again.`);
  }

  const model = await selected.getModel();
  const indexed: IndexedPassage[] = [];
  let dimensions = 0;

  for (let offset = 0; offset < passages.length; offset += batchSize) {
    abortSignal?.throwIfAborted();
    const batch = passages.slice(offset, offset + batchSize);
    const result = await withModelCapability(selected.identity, 'embeddings', () => embedMany({
      model,
      values: batch.map(({ text }) => text),
      maxParallelCalls: 1,
      abortSignal,
    }));
    abortSignal?.throwIfAborted();
    if (isUnsupportedModelCapability(result)) return result;

    for (const [position, vector] of result.embeddings.entries()) {
      dimensions ||= vector.length;
      if (vector.length !== dimensions || !isEmbeddingVector(vector)) {
        throw new Error('The embedding provider returned an invalid vector. Expected finite, nonzero vectors of the same size.');
      }
      indexed.push({ ...batch[position], embedding: vector });
    }
  }

  const embedding = {
    provider: model.provider, model: model.modelId, dimensions,
    ...(selected.endpointId ? { endpointId: selected.endpointId } : {}),
  };
  abortSignal?.throwIfAborted();
  await writeIndex(destination, {
    version: 1,
    embedding,
    chunking: { maxPassageChars },
    passages: indexed,
  }, abortSignal);
  return { indexPath: destination, fileCount: paths.length, passageCount: indexed.length, embedding };
}
