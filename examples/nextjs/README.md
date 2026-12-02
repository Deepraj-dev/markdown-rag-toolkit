# Atlas Docs Search

A runnable Next.js App Router app with a Markdown corpus, semantic search, and cited answers. It uses `createRagRoute()` on the server and `useRagAsk()` and `useRagSearch()` in the browser.

## Run from the toolkit checkout

Use Node.js 22 or later. From the root of the toolkit repository, build an npm archive and install it in the example.

```sh
npm install
package_dir=$(mktemp -d)
npm pack --pack-destination "$package_dir"
cd examples/nextjs
npm install --no-save --no-package-lock "$package_dir/markdown-rag-toolkit-0.1.0.tgz"
cp .env.example .env.local
```

Set `OPENAI_API_KEY` in `.env.local` for the default embedding and generation models. Then build the local index and start the development server.

```sh
npm run index:docs
npm run dev
```

Open [localhost:3000](http://localhost:3000). Try “How many times does Atlas retry?” in both modes. **Ask** returns a cited answer. **Search passages** returns scored text with source lines. Try “Which cloud region stores backups?” to see how the UI handles insufficient evidence.

If the toolkit version in `package.json` is available on npm, you can install it and the app dependencies with `npm install` from the example directory.

## Where to make changes

| File | Purpose |
| --- | --- |
| `docs/` | Markdown corpus. Rerun `npm run index:docs` after editing it. |
| `app/api/rag/route.ts` | Next.js POST route with the server-side index path and default result count. |
| `app/page.tsx` | React UI for asking, searching, displaying citations, and cancelling a request. |

For a production build, run `npm run build` and `npm start`. The server needs the model provider environment variables and the generated `.mdrag/index.json`. Use an index appropriate for the audience allowed to call the route.
