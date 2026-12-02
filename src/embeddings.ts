export function isEmbeddingVector(value: unknown): value is number[] {
  if (!Array.isArray(value)) return false;
  let nonzero = false;
  for (const entry of value) {
    if (!Number.isFinite(entry)) return false;
    nonzero ||= entry !== 0;
  }
  return nonzero;
}
