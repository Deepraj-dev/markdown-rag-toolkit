# Changelog

## 0.1.0

Initial public release of Markdown RAG Toolkit.

- Convert PDF, DOCX, HTML, CSV, or plain text to Markdown and index heading-based passages locally.
- Find relevant passages by semantic similarity and generate answers with validated quotes, file paths, and line ranges.
- Configure generation and embeddings independently with OpenAI, Claude for generation, Google Gemini, and OpenAI-compatible endpoints.
- Register custom tools with validated arguments and optional approval. Evaluate retrieval and answers against a labeled dataset.
- Use the `mdrag` CLI, Node.js API, browser client, React hooks, or Next.js App Router adapter. The Atlas Docs Search example shows how to use the package in a complete Next.js app.
- Requires Node.js 22 or later. PDF conversion requires Node.js 22.3 or later. See the README for provider configuration and usage.
