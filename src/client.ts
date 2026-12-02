import type { AnswerPassage, AskResult, Citation } from './ask.js';
import type { UnsupportedModelCapability } from './capabilities.js';
import { answerSchema, capabilitySchema, errorSchema, searchSchema } from './rag-http.js';
import type { RagHttpErrorCode } from './rag-http.js';
import type { SearchResult } from './search.js';

export type { AnswerPassage, Citation, SearchResult, UnsupportedModelCapability };
export type RagAnswer = Exclude<AskResult, { status: 'tool_results' }>;
export type RagSearchResult = SearchResult[] | UnsupportedModelCapability;
export type RagClientErrorCode = RagHttpErrorCode | 'NETWORK_ERROR' | 'HTTP_ERROR' | 'INVALID_RESPONSE';

export interface RagRequestOptions {
  readonly topK?: number;
  readonly signal?: AbortSignal;
}

export interface RagClientOptions {
  /** An app-owned endpoint supporting the toolkit HTTP protocol. */
  readonly endpoint?: string;
  /** Override fetch, for example to attach application-specific headers. */
  readonly fetch?: typeof globalThis.fetch;
}

export interface RagClient {
  ask(question: string, options?: RagRequestOptions): Promise<RagAnswer>;
  search(query: string, options?: RagRequestOptions): Promise<RagSearchResult>;
}

export class RagClientError extends Error {
  override readonly name = 'RagClientError';

  constructor(
    readonly code: RagClientErrorCode,
    message: string,
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** A browser-safe client for querying a server-side Markdown index. */
export function createRagClient({ endpoint = '/api/rag', fetch: fetchOverride }: RagClientOptions = {}): RagClient {
  async function request(operation: 'ask' | 'search', query: string, { topK, signal }: RagRequestOptions = {}) {
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await (fetchOverride ?? globalThis.fetch)(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ operation, query, topK }),
        cache: 'no-store',
        signal,
      });
    } catch (error) {
      signal?.throwIfAborted();
      throw new RagClientError('NETWORK_ERROR', 'Could not reach the RAG endpoint.', undefined, { cause: error });
    }

    const payload: unknown = await response.json().catch(() => undefined);
    signal?.throwIfAborted();
    if (response.status === 422 || response.ok) {
      const capability = capabilitySchema.safeParse(payload);
      if (capability.success) return { capability: capability.data };
    }
    if (!response.ok) {
      const failure = errorSchema.safeParse(payload);
      throw new RagClientError(
        failure.success ? failure.data.code : 'HTTP_ERROR',
        failure.success ? failure.data.message : `The RAG endpoint returned HTTP ${response.status}.`,
        response.status,
      );
    }
    return { payload, status: response.status };
  }

  return {
    async ask(question, options) {
      const response = await request('ask', question, options);
      if (response.capability) return response.capability;
      const result = answerSchema.safeParse(response.payload);
      if (result.success) return result.data;
      throw new RagClientError('INVALID_RESPONSE', 'The RAG endpoint returned an invalid answer.', response.status);
    },
    async search(query, options) {
      const response = await request('search', query, options);
      if (response.capability) return response.capability;
      const result = searchSchema.safeParse(response.payload);
      if (result.success) return result.data;
      throw new RagClientError('INVALID_RESPONSE', 'The RAG endpoint returned invalid search results.', response.status);
    },
  };
}

/** Join each citation with the exact retrieved passage it refers to. */
export function resolveCitations(result: AskResult): { citation: Citation; passage: AnswerPassage }[] {
  if (result.status === 'error') return [];
  const sources = new Map(result.passages.map((passage) => [passage.id, passage]));
  return result.citations.flatMap((citation) => {
    const passage = sources.get(citation.passageId);
    return passage ? [{ citation, passage }] : [];
  });
}
