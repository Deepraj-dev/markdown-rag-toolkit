import assert from 'node:assert/strict';

globalThis.fetch = async (url, request) => {
  assert.equal(new Headers(request.headers).get('authorization'), 'Bearer cli-fixture');
  const body = JSON.parse(request.body);

  if (url === 'https://api.openai.com/v1/embeddings') {
    return Response.json({
      data: body.input.map((text, index) => ({
        index,
        embedding: /retr(?:ies|y)/i.test(text) ? [1, 0] : [0, 1],
      })),
    });
  }

  assert.equal(url, 'https://api.openai.com/v1/chat/completions');
  assert.notEqual(process.env.MDRAG_TEST_NO_GENERATION, '1', 'Retrieval-only should not call generation');
  const prompt = JSON.parse(body.messages.find(({ role }) => role === 'user').content);
  let output;
  if (prompt.expectedFacts) {
    assert.equal(body.model, 'gpt-4.1');
    output = { facts: prompt.expectedFacts.map(({ id }) => ({ id, status: 'present' })) };
  } else if (prompt.question.includes('cloud region')) {
    output = { status: 'insufficient_evidence', claims: [] };
  } else {
    const source = prompt.passages.find(({ headingPath }) => headingPath.at(-1) === 'Retries');
    assert.ok(source);
    output = { status: 'answered', claims: [{
      text: 'Atlas retries twice.', citations: [{ sourceId: source.sourceId, quote: 'Atlas retries twice.' }],
    }] };
  }
  return Response.json({
    choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(output) }, finish_reason: 'stop' }],
  });
};
