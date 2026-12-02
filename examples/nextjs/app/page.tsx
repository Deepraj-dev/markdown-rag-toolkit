'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { resolveCitations } from 'markdown-rag-toolkit/client';
import { useRagAsk, useRagSearch } from 'markdown-rag-toolkit/react';

const sampleQuestions = [
  'How many times does Atlas retry?',
  'How long are release artifacts retained?',
  'Which cloud region stores backups?',
];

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
      <header>
        <h1>Atlas Docs Search</h1>
        <p>Ask the runbooks a question with citations, or search for matching passages and inspect the original Markdown.</p>
      </header>
      <div className="panel">
        <form onSubmit={submit}>
          <label htmlFor={inputId}>Question or search query</label>
          <input id={inputId} value={query} onChange={(event) => setQuery(event.target.value)} required maxLength={2000} />
          <div className="actions">
            <button className="primary" type="submit" disabled={!query.trim()}>Ask</button>
            <button type="submit" value="search" disabled={!query.trim()}>Search passages</button>
            {pending && <button type="button" onClick={() => { answer.reset(); passages.reset(); }}>Cancel</button>}
          </div>
        </form>
        <div className="examples">
          <span>Try a question</span>
          {sampleQuestions.map((question) => (
            <button key={question} type="button" onClick={() => setQuery(question)}>{question}</button>
          ))}
        </div>
      </div>
      {pending && <p role="status">Querying the docs…</p>}
      {error && <p role="alert">{error.message}</p>}
      {answer.result && (answer.result.status === 'error'
        ? <p role="alert">{answer.result.message}</p>
        : <section className="panel" aria-label="Answer" aria-live="polite">
            <h2>{answer.result.status === 'answered' ? 'Answer' : 'Insufficient evidence'}</h2>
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
        ? <section className="panel" aria-label="Search results" aria-live="polite">
            <h2>Search results</h2>
            {passages.result.length === 0 && <p>No passages found.</p>}
            <ol>
              {passages.result.map((passage) => (
                <li key={passage.id}>
                  <strong>{passage.path} · lines {passage.startLine}–{passage.endLine} · score {passage.score.toFixed(2)}</strong>
                  <pre>{passage.text}</pre>
                </li>
              ))}
            </ol>
          </section>
        : <p role="alert">{passages.result.message}</p>)}
    </main>
  );
}
