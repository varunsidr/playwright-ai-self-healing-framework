'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { assess, safeOrigin } = require('./ecommerce-staging-readiness');
const project = require('./ecommerce-project');

async function verify({ env = process.env, request = fetch, reportDirectory } = {}) {
  const origin = safeOrigin(env.ECOMMERCE_BASE_URL);
  if (
    env.ECOMMERCE_STAGING_CONFIRMED !== 'true' ||
    !origin ||
    origin === project.publicOrigin ||
    !env.ECOMMERCE_TEST_USER_EMAIL?.trim() ||
    !env.ECOMMERCE_TEST_USER_PASSWORD?.trim()
  )
    throw new Error(
      'Full Zeouf tests require explicit staging confirmation, a separate HTTPS origin and disposable customer credentials',
    );
  if (!env.ECOMMERCE_STAGING_CONFIG)
    throw new Error(
      'Supply ECOMMERCE_STAGING_CONFIG with reviewed staging identity and readiness evidence; a confirmation flag alone cannot enable the full suite',
    );
  const file = path.resolve(env.ECOMMERCE_STAGING_CONFIG);
  let config;
  try {
    if (fs.statSync(file).size > 65536) throw new Error();
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('Staging configuration must be bounded readable JSON');
  }
  if (
    safeOrigin(config?.deployment?.origin) !== origin ||
    !config?.identities?.customer ||
    env[config.identities.customer.emailEnv] !== env.ECOMMERCE_TEST_USER_EMAIL ||
    env[config.identities.customer.passwordEnv] !== env.ECOMMERCE_TEST_USER_PASSWORD
  )
    throw new Error(
      'Suite target or customer identity differs from the reviewed staging configuration',
    );
  const report = await assess(config, { directory: path.dirname(file), env, request, probe: true });
  if (reportDirectory) {
    fs.mkdirSync(reportDirectory, { recursive: true });
    fs.writeFileSync(
      path.join(reportDirectory, 'readiness.json'),
      JSON.stringify(report, null, 2) + '\n',
      { flag: 'wx' },
    );
  }
  if (report.status !== 'ready-for-operator-review')
    throw new Error(
      `Staging readiness is blocked by ${report.blockers.length} prerequisites; inspect the readiness report`,
    );
  return report;
}

if (require.main === module) cli();

async function cli() {
  const directory = path.resolve(
    'test-results/staging-preflight-' + require('node:crypto').randomUUID(),
  );
  return verify({ reportDirectory: directory })
    .then((report) => {
      const file = path.join(directory, 'readiness.json');
      if (process.env.GITHUB_OUTPUT)
        fs.appendFileSync(
          process.env.GITHUB_OUTPUT,
          `readiness_report=${file}\nwebsite_revision=${report.target.websiteRevision}\n`,
        );
      console.log(
        'Staging prerequisites checked under explicit operator confirmation. Hosted acceptance remains unassessed until tests execute.',
      );
      console.log('Set ECOMMERCE_STAGING_READINESS_REPORT to: ' + file);
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
module.exports = { verify };
