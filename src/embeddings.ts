import { openai } from '@ai-sdk/openai';
import type { EmbeddingModel } from 'ai';

export type ProviderEmbeddingModel = Exclude<EmbeddingModel, string>;
export const defaultEmbeddingModel = openai.embeddingModel('text-embedding-3-small');

export function isEmbeddingVector(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(Number.isFinite) && value.some((entry) => entry !== 0);
}
