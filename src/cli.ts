#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { APICallError, LoadAPIKeyError } from 'ai';
import { ask } from './ask.js';
import { isUnsupportedModelCapability, underlyingProviderError } from './capabilities.js';
import { index } from './index-documents.js';
import { search } from './search.js';

const usage = `Usage:
  mdrag index <directory> [--index-path <file>] [--batch-size <n>] [--max-passage-chars <n>]
  mdrag search <query> [--index-path <file>] [--top-k <n>]
  mdrag ask <question> [--index-path <file>] [--top-k <n>]

Set provider, model, and credential environment variables as described in .env.example.
Use --debug to show error stack traces.`;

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

async function run() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      'index-path': { type: 'string' },
      'top-k': { type: 'string' },
      'batch-size': { type: 'string' },
      'max-passage-chars': { type: 'string' },
      debug: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });

  if (values.help || !positionals.length) {
    console.log(usage);
    return;
  }

  const [command, input, ...extra] = positionals;
  if (!['index', 'search', 'ask'].includes(command) || input === undefined || extra.length) throw new Error(usage);

  const indexPath = values['index-path'];
  const topK = values['top-k'] === undefined ? undefined : Number(values['top-k']);
  const result = command === 'index'
    ? await index({
      docsDir: input,
      indexPath,
      batchSize: values['batch-size'] === undefined ? undefined : Number(values['batch-size']),
      maxPassageChars: values['max-passage-chars'] === undefined ? undefined : Number(values['max-passage-chars']),
    })
    : await (command === 'search' ? search : ask)(input, { indexPath, topK });

  if (isUnsupportedModelCapability(result)) {
    console.error(values.debug ? (result.stack ?? result.message) : result.message);
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(result, null, 2));
}

try {
  await run();
} catch (error) {
  const debug = process.argv.slice(2).includes('--debug');
  console.error(debug && error instanceof Error ? error.stack ?? error.message : errorMessage(error));
  process.exitCode = 1;
}
