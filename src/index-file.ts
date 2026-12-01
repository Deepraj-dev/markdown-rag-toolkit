import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { isEmbeddingVector } from './embeddings.js';
import type { MarkdownIndex } from './index-documents.js';

export const DEFAULT_INDEX_PATH = '.mdrag/index.json';

const indexVersion = z.object({ version: z.literal(1) });
const positiveInteger = z.number().int().positive();

const indexSchema = indexVersion.extend({
  embedding: z.object({
    provider: z.string().min(1),
    model: z.string().min(1),
    dimensions: positiveInteger,
    endpointId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }),
  chunking: z.object({ maxPassageChars: z.number().int().min(2) }),
  passages: z.array(z.object({
    id: z.string().min(1),
    path: z.string().min(1),
    headingPath: z.array(z.string()),
    startLine: positiveInteger,
    endLine: positiveInteger,
    text: z.string().min(1),
    embedding: z.custom<number[]>(isEmbeddingVector),
  })).min(1),
});

export async function readIndex(path: string, signal?: AbortSignal): Promise<MarkdownIndex> {
  let raw: string;
  try {
    raw = await readFile(path, { encoding: 'utf8', signal });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`Index file "${path}" was not found. Run index() first or select an existing indexPath.`, { cause: error });
    }
    throw error;
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Index file "${path}" is not valid JSON. Run index() to rebuild it.`, { cause: error });
  }

  if (!indexVersion.safeParse(data).success) {
    throw new Error(`Index file "${path}" has an unsupported or missing version. Run index() to rebuild it.`);
  }

  const parsed = indexSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error(`Index file "${path}" is invalid. Run index() to rebuild it.`, { cause: parsed.error });
  }

  const { embedding, passages } = parsed.data;
  if (passages.some((passage) => passage.embedding.length !== embedding.dimensions || passage.endLine < passage.startLine)) {
    throw new Error(`Index file "${path}" has incorrect vector dimensions or source line ranges. Run index() to rebuild it.`);
  }

  return parsed.data;
}
