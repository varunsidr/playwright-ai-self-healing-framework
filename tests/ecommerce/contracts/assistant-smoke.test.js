'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { source } = require('../../../scripts/ecommerce-contracts/source');
const {
  exerciseAssistant,
  reviewedAssistant,
} = require('../../../scripts/run-ecommerce-assistant-smoke');

test('assistant smoke verifies the SDK round trip and rejects a missing final reply', async () => {
  const assistant = reviewedAssistant(source());
  for (const finalText of ['Here is your tote.', '']) {
    const evidence = { requests: 0 };
    const client = assistant.createGroqClient({ GROQ_API_KEY: 'fixture-key' }).withOptions({
      logLevel: 'off',
      async fetch(url, options) {
        assert.equal(String(url), 'https://api.groq.com/openai/v1/responses');
        assert.equal(new Headers(options.headers).get('authorization'), 'Bearer fixture-key');
        const output =
          evidence.requests === 1
            ? [
                {
                  type: 'function_call',
                  name: 'searchProducts',
                  arguments: '{"query":"tote"}',
                  call_id: 'fixture-search',
                },
              ]
            : [
                {
                  type: 'message',
                  role: 'assistant',
                  content: [{ type: 'output_text', text: finalText }],
                },
              ];
        return Response.json({ id: 'fixture-response', object: 'response', output });
      },
    });
    const execution = exerciseAssistant(assistant, client, evidence);
    if (finalText) await execution;
    else await assert.rejects(execution, /did not satisfy the reviewed smoke assertions/);
    assert.equal(evidence.requests, 2);
    assert.equal(evidence.sentFixtureToolOutput, true);
    assert.equal(evidence.groundedCard, true);
    assert.equal(evidence.finalModelReply, Boolean(finalText));
  }
});
