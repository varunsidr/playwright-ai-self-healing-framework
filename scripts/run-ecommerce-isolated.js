'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const runtime = require('./ecommerce-repair/runtime');
const { collectChecks, checkOutcome } = require('./build-ecommerce-monitoring');
const { revision: reviewedRevision } = require('./ecommerce-contracts/source');
const root = path.resolve(__dirname, '..');

async function startFixtureCatalog(products) {
  const byId = new Map(products.map((product) => [product.id, product]));
  const catalog = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const matches = /^eq\.(.+)$/.exec(url.searchParams.get('id') || '');
    if (request.method !== 'GET' || url.pathname !== '/rest/v1/products' || !matches) {
      response.writeHead(404).end();
      return;
    }
    const product = byId.get(matches[1]);
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(product ? [product] : []));
  });
  await new Promise((resolve, reject) => {
    catalog.once('error', reject);
    catalog.listen(0, '127.0.0.1', resolve);
  });
  return catalog;
}

async function main(args = process.argv.slice(2)) {
  const [websiteArgument, outputArgument, mode] = args;
  const performance = mode === '--performance';
  if (
    !websiteArgument ||
    !outputArgument ||
    (args.length !== 2 && !(args.length === 3 && performance))
  )
    throw new Error(
      'Usage: test:ecommerce:isolated -- <clean-Zeouf-checkout> <new-evidence-directory> [--performance]',
    );
  const source = path.resolve(websiteArgument);
  const output = path.resolve(outputArgument);
  if (fs.existsSync(output))
    throw new Error('Use a new evidence directory; previous results are retained.');
  const revision = runtime.command('git', ['rev-parse', 'HEAD'], source);
  if (performance && revision !== reviewedRevision)
    throw new Error('QA performance requires the reviewed Zeouf revision ' + reviewedRevision);
  if (runtime.command('git', ['status', '--porcelain', '--untracked-files=no'], source))
    throw new Error('The Zeouf source checkout must be clean.');
  fs.mkdirSync(output, { recursive: true });
  // Next's generated filenames exceed Windows MAX_PATH under a long repository path.
  const website = path.join(runtime.makeWorkspace(), 'website');
  const result = {
    schemaVersion: 1,
    status: 'preparing',
    websiteRevision: revision,
    websiteWorkspace: website,
    environment: performance ? 'isolated-qa-performance' : 'isolated-browser-fixture',
  };
  let server;
  let catalog;
  try {
    runtime.command('git', ['clone', '--quiet', '--no-hardlinks', source, website], root);
    runtime.command('git', ['checkout', '--quiet', '--detach', revision], website);
    // A copied .env could override placeholder configuration. Refuse it before installing or building.
    const envFiles = fs
      .readdirSync(website)
      .filter((file) => /^\.env(?:\.|$)/.test(file) && file !== '.env.example');
    if (envFiles.length) throw new Error('Isolated checkout contains environment files.');
    const { allProducts } = require(path.join(website, 'scripts/products-data.js'));
    const selected = {
      sized: allProducts.find((product) => product.name === 'Brown Twist Blouse'),
      soldOut: allProducts.find(
        (product) => product.image_url === '/demo-products/womens-dress/05.jpg',
      ),
      unsized: allProducts.find(
        (product) =>
          product.category?.startsWith("Women's") &&
          !product.sizes?.length &&
          Number(product.stock) > 0,
      ),
    };
    if (Object.values(selected).some((product) => !product))
      throw new Error('Website revision lacks the reviewed fixture products.');
    for (const [name, product] of Object.entries(selected)) {
      selected[name] = { ...product, id: randomUUID() };
    }
    const productsFile = path.join(output, 'products.json');
    fs.writeFileSync(productsFile, JSON.stringify(selected, null, 2) + '\n');
    await runtime.install(website, output, 'website');
    const contracts = await runtime.run(
      process.execPath,
      [
        path.join(root, 'scripts/run-ecommerce-contracts.js'),
        website,
        path.join(output, 'contracts'),
      ],
      root,
      path.join(output, 'contracts-runner.log'),
    );
    if (contracts.code !== 0)
      throw new Error('Local checkout/review contracts failed; inspect contracts/contracts.log.');
    result.contracts = JSON.parse(
      fs.readFileSync(path.join(output, 'contracts/result.json'), 'utf8'),
    );
    catalog = await startFixtureCatalog(Object.values(selected));
    const catalogOrigin = `http://127.0.0.1:${catalog.address().port}`;
    const websiteEnv = {
      ...runtime.websiteEnvironment(),
      APP_ENVIRONMENT: '',
      VERCEL_ENV: '',
      // The marker selects the configured-client path. SDK requests resolve to the loopback origin.
      NEXT_PUBLIC_SUPABASE_URL: catalogOrigin + '/?fixture=supabase.co',
    };
    await runtime.buildWebsite(website, output, 'website', websiteEnv);
    server = await runtime.startWebsite(website, output, 'website', websiteEnv);
    const reportFile = path.join(output, 'results.json');
    const inputs = [
      'playwright.config.ts',
      'fixtures/ecommerce-base.ts',
      'fixtures/ecommerce-catalog.ts',
      'fixtures/ecommerce-isolated.ts',
      'fixtures/ecommerce-isolated-admin.ts',
      'pages/ecommerce-storefront-page.ts',
      'specs/ecommerce/requirements/case-catalog.json',
      'specs/ecommerce/requirements/check-links.json',
      ...(performance
        ? ['performance/ecommerce/qa.config.ts', 'performance/ecommerce/qa.spec.ts']
        : []),
      ...fs
        .readdirSync(path.join(root, 'tests/ecommerce/isolated'))
        .map((file) => 'tests/ecommerce/isolated/' + file),
    ];
    const inputHashes = () =>
      Object.fromEntries(
        inputs.map((file) => [
          file,
          createHash('sha256')
            .update(fs.readFileSync(path.join(root, file)))
            .digest('hex'),
        ]),
      );
    const before = inputHashes();
    fs.writeFileSync(
      path.join(output, 'framework-inputs.json'),
      JSON.stringify(before, null, 2) + '\n',
    );
    const run = await runtime.run(
      process.execPath,
      [
        path.join(root, 'node_modules/@playwright/test/cli.js'),
        'test',
        ...(performance
          ? ['--config=performance/ecommerce/qa.config.ts']
          : ['tests/ecommerce/isolated', '--project=ecommerce-chromium']),
        '--workers=1',
        '--retries=0',
      ],
      root,
      path.join(output, 'browser.log'),
      {
        env: {
          ...runtime.cleanEnvironment(),
          ECOMMERCE_BASE_URL: server.url,
          ECOMMERCE_ISOLATED_FIXTURES: 'true',
          ECOMMERCE_ISOLATED_PRODUCTS_FILE: productsFile,
          ECOMMERCE_ISOLATED_CATALOG_ORIGIN: catalogOrigin,
          ECOMMERCE_BUILD_REVISION: revision,
          ECOMMERCE_STAGING_CONFIRMED: 'false',
          PW_OUTPUT_DIR: path.join(output, 'artifacts'),
          PW_JSON_REPORT_PATH: reportFile,
          PW_JUNIT_REPORT_PATH: path.join(output, 'junit.xml'),
          PW_HTML_REPORT_DIR: path.join(output, 'html'),
          PW_ALLURE_RESULTS_DIR: path.join(output, 'allure'),
        },
      },
    );
    const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
    if (JSON.stringify(before) !== JSON.stringify(inputHashes()))
      throw new Error('Framework inputs changed during isolated browser execution.');
    result.frameworkInputsUnchanged = true;
    result.reportSha256 = createHash('sha256').update(fs.readFileSync(reportFile)).digest('hex');
    result.stats = report.stats;
    if (performance) {
      if (
        run.code !== 0 ||
        report.errors?.length ||
        report.stats.expected !== 9 ||
        report.stats.unexpected ||
        report.stats.flaky ||
        report.stats.skipped
      ) {
        throw new Error('QA performance did not pass all nine samples; inspect results.json.');
      }
      result.status = 'passed';
      return result;
    }
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, 'specs/ecommerce/requirements/check-links.json'), 'utf8'),
    );
    const expected = manifest.checks.filter((check) =>
      check.file.startsWith('tests/ecommerce/isolated/'),
    );
    const observed = collectChecks(report.suites);
    result.expectedChecks = expected.length;
    const ids = observed.flatMap(({ test }) =>
      (test.annotations || [])
        .filter((annotation) => annotation.type === 'zeouf-check')
        .map((annotation) => annotation.description),
    );
    if (
      run.code !== 0 ||
      report.errors?.length ||
      observed.length !== expected.length ||
      new Set(ids).size !== expected.length ||
      expected.some((check) => !ids.includes(check.id)) ||
      observed.some(
        ({ test }) =>
          checkOutcome(test) !== 'passed' ||
          test.results.length !== 1 ||
          test.results[0].retry !== 0,
      )
    )
      throw new Error(
        'Not every isolated check passed once; inspect browser.log and results.json.',
      );
    result.status = 'passed';
  } catch (error) {
    result.status = 'failed';
    result.error = error.message;
    console.error(error.message);
    const failedLog = [
      'website-install.log',
      'contracts-runner.log',
      'website-lint.log',
      'website-typecheck.log',
      'website-build.log',
      'browser.log',
    ]
      .map((file) => path.join(output, file))
      .filter((file) => fs.existsSync(file))
      .at(-1);
    if (failedLog) {
      console.error(`Last 100 lines of ${path.basename(failedLog)}:`);
      console.error(fs.readFileSync(failedLog, 'utf8').split('\n').slice(-100).join('\n'));
    }
    process.exitCode = 1;
  } finally {
    if (server) server.stop();
    if (catalog) catalog.close();
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(
      `${performance ? 'QA performance' : 'Isolated browser coverage'}: ${result.status}. Evidence: ${output}`,
    );
  }
  return result;
}
if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { main };
