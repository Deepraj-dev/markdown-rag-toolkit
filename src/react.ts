'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createRagClient } from './client.js';
import type { RagAnswer, RagClient, RagRequestOptions, RagSearchResult } from './client.js';

export type RagRequestState<T> =
  | { readonly status: 'idle' | 'pending'; readonly result?: undefined; readonly error?: undefined }
  | { readonly status: 'success'; readonly result: T; readonly error?: undefined }
  | { readonly status: 'error'; readonly result?: undefined; readonly error: Error };

const defaultClient = createRagClient();

function useRagRequest<T>(request: (query: string, options: RagRequestOptions) => Promise<T>) {
  const active = useRef<{ request: typeof request; controller: AbortController } | null>(null);
  const [snapshot, setSnapshot] = useState<{ request: typeof request; state: RagRequestState<T> }>();
  const state: RagRequestState<T> = snapshot?.request === request ? snapshot.state : { status: 'idle' };

  const abort = useCallback(() => {
    const current = active.current;
    active.current = null;
    current?.controller.abort();
  }, []);
  useEffect(() => () => {
    if (active.current?.request === request) abort();
  }, [abort, request]);

  const setState = useCallback((state: RagRequestState<T>) => {
    setSnapshot({ request, state });
  }, [request]);

  const reset = useCallback(() => {
    abort();
    setState({ status: 'idle' });
  }, [abort, setState]);

  const run = useCallback(async (query: string, options?: Pick<RagRequestOptions, 'topK'>): Promise<T | undefined> => {
    abort();
    const controller = new AbortController();
    active.current = { request, controller };
    setState({ status: 'pending' });

    try {
      const result = await request(query, { ...options, signal: controller.signal });
      if (active.current?.controller !== controller) return undefined;
      setState({ status: 'success', result });
      return result;
    } catch (cause) {
      if (active.current?.controller === controller) {
        const error = cause instanceof Error ? cause : new Error('The RAG request failed.', { cause });
        setState({ status: 'error', error });
      }
      return undefined;
    } finally {
      if (active.current?.controller === controller) active.current = null;
    }
  }, [abort, request, setState]);

  return { ...state, run, reset };
}

/** Ask for a cited answer on demand. A new call cancels the previous one. */
export function useRagAsk(client: RagClient = defaultClient) {
  const request = useCallback<RagClient['ask']>((question, options) => client.ask(question, options), [client]);
  const { run, ...state } = useRagRequest<RagAnswer>(request);
  return { ...state, ask: run };
}

/** Retrieve ranked passages on demand. A new call cancels the previous one. */
export function useRagSearch(client: RagClient = defaultClient) {
  const request = useCallback<RagClient['search']>((query, options) => client.search(query, options), [client]);
  const { run, ...state } = useRagRequest<RagSearchResult>(request);
  return { ...state, search: run };
}
