import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { evaluate } from 'markdown-rag-toolkit';

const { values } = parseArgs({
  options: {
    questions: { type: 'string' },
    'index-path': { type: 'string' },
    'top-k': { type: 'string' },
    'retrieval-only': { type: 'boolean' },
    'judge-provider': { type: 'string' },
    'judge-model': { type: 'string' },
    'judge-base-url': { type: 'string' },
    baseline: { type: 'string' },
  },
});

const questionsPath = values.questions ?? new URL('./questions.json', import.meta.url);
const cases = JSON.parse(await readFile(questionsPath, 'utf8'));
const baseline = values.baseline ? JSON.parse(await readFile(values.baseline, 'utf8')) : undefined;
const judge = values['judge-model'] || values['judge-provider'] || values['judge-base-url']
  ? {
    provider: values['judge-provider'] ?? 'openai',
    model: values['judge-model'] ?? '',
    baseURL: values['judge-base-url'],
  }
  : undefined;

const report = await evaluate(cases, {
  indexPath: values['index-path'],
  topK: values['top-k'] === undefined ? undefined : Number(values['top-k']),
  retrievalOnly: values['retrieval-only'],
  judge,
});

if (report.status === 'error') {
  console.error(report.message);
  process.exitCode = 1;
} else if (baseline !== undefined) {
  if (baseline?.status !== 'evaluated' || baseline.datasetId !== report.datasetId) {
    throw new Error('The baseline must be an evaluation report for the same question dataset.');
  }
  const differences = (previous, current) => previous && current
    ? Object.fromEntries(Object.entries(current).filter(([name]) => name !== 'caseCount').map(([name, value]) => [
      name, typeof previous[name] === 'number' && typeof value === 'number' ? value - previous[name] : null,
    ]))
    : null;

  console.log(JSON.stringify({
    ...report,
    comparison: {
      baselineSettings: baseline.settings,
      retrievalDelta: differences(baseline.retrieval, report.retrieval),
      answerDelta: differences(baseline.answer, report.answer),
    },
  }, null, 2));
} else {
  console.log(JSON.stringify(report, null, 2));
}
