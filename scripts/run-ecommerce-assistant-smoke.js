'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { load, validateSource, revision } = require('./ecommerce-contracts/source');

const caseId = 'TC-AST-002-02';
const prompt = 'Find me a tote bag under INR 2000.';
const product = Object.freeze({
  id: 'groq-smoke-tote',
  name: 'Fictional Canvas Tote Bag',
  category: 'Bags',
  price: 1500,
  stock: 3,
  image_url: '/groq-smoke-tote.webp',
  sizes: [],
  size_stock: [],
});

function reviewedAssistant(website) {
  const websiteRequire = createRequire(path.join(website, 'package.json'));
  const modules = new Map();
  const unusedServerDependencies = new Set([
    'next/server',
    '@supabase/supabase-js',
    '../rateLimit',
    './catalogStore',
    '@/lib/supabaseConfig',
    '@/lib/diagnostics',
  ]);

  function loadAssistantModule(file) {
    if (modules.has(file)) return modules.get(file);
    const result = load(file, requireDependency, {}, { root: website });
    modules.set(file, result);
    return result;

    function requireDependency(name) {
      if (file === 'src/lib/assistant/handler.ts') {
        if (name === 'openai') return websiteRequire(name);
        if (unusedServerDependencies.has(name)) return Object.freeze({});
      }
      if (name.startsWith('.')) {
        const candidate = path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
        if (
          candidate.startsWith('src/lib/assistant/') ||
          ['src/lib/categories', 'src/lib/productTypes'].includes(candidate)
        ) {
          return loadAssistantModule(candidate + '.ts');
        }
      }
      throw new Error('Unexpected assistant smoke dependency: ' + name);
    }
  }

  const { createGroqClient, defaultDeps } = loadAssistantModule('src/lib/assistant/handler.ts');
  const { runAssistant, FALLBACK_REPLY } = loadAssistantModule('src/lib/assistant/chat.ts');
  return { createGroqClient, model: defaultDeps.model(), runAssistant, FALLBACK_REPLY };
}

async function exerciseAssistant(assistant, client, evidence) {
  const searchCalls = new Set();
  const signal = AbortSignal.timeout(35_000);
  const result = await assistant.runAssistant(
    {
      responses: {
        async create(params, options) {
          if (evidence.requests >= 5) throw new Error('Assistant smoke request budget exhausted');
          evidence.requests += 1;
          for (const entry of params.input) {
            if (entry.type !== 'function_call_output' || !searchCalls.has(entry.call_id)) continue;
            const output = JSON.parse(entry.output);
            evidence.sentFixtureToolOutput ||=
              output.products?.some(({ id }) => id === product.id) === true;
          }
          const response = await client.responses.create(params, options);
          const calls = response.output.filter((item) => item.type === 'function_call');
          for (const call of calls) {
            if (call.name === 'searchProducts' && call.call_id) searchCalls.add(call.call_id);
          }
          evidence.calledSearch = searchCalls.size > 0;
          if (!calls.length) {
            evidence.finalModelReply =
              Boolean(response.output_text?.trim()) ||
              response.output.some(
                (item) =>
                  item.type === 'message' &&
                  item.content?.some((part) => part.type === 'output_text' && part.text?.trim()),
              );
          }
          return response;
        },
      },
    },
    assistant.model,
    [{ role: 'user', content: prompt }],
    {
      store: { listProducts: async () => [product] },
      authenticated: false,
      cart: [],
      lastUserMessage: prompt,
      signal,
    },
  );
  evidence.groundedCard =
    result.products.length === 1 &&
    result.products.every(
      (card) =>
        card.id === product.id && card.name === product.name && card.price === product.price,
    );
  evidence.nonFallback = Boolean(result.reply.trim()) && result.reply !== assistant.FALLBACK_REPLY;
  evidence.noCartActions = result.actions.length === 0;
  if (
    !evidence.calledSearch ||
    !evidence.sentFixtureToolOutput ||
    !evidence.finalModelReply ||
    !evidence.groundedCard ||
    !evidence.nonFallback ||
    !evidence.noCartActions
  ) {
    throw new Error('Groq exchange did not satisfy the reviewed smoke assertions');
  }
}

async function main([source, output, ...rest] = process.argv.slice(2)) {
  if (!source || !output || rest.length) {
    throw new Error(
      'Usage: test:ecommerce:assistant:live -- <clean-pinned-website> <new-evidence-directory>',
    );
  }
  const website = validateSource(source);
  const directory = path.resolve(output);
  fs.mkdirSync(path.dirname(directory), { recursive: true });
  fs.mkdirSync(directory);
  const evidence = {
    caseId,
    websiteRevision: revision,
    status: 'blocked',
    model: null,
    fixture: { id: product.id, priceInr: product.price, stock: product.stock },
    requests: 0,
    checkedAt: new Date().toISOString(),
  };
  const apiKey = process.env.GROQ_API_KEY?.trim();
  try {
    if (!apiKey) {
      evidence.reason = 'GROQ_API_KEY is missing from the smoke runner environment';
      return 2;
    }
    evidence.status = 'failed';
    const assistant = reviewedAssistant(website);
    evidence.model = assistant.model;
    const client = assistant
      .createGroqClient({ GROQ_API_KEY: apiKey })
      .withOptions({ logLevel: 'off' });
    await exerciseAssistant(assistant, client, evidence);
    evidence.status = 'passed';
    return 0;
  } catch (error) {
    evidence.reason = 'Assistant provider exchange or smoke assertions failed';
    if (Number.isInteger(error.status)) evidence.providerHttpStatus = error.status;
    return 1;
  } finally {
    fs.writeFileSync(
      path.join(directory, 'result.json'),
      JSON.stringify(evidence, null, 2) + '\n',
      {
        flag: 'wx',
      },
    );
    console.log(`${caseId} ${evidence.status}. Evidence: ${directory}`);
  }
}

if (require.main === module) {
  main()
    .then((code) => (process.exitCode = code))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}

module.exports = { exerciseAssistant, reviewedAssistant };
