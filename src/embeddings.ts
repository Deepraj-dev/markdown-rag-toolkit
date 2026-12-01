export function isEmbeddingVector(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(Number.isFinite) && value.some((entry) => entry !== 0);
}
