import * as Tabs from '@radix-ui/react-tabs';
import { CodeBlock } from './code-block';

const providers = [
  { id: 'openai', label: 'OpenAI', model: 'gpt-4.1-mini' },
  { id: 'anthropic', label: 'Claude', model: 'claude-sonnet-4-6' },
  { id: 'google', label: 'Gemini', model: 'gemini-2.5-flash' },
  { id: 'openai-compatible', label: 'Compatible', model: 'your-json-schema-model', baseURL: 'http://localhost:11434/v1' },
];

export function ProviderExamples() {
  return <Tabs.Root defaultValue="anthropic">
    <Tabs.List className="provider-tabs" aria-label="Generation provider">
      {providers.map(({ id, label }) => <Tabs.Trigger className="provider-tab" key={id} value={id}>{label}</Tabs.Trigger>)}
    </Tabs.List>
    {providers.map(({ id, model, baseURL }) => <Tabs.Content value={id} key={id}>
      <CodeBlock code={`import { ask } from 'markdown-rag-toolkit';

const result = await ask('How many retries?', {
  generation: {
    provider: '${id}',
    model: '${model}',${baseURL ? `\n    baseURL: '${baseURL}',` : ''}
  },
  embedding: {
    provider: 'openai',
    model: 'text-embedding-3-small',
  },
});

if (result.status === 'error') throw new Error(result.message);
console.log(result.answer);`} />
    </Tabs.Content>)}
  </Tabs.Root>;
}
