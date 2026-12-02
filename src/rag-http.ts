import * as z from 'zod/mini';

export const queryLimit = 2000;
export const topKLimit = 20;
export const topKSchema = z.int().check(z.minimum(1), z.maximum(topKLimit));

export const requestSchema = z.strictObject({
  operation: z.enum(['ask', 'search']),
  query: z.string().check(z.trim(), z.minLength(1), z.maxLength(queryLimit)),
  topK: z.optional(topKSchema),
});

const source = z.object({
  path: z.string(),
  headingPath: z.array(z.string()),
  startLine: z.int().check(z.positive()),
  endLine: z.int().check(z.positive()),
});
const passage = z.extend(source, { id: z.string(), text: z.string() });
const citation = z.extend(source, {
  number: z.int().check(z.positive()),
  sourceId: z.string(),
  passageId: z.string(),
  quote: z.string(),
});
const answer = z.object({
  answer: z.string(),
  citations: z.array(citation),
  passages: z.array(z.extend(passage, { sourceId: z.string() })),
});

export const answerSchema = z.discriminatedUnion('status', [
  z.extend(answer, { status: z.literal('answered') }),
  z.extend(answer, {
    status: z.literal('insufficient_evidence'),
    reason: z.enum(['model_abstained', 'unverified_citations']),
  }),
]);
export const searchSchema = z.array(z.extend(passage, { score: z.number() }));
export const capabilitySchema = z.object({
  status: z.literal('error'),
  code: z.literal('UNSUPPORTED_MODEL_CAPABILITY'),
  provider: z.string(),
  model: z.string(),
  capability: z.enum(['embeddings', 'structured_output', 'tool_calling']),
  suggestedFix: z.string(),
  message: z.string(),
});

export const errorSchema = z.object({
  code: z.enum([
    'INVALID_REQUEST', 'PAYLOAD_TOO_LARGE', 'UNSUPPORTED_MEDIA_TYPE', 'METHOD_NOT_ALLOWED',
    'PROVIDER_AUTHENTICATION', 'PROVIDER_RATE_LIMIT', 'PROVIDER_UNAVAILABLE',
    'REQUEST_CANCELLED', 'INTERNAL_ERROR',
  ]),
  message: z.string(),
});
export type RagHttpErrorCode = z.infer<typeof errorSchema>['code'];
