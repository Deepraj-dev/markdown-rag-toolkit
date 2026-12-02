# Next.js App Router example

Copy `app/api/rag/route.ts` and `app/page.tsx` into a Next.js App Router application with a Node.js runtime. Install `markdown-rag-toolkit` and use React 18 or 19. The route uses request-time rendering, so run it on a Next.js server rather than as a static export.

1. Put one or more Markdown files in `docs/` and configure your providers in the app's `.env.local`. For the default models, set `OPENAI_API_KEY`.
2. Build the index from the app root with `node --env-file=.env.local node_modules/markdown-rag-toolkit/dist/cli.js index ./docs`.
3. Start the Next.js app with `npm run dev` and open [localhost:3000](http://localhost:3000).

**Ask** generates a cited answer and lets you expand the retrieved passages. **Search passages** returns ranked sources using the embedding model. Settings such as credentials, models, and the index path belong to the server route. Use a document index appropriate for the audience allowed to call the route.
