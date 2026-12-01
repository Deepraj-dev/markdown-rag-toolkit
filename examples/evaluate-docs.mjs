import { fileURLToPath } from 'node:url';
import { runCli } from '../dist/cli-run.js';

const args = process.argv.slice(2);
const hasQuestions = args.some((arg) => arg === '--questions' || arg.startsWith('--questions='));
const defaults = hasQuestions ? [] : [fileURLToPath(new URL('./questions.json', import.meta.url))];
process.exitCode = await runCli(['evaluate', ...defaults, ...args]);
