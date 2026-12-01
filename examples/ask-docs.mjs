import { ask } from 'markdown-rag-toolkit';

const question = process.argv[2] ?? 'How many times does Atlas retry a transient job failure, and how long does it wait?';
const result = await ask(question);
console.log(JSON.stringify(result, null, 2));
