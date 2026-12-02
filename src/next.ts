import { APICallError, LoadAPIKeyError } from 'ai';
import { ask } from './ask.js';
import type { AskOptions } from './ask.js';
import { isUnsupportedModelCapability, underlyingProviderError } from './capabilities.js';
import { queryLimit, requestSchema, topKLimit, topKSchema } from './rag-http.js';
import type { RagHttpErrorCode } from './rag-http.js';
import { search } from './search.js';

export type RagRouteOptions = Omit<AskOptions, 'abortSignal' | 'tools' | 'approveToolCall'>;

const maxBodyBytes = 16 * 1024;
const headers = { 'Cache-Control': 'no-store' };

function fail(status: number, code: RagHttpErrorCode, message: string, extraHeaders?: Record<string, string>): Response {
  return Response.json({ code, message }, { status, headers: { ...headers, ...extraHeaders } });
}

async function readBody(request: Request): Promise<{ payload: unknown } | { tooLarge: true }> {
  request.signal.throwIfAborted();
  if (Number(request.headers.get('Content-Length')) > maxBodyBytes) return { tooLarge: true };
  const reader = request.body?.getReader();
  if (!reader) return { payload: undefined };

  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let body = '';
  const cancel = () => { void reader.cancel(request.signal.reason).catch(() => undefined); };
  request.signal.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      const { value, done } = await reader.read();
      request.signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        cancel();
        return { tooLarge: true };
      }
      body += decoder.decode(value, { stream: true });
    }
    return { payload: JSON.parse(body + decoder.decode()) };
  } catch (error) {
    cancel();
    throw error;
  } finally {
    request.signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

function requestError(error: unknown): Response {
  const cause = underlyingProviderError(error);
  if (LoadAPIKeyError.isInstance(cause)) {
    return fail(502, 'PROVIDER_AUTHENTICATION', 'Configure the provider credentials on the server.');
  }
  if (APICallError.isInstance(cause)) {
    if (cause.statusCode === 401 || cause.statusCode === 403) {
      return fail(502, 'PROVIDER_AUTHENTICATION', 'The provider rejected the server credentials or model permissions.');
    }
    if (cause.statusCode === 429) {
      return fail(429, 'PROVIDER_RATE_LIMIT', 'The provider rate limit or quota was exceeded.');
    }
    return fail(502, 'PROVIDER_UNAVAILABLE', 'The model provider request failed.');
  }
  return fail(500, 'INTERNAL_ERROR', 'The server could not complete the RAG request.');
}

/** Create a POST Route Handler for the Next.js App Router using application-owned configuration. */
export function createRagRoute(options: RagRouteOptions = {}): (request: Request) => Promise<Response> {
  const serverOptions = { ...options };
  if (serverOptions.topK !== undefined && !topKSchema.safeParse(serverOptions.topK).success) {
    throw new RangeError(`Route topK must be an integer from 1 to ${topKLimit}.`);
  }

  return async (request) => {
    if (request.method !== 'POST') {
      return fail(405, 'METHOD_NOT_ALLOWED', 'Use POST for RAG requests.', { Allow: 'POST' });
    }
    if (request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      return fail(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send an application/json request body.');
    }
    let body: Awaited<ReturnType<typeof readBody>>;
    try {
      body = await readBody(request);
    } catch {
      if (request.signal.aborted) return fail(408, 'REQUEST_CANCELLED', 'The request was cancelled.');
      return fail(400, 'INVALID_REQUEST', 'Send a valid JSON object.');
    }
    if ('tooLarge' in body) return fail(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
    const parsed = requestSchema.safeParse(body.payload);
    if (!parsed.success) {
      return fail(400, 'INVALID_REQUEST', `Send an ask or search operation, a query of 1–${queryLimit} characters, and an optional topK from 1 to ${topKLimit}.`);
    }

    const { operation, query, topK } = parsed.data;
    const requestOptions: AskOptions = {
      ...serverOptions,
      topK: topK ?? serverOptions.topK,
      abortSignal: request.signal,
      tools: [],
      approveToolCall: undefined,
    };
    try {
      request.signal.throwIfAborted();
      const result = await (operation === 'ask' ? ask : search)(query, requestOptions);
      request.signal.throwIfAborted();
      return Response.json(result, { headers, status: isUnsupportedModelCapability(result) ? 422 : 200 });
    } catch (error) {
      if (request.signal.aborted) return fail(408, 'REQUEST_CANCELLED', 'The request was cancelled.');
      return requestError(error);
    }
  };
}
