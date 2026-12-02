import { Window } from 'happy-dom';
import { act, createElement, StrictMode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RagAnswer, RagClient, RagRequestOptions } from '../src/client.js';
import { useRagAsk, useRagSearch } from '../src/react.js';

const answer: RagAnswer = { status: 'answered', answer: 'Twice.', passages: [], citations: [] };
let latest: { ask: ReturnType<typeof useRagAsk>; search: ReturnType<typeof useRagSearch> };
let root: ReturnType<typeof import('react-dom/client').createRoot>;
let browser: Window;

beforeEach(async () => {
  browser = new Window();
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', browser.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  act(() => root.unmount());
  await browser.happyDOM.close();
  vi.unstubAllGlobals();
});

function Reader({ rag }: { rag: RagClient }) {
  latest = { ask: useRagAsk(rag), search: useRagSearch(rag) };
  return null;
}

function render(client: RagClient) {
  return act(() => root.render(createElement(StrictMode, null, createElement(Reader, { rag: client }))));
}

it('manages pending and success states and drops superseded results', async () => {
  const first = Promise.withResolvers<RagAnswer>();
  const second = Promise.withResolvers<RagAnswer>();
  const ask = vi.fn<RagClient['ask']>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const client: RagClient = { ask, search: async () => [] };
  render(client);
  expect(latest.ask.status).toBe('idle');
  act(() => { void latest.ask.ask('first'); });
  expect(latest.ask.status).toBe('pending');
  act(() => { void latest.ask.ask('second', { topK: 2 }); });
  expect(ask.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(ask.mock.calls[1][1]?.topK).toBe(2);
  await act(async () => { second.resolve(answer); });
  await act(async () => { first.resolve({ ...answer, answer: 'Stale' }); });
  expect(latest.ask).toMatchObject({ status: 'success', result: answer });
});

it('aborts on reset and renders search errors', async () => {
  const pending = Promise.withResolvers<RagAnswer>();
  let options: RagRequestOptions | undefined;
  const error = new Error('Network error');
  render({
    ask: (_query, supplied) => { options = supplied; return pending.promise; },
    search: async () => { throw error; },
  });
  act(() => { void latest.ask.ask('first'); });
  act(() => latest.ask.reset());
  expect(options?.signal?.aborted).toBe(true);
  await act(async () => { pending.resolve(answer); });
  expect(latest.ask.status).toBe('idle');

  await act(async () => { await latest.search.search('retry'); });
  expect(latest.search).toMatchObject({ status: 'error', error });
  act(() => latest.search.reset());
  expect(latest.search.status).toBe('idle');
});

it('clears a previous client’s state and aborts when the component is removed', async () => {
  const pending = Promise.withResolvers<RagAnswer>();
  const first = vi.fn<RagClient['ask']>().mockReturnValueOnce(pending.promise);
  render({ ask: first, search: async () => [] });
  act(() => { void latest.ask.ask('old'); });
  const second = vi.fn<RagClient['ask']>().mockResolvedValueOnce(answer).mockReturnValueOnce(pending.promise);
  render({ ask: second, search: async () => [] });
  expect(first.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(latest.ask.status).toBe('idle');
  await act(async () => { await latest.ask.ask('new'); });
  expect(latest.ask.status).toBe('success');
  act(() => { void latest.ask.ask('pending'); });
  act(() => root.render(null));
  expect(second.mock.calls[1][1]?.signal?.aborted).toBe(true);
  await act(async () => { pending.resolve(answer); });
});
