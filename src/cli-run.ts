import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname } from 'node:path';
import { parseArgs } from 'node:util';
import { APICallError, LoadAPIKeyError } from 'ai';
import { z } from 'zod';
import { ask } from './ask.js';
import { isUnsupportedModelCapability, underlyingProviderError } from './capabilities.js';
import { convertToMarkdown } from './convert.js';
import { evaluate } from './evaluate.js';
import { index } from './index-documents.js';
import { isModelProvider } from './models.js';
import { search } from './search.js';

const usage = `Usage:
  mdrag convert <file> [--output <markdown-file>]
  mdrag index <directory> [--index-path <file>] [--batch-size <n>] [--max-passage-chars <n>]
  mdrag search <query> [--index-path <file>] [--top-k <n>]
  mdrag ask <question> [--index-path <file>] [--top-k <n>]
  mdrag evaluate <questions.json> [--index-path <file>] [--top-k <n>]
                 [--retrieval-only] [--judge-model <model>] [--judge-provider <provider>]
                 [--judge-base-url <url>] [--baseline <report.json>]

Convert supports PDF, DOCX, HTML, CSV, TXT, and Markdown without credentials.
For AI commands, set model and credential environment variables as described in .env.example.
Use --debug to show error stack traces.`;

const metricValues = z.record(z.string(), z.number().nullable());
const baselineSchema = z.object({
  status: z.literal('evaluated'),
  datasetId: z.string(),
  settings: z.record(z.string(), z.unknown()),
  retrieval: metricValues,
  answer: metricValues.nullable(),
});

async function readJson(path: string, label: string) {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (error) {
    throw new Error(`Cannot read the ${label} file "${path}". Check the path and file permissions.`, { cause: error });
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`The ${label} file "${path}" is not valid JSON.`, { cause: error });
  }
}

function differences(
  previous: Record<string, number | null> | null,
  current: Record<string, number | null> | null,
) {
  if (!previous || !current) return null;
  return Object.fromEntries(Object.entries(current).filter(([name]) => name !== 'caseCount').map(([name, value]) => [
    name, typeof previous[name] === 'number' && value !== null ? value - previous[name] : null,
  ]));
}

function errorMessage(error: unknown): string {
  const cause = underlyingProviderError(error);
  if (LoadAPIKeyError.isInstance(cause)) return cause.message;
  if (APICallError.isInstance(cause)) {
    switch (cause.statusCode) {
      case 401:
      case 403:
        return 'Provider authentication or access failed. Check your API key and model permissions.';
      case 429:
        return 'Provider rate limit or quota exceeded. Retry later or check your account limits.';
      case undefined:
        return 'Could not reach the provider. Check the endpoint and your network connection.';
      default:
        return `Provider request failed (HTTP ${cause.statusCode}). Use --debug for details.`;
    }
  }
  return error instanceof Error ? error.message : String(error);
}

const options = {
  'index-path': { type: 'string' },
  'top-k': { type: 'string' },
  'batch-size': { type: 'string' },
  'max-passage-chars': { type: 'string' },
  output: { type: 'string', short: 'o' },
  questions: { type: 'string' },
  'retrieval-only': { type: 'boolean' },
  'judge-provider': { type: 'string' },
  'judge-model': { type: 'string' },
  'judge-base-url': { type: 'string' },
  baseline: { type: 'string' },
  debug: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
} as const;

type Values = ReturnType<typeof parseArgs<{ options: typeof options }>>['values'];

async function evaluateFile(path: string, values: Values, indexPath?: string, topK?: number) {
  const cases = await readJson(path, 'questions');
  const baseline = values.baseline
    ? baselineSchema.safeParse(await readJson(values.baseline, 'baseline'))
    : undefined;
  if (baseline && !baseline.success) {
    throw new Error('The baseline must be a JSON report produced by mdrag evaluate.', { cause: baseline.error });
  }

  const model = values['judge-model'];
  const baseURL = values['judge-base-url'];
  const provider = values['judge-provider'] ?? 'openai';
  if (!isModelProvider(provider)) throw new Error(`Unknown judge provider "${provider}". Choose openai, anthropic, google, or openai-compatible.`);
  if (!model && (values['judge-provider'] || baseURL)) throw new Error('Set --judge-model when selecting a judge provider or endpoint.');

  const report = await evaluate(cases, {
    indexPath,
    topK,
    retrievalOnly: values['retrieval-only'],
    judge: model ? { provider, model, baseURL } : undefined,
  });

  if (report.status === 'error' || !baseline) return report;
  if (baseline.data.datasetId !== report.datasetId) {
    throw new Error('The baseline must be an evaluation report for the same question dataset.');
  }
  return {
    ...report,
    comparison: {
      baselineSettings: baseline.data.settings,
      retrievalDelta: differences(baseline.data.retrieval, report.retrieval),
      answerDelta: differences(baseline.data.answer, report.answer),
    },
  };
}

function numberOption(value?: string): number | undefined {
  return value === undefined ? undefined : Number(value);
}

async function convertFile(input: string, output?: string): Promise<void> {
  if (output !== undefined && !['.md', '.markdown'].includes(extname(output).toLowerCase())) {
    throw new Error('--output must be a path ending in .md or .markdown.');
  }
  const { markdown, warnings } = await convertToMarkdown(input);
  if (output === undefined) {
    process.stdout.write(markdown);
  } else {
    try {
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, markdown, { flag: 'wx' });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
        throw new Error(`Output file "${output}" already exists. Choose a different --output path.`, { cause: error });
      }
      throw error;
    }
  }
  for (const warning of warnings) console.error(`Warning: ${warning}`);
}

async function runCommand(args: readonly string[]): Promise<number> {
  const { positionals, values } = parseArgs({ args: [...args], allowPositionals: true, options });

  if (values.help || !positionals.length) {
    console.log(usage);
    return 0;
  }

  const [command, input, ...extra] = positionals;
  if (extra.length) throw new Error(usage);
  if (command !== 'convert' && values.output !== undefined) throw new Error('--output is only available for mdrag convert.');
  const indexPath = values['index-path'];
  const topK = numberOption(values['top-k']);

  let result;
  switch (command) {
    case 'convert':
      if (input === undefined) throw new Error(usage);
      await convertFile(input, values.output);
      return 0;
    case 'index':
      if (input === undefined) throw new Error(usage);
      result = await index({
        docsDir: input,
        indexPath,
        batchSize: numberOption(values['batch-size']),
        maxPassageChars: numberOption(values['max-passage-chars']),
      });
      break;
    case 'search':
    case 'ask':
      if (input === undefined) throw new Error(usage);
      result = await (command === 'search' ? search : ask)(input, { indexPath, topK });
      break;
    case 'evaluate': {
      const path = input ?? values.questions;
      if (path === undefined || (input !== undefined && values.questions !== undefined)) throw new Error(usage);
      result = await evaluateFile(path, values, indexPath, topK);
      break;
    }
    default:
      throw new Error(usage);
  }

  if (isUnsupportedModelCapability(result)) {
    console.error(values.debug ? (result.stack ?? result.message) : result.message);
    return 1;
  }
  console.log(JSON.stringify(result, null, 2));
  return 0;
}

export async function runCli(args: readonly string[]): Promise<number> {
  try {
    return await runCommand(args);
  } catch (error) {
    const debug = args.includes('--debug');
    console.error(debug && error instanceof Error ? error.stack ?? error.message : errorMessage(error));
    return 1;
  }
}
