import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';

const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) loadEnvFile(envFile);

if (!process.env.OPENAI_API_KEY?.trim()) {
  console.error('Set OPENAI_API_KEY in your environment or project .env to run the live OpenAI test.');
  process.exitCode = 1;
} else {
  const vitest = fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url));
  const run = spawnSync(process.execPath, [vitest, 'run', 'test/openai.integration.test.ts'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, MDRAG_RUN_OPENAI_INTEGRATION: '1' },
    stdio: 'inherit',
  });
  if (run.error) throw run.error;
  process.exitCode = run.status ?? 1;
}
