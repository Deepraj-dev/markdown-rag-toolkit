import { fileURLToPath } from 'node:url';
import { index } from 'markdown-rag-toolkit';

const summary = await index({ docsDir: fileURLToPath(new URL('./docs/', import.meta.url)) });
console.log(JSON.stringify(summary, null, 2));
