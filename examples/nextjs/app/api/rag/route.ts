import { createRagRoute } from 'markdown-rag-toolkit/next';

export const runtime = 'nodejs';
export const POST = createRagRoute({ indexPath: '.mdrag/index.json', topK: 3 });
