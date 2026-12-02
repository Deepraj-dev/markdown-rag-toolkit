'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { resolveCitations } from 'markdown-rag-toolkit/client';
import { useRagAsk, useRagSearch } from 'markdown-rag-toolkit/react';

export default function DocsPage() {
  const inputId = useId();
  const [query, setQuery] = useState('');
  const answer = useRagAsk();
  const passages = useRagSearch();
  const error = answer.error ?? passages.error;
  const pending = answer.status === 'pending' || passages.status === 'pending';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim()) return;
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'search') {
      answer.reset();
      void passages.search(query);
    } else {
      passages.reset();
      void answer.ask(query);
    }
  }

  return (
    <main>
      <h1>Query your Markdown docs</h1>
      <form onSubmit={submit}>
        <label htmlFor={inputId}>Question or search query</label>
        <input id={inputId} value={query} onChange={(event) => setQuery(event.target.value)} required maxLength={2000} />
        <button disabled={!query.trim()}>Ask</button>
        <button value="search" disabled={!query.trim()}>Search passages</button>
      </form>
      {pending && <p role="status">Querying the docs…</p>}
      {error && <p role="alert">{error.message}</p>}
      {answer.result && (answer.result.status === 'error'
        ? <p role="alert">{answer.result.message}</p>
        : <section aria-label="Answer" aria-live="polite">
            <p>{answer.result.answer}</p>
            <ol>
              {resolveCitations(answer.result).map(({ citation, passage }) => (
                <li key={citation.number}>
                  <strong>{citation.path}, lines {citation.startLine}–{citation.endLine}</strong>
                  <blockquote>{citation.quote}</blockquote>
                  <details><summary>Retrieved passage</summary><pre>{passage.text}</pre></details>
                </li>
              ))}
            </ol>
          </section>)}
      {passages.result && (Array.isArray(passages.result)
        ? <section aria-label="Search results" aria-live="polite">
            {passages.result.length === 0 && <p>No passages found.</p>}
            <ol>
              {passages.result.map((passage) => (
                <li key={passage.id}>
                  <strong>{passage.path} · {passage.score.toFixed(2)}</strong>
                  <pre>{passage.text}</pre>
                </li>
              ))}
            </ol>
          </section>
        : <p role="alert">{passages.result.message}</p>)}
    </main>
  );
}
