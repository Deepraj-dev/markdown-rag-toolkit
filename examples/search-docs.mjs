import { search } from 'markdown-rag-toolkit';

const query = process.argv[2] ?? 'How does the runner retry transient job failures?';
const results = await search(query, { topK: 3 });
console.log(JSON.stringify(results, null, 2));
