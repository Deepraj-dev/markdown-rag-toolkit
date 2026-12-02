# Atlas Docs Search

A runnable Next.js App Router app with a Markdown corpus, semantic search, and cited answers. It uses `createRagRoute()` on the server and `useRagAsk()` and `useRagSearch()` in the browser.

## Run the example

Use Node.js 22 or later. Run these commands from this example directory to install the app and the published toolkit.

```sh
npm install
cp .env.example .env.local
```

Set `OPENAI_API_KEY` in `.env.local` for the default embedding and generation models. Then build the local index and start the development server.

```sh
npm run index:docs
npm run dev
```

Open [localhost:3000](http://localhost:3000). Try “How many times does Atlas retry?” in both modes. **Ask** returns a cited answer. **Search passages** returns scored text with source lines. Try “Which cloud region stores backups?” to see how the UI handles insufficient evidence.

If you copied this example from an npm install, add `.env.local`, `.mdrag/`, `.next/`, and `node_modules/` to `.gitignore` before committing it.

## Where to make changes

| File | Purpose |
| --- | --- |
| `docs/` | Markdown corpus. Rerun `npm run index:docs` after editing it. |
| `app/api/rag/route.ts` | Next.js POST route with the server-side index path and default result count. |
| `app/page.tsx` | React UI for asking, searching, displaying citations, and cancelling a request. |

For a production build, run `npm run build` and `npm start`. The server needs the model provider environment variables and the generated `.mdrag/index.json`. Use an index appropriate for the audience allowed to call the route.
