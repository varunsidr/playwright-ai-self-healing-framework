'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const runtime = require('../ecommerce-repair/runtime');
const { validateSource, revision } = require('../ecommerce-contracts/source');
const { nativeEnvironment } = require('../run-ecommerce-native');

const root = path.resolve(__dirname, '../..');
const migration = 'supabase_purchase_safeguards_migration.sql';
const suite = 'scripts/purchase.test.mjs';
const mutations = [
  {
    id: 'checkout-total-ignores-quantity',
    requirement: 'CHK-06',
    before: 'v_total := v_total + v_product.price * v_quantity;',
    after: 'v_total := v_total + v_product.price;',
    check: 'sized orders snapshot options and share stock across colors, preserving aggregate',
    expected: 7500,
    actual: 5000,
  },
  {
    id: 'checkout-sized-stock-decrements-once-per-line',
    requirement: 'CHK-06',
    before: 'UPDATE public.product_size_stock SET stock = stock - v_quantity',
    after: 'UPDATE public.product_size_stock SET stock = stock - 1',
    check: 'sized orders snapshot options and share stock across colors, preserving aggregate',
    expected: 0,
    actual: 1,
  },
  {
    id: 'checkout-total-rounds-away-cents',
    requirement: 'CHK-05',
    before: 'v_total := v_total + v_product.price * v_quantity;',
    after: 'v_total := v_total + round(v_product.price * v_quantity);',
    check: 'identical replay returns the original order even after the last unit is gone',
    expected: 999.5,
    actual: 1000,
  },
];

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

function mutate(sql, { id, before, after }) {
  const parts = sql.split(before);
  if (parts.length !== 2 || before === after)
    throw new Error(`Mutation ${id} does not match exactly one changed location`);
  return parts.join(after);
}

function classify(events, exitCode, suiteFile, baselineNames, mutation) {
  const summaries = events.filter(({ type }) => type === 'test:summary');
  const summary = summaries[0];
  const checks = events.filter(({ type }) => type !== 'test:summary');
  const names = checks.map(({ name }) => name).sort();
  const failures = checks.filter(({ type }) => type === 'test:fail');
  const execution = { names, failures, counts: summary?.counts };
  if (
    summaries.length !== 1 ||
    !checks.length ||
    new Set(names).size !== names.length ||
    checks.some(
      ({ type, file, nesting, failureType }) =>
        file !== suiteFile ||
        nesting !== 0 ||
        (type !== 'test:pass' && (type !== 'test:fail' || failureType !== 'testCodeFailure')),
    ) ||
    (baselineNames && JSON.stringify(names) !== JSON.stringify(baselineNames)) ||
    summary.counts?.tests !== checks.length ||
    summary.counts.failed !== failures.length ||
    summary.counts.passed !== checks.length - failures.length ||
    ['cancelled', 'skipped', 'todo'].some((key) => summary.counts[key] !== 0) ||
    summary.success !== (failures.length === 0) ||
    exitCode !== (summary.success ? 0 : 1)
  )
    return {
      ...execution,
      outcome: 'invalid',
      reason: 'Incomplete or inconsistent test execution',
    };

  if (!failures.length) return { ...execution, outcome: mutation ? 'survived' : 'passed' };
  if (
    mutation &&
    failures.some(
      ({ name, assertion }) =>
        name === mutation.check &&
        assertion?.operator === 'strictEqual' &&
        assertion.expected === mutation.expected &&
        assertion.actual === mutation.actual,
    )
  )
    return { ...execution, outcome: 'detected' };
  return {
    ...execution,
    outcome: 'invalid',
    reason: mutation ? 'The intended assertion failure was absent' : 'The clean baseline failed',
  };
}

async function runSuite(website, output, label, baselineNames, mutation) {
  const suiteFile = path.join(website, suite);
  const eventsFile = path.join(output, `${label}.jsonl`);
  const execution = await runtime.run(
    process.execPath,
    [
      '--test',
      '--test-reporter',
      pathToFileURL(path.join(__dirname, 'mutation-reporter.js')).href,
      '--test-reporter-destination',
      eventsFile,
      '--test-reporter',
      'spec',
      '--test-reporter-destination',
      'stdout',
      suiteFile,
    ],
    website,
    path.join(output, `${label}.log`),
    { env: nativeEnvironment(), timeout: 120000 },
  );
  try {
    const events = fs.readFileSync(eventsFile, 'utf8').trim().split('\n').map(JSON.parse);
    return classify(events, execution.code, suiteFile, baselineNames, mutation);
  } catch (error) {
    return {
      outcome: 'invalid',
      reason: `Could not read structured test results: ${error.message}`,
    };
  }
}

async function main(args = process.argv.slice(2)) {
  if (args.length !== 2)
    throw new Error(
      'Usage: evaluate:ecommerce:mutations -- <clean-pinned-website> <new-evidence-directory>',
    );
  const source = fs.realpathSync(validateSource(args[0]));
  const output = path.resolve(args[1]);
  const relative = path.relative(source, output);
  if (
    !relative ||
    (!path.isAbsolute(relative) && !relative.startsWith('..' + path.sep) && relative !== '..')
  )
    throw new Error('Keep evaluation evidence outside the website checkout');
  const result = {
    schemaVersion: 1,
    websiteRevision: revision,
    frameworkRevision: runtime.command('git', ['rev-parse', 'HEAD'], root),
    environment: 'native-purchase-suite-in-memory-postgresql',
    status: 'blocked',
    baseline: null,
    trials: [],
  };
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.mkdirSync(output);
  const tempRoot = fs.realpathSync(os.tmpdir());
  const workspace = fs.mkdtempSync(path.join(tempRoot, 'zeouf-mutations-'));
  const website = path.join(workspace, 'website');
  try {
    runtime.command(
      'git',
      [
        'clone',
        '--quiet',
        '--no-hardlinks',
        '--config',
        'core.autocrlf=false',
        '--no-checkout',
        source,
        website,
      ],
      root,
    );
    runtime.command(
      'git',
      ['-c', 'core.hooksPath=.disabled-hooks', 'checkout', '--quiet', '--detach', revision],
      website,
    );
    const install = await runtime.run(
      process.execPath,
      [runtime.npmCli(), 'ci', '--ignore-scripts', '--no-audit', '--no-fund'],
      website,
      path.join(output, 'website-install.log'),
      { env: nativeEnvironment() },
    );
    if (install.code !== 0) throw new Error('Website dependency installation failed');
    const migrationFile = path.join(website, migration);
    const original = fs.readFileSync(migrationFile, 'utf8');
    const suiteHash = () => hash(fs.readFileSync(path.join(website, suite)));
    result.inputs = {
      [migration]: hash(original),
      [suite]: suiteHash(),
      'package-lock.json': hash(fs.readFileSync(path.join(website, 'package-lock.json'))),
      'mutation.js': hash(fs.readFileSync(__filename)),
      'mutation-reporter.js': hash(fs.readFileSync(path.join(__dirname, 'mutation-reporter.js'))),
    };
    result.baseline = await runSuite(website, output, 'baseline');
    if (result.baseline.outcome !== 'passed')
      throw new Error('The clean native purchase suite did not pass');
    for (const mutation of mutations) {
      const trial = {
        id: mutation.id,
        requirement: mutation.requirement,
        check: mutation.check,
        expectedAssertion: {
          operator: 'strictEqual',
          expected: mutation.expected,
          actual: mutation.actual,
        },
      };
      try {
        if (!result.baseline.names.includes(mutation.check))
          throw new Error('Intended check is absent from the baseline');
        const altered = mutate(original, mutation);
        fs.writeFileSync(migrationFile, altered);
        const diff = runtime.command(
          'git',
          ['diff', '--no-ext-diff', '--no-textconv', '--', migration],
          website,
          { raw: true },
        );
        if (!diff) throw new Error('The trial has no application source diff');
        const patch = `${mutation.id}.patch`;
        fs.writeFileSync(path.join(output, patch), diff);
        Object.assign(trial, {
          patch,
          patchSha256: hash(diff),
          mutatedSourceSha256: hash(altered),
        });
        Object.assign(
          trial,
          await runSuite(website, output, mutation.id, result.baseline.names, mutation),
        );
        if (suiteHash() !== result.inputs[suite])
          throw new Error('The website test source changed during the trial');
      } catch (error) {
        Object.assign(trial, { outcome: 'invalid', reason: error.message });
      } finally {
        result.trials.push(trial);
        fs.writeFileSync(migrationFile, original);
      }
    }
    validateSource(website);
    validateSource(source);
    result.status = result.trials.every(({ outcome }) => outcome === 'detected')
      ? 'passed'
      : 'failed';
  } catch (error) {
    result.reason = error.message;
  } finally {
    const detected = result.trials.filter(({ outcome }) => outcome === 'detected').length;
    const survived = result.trials.filter(({ outcome }) => outcome === 'survived').length;
    result.measurements = {
      detected,
      survived,
      invalid: result.trials.length - detected - survived,
      detectionRate: detected + survived ? detected / (detected + survived) : null,
    };
    try {
      if (path.dirname(fs.realpathSync(workspace)) !== tempRoot)
        throw new Error('Temporary checkout directory is outside the expected parent');
      fs.rmSync(workspace, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      result.status = 'blocked';
      result.cleanupError = error.message;
    }
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  }
  console.log(
    `Checkout mutation evaluation: ${result.status}; ${result.measurements.detected}/${mutations.length} detected. Evidence: ${output}`,
  );
  if (result.reason) console.error(result.reason);
  return result;
}

if (require.main === module)
  main()
    .then((result) => {
      if (result.status !== 'passed') process.exitCode = 1;
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });

module.exports = { classify, mutate };
