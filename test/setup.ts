if (process.env.MDRAG_RUN_OPENAI_INTEGRATION !== '1') {
  const providerSettings = [
    'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'ANTHROPIC_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'OPENAI_COMPATIBLE_API_KEY',
  ];
  for (const name of Object.keys(process.env)) {
    if (providerSettings.includes(name) || /^MDRAG_(GENERATION|EMBEDDING)_/.test(name)) delete process.env[name];
  }
  globalThis.fetch = async () => { throw new Error('Network requests must be mocked in the credential-free tests.'); };
}
