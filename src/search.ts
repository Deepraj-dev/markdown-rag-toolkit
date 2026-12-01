import { resolve } from 'node:path';
import { embed } from 'ai';
import { defaultEmbeddingModel, isEmbeddingVector } from './embeddings.js';
import type { ProviderEmbeddingModel } from './embeddings.js';
import type { IndexedPassage } from './index-documents.js';
import { DEFAULT_INDEX_PATH, readIndex } from './index-file.js';

export interface SearchOptions {
  /** Path to a saved index. Defaults to .mdrag/index.json. */
  readonly indexPath?: string;
  /** The AI SDK embedding model used to build the index. */
  readonly embeddingModel?: ProviderEmbeddingModel;
  /** Maximum number of results. Defaults to 5. */
  readonly topK?: number;
  readonly abortSignal?: AbortSignal;
}

export interface SearchResult extends Omit<IndexedPassage, 'embedding'> {
  /** Cosine similarity, from -1 to 1. Higher values indicate closer matches. */
  readonly score: number;
}

function unitVector(vector: readonly number[]): number[] {
  // Scale before squaring to keep finite embeddings from overflowing or underflowing.
  let scale = 0;
  for (const value of vector) scale = Math.max(scale, Math.abs(value));
  const scaled = vector.map((value) => value / scale);
  const magnitude = Math.sqrt(scaled.reduce((sum, value) => sum + value * value, 0));
  return scaled.map((value) => value / magnitude);
}

/** Rank passages in an existing index without invoking a generation model. */
export async function search(query: string, {
  indexPath = DEFAULT_INDEX_PATH,
  embeddingModel = defaultEmbeddingModel,
  topK = 5,
  abortSignal,
}: SearchOptions = {}): Promise<SearchResult[]> {
  const value = query.trim();
  if (!value) throw new RangeError('Search query must contain text.');
  if (!Number.isSafeInteger(topK) || topK < 1) throw new RangeError('topK must be a positive integer.');

  const path = resolve(indexPath);
  const stored = await readIndex(path, abortSignal);
  const expected = stored.embedding;
  if (expected.provider !== embeddingModel.provider || expected.model !== embeddingModel.modelId) {
    throw new Error(
      `Index "${path}" uses ${expected.provider}/${expected.model}, but search uses ${embeddingModel.provider}/${embeddingModel.modelId}. ` +
      'Use the index’s embedding model or run index() to rebuild with the selected model.',
    );
  }

  const { embedding } = await embed({ model: embeddingModel, value, abortSignal });
  if (!isEmbeddingVector(embedding)) {
    throw new Error('The embedding provider returned an invalid query vector. Expected a finite, nonzero vector.');
  }
  if (embedding.length !== expected.dimensions) {
    throw new Error(
      `The query vector has ${embedding.length} dimensions, but index "${path}" expects ${expected.dimensions}. ` +
      'Use the index’s embedding configuration or run index() to rebuild with the current configuration.',
    );
  }

  const unitQuery = unitVector(embedding);
  const results = stored.passages.map(({ embedding: vector, ...passage }) => {
    const dot = unitVector(vector).reduce((sum, value, i) => sum + value * unitQuery[i], 0);
    return { ...passage, score: Math.max(-1, Math.min(1, dot)) };
  });
  return results.sort((left, right) => right.score - left.score).slice(0, topK);
}
