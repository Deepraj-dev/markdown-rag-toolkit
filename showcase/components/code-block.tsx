import { codeToHtml } from 'shiki';
import { CodeWindow } from './code-window';

const languages = { TypeScript: 'tsx', Shell: 'bash', JSON: 'json', Markdown: 'markdown' } as const;
type CodeLanguage = keyof typeof languages;

export async function CodeBlock({ code, language = 'TypeScript', filename }: {
  code: string; language?: CodeLanguage; filename?: string;
}) {
  // These snippets are authored in the repo. Shiki escapes the source before highlighting it.
  const highlighted = await codeToHtml(code, {
    lang: languages[language],
    themes: { light: 'github-light', dark: 'github-dark-dimmed' },
    defaultColor: false,
  });
  return <CodeWindow code={code} label={filename ?? language}>
    <div dangerouslySetInnerHTML={{ __html: highlighted }} />
  </CodeWindow>;
}
