'use strict';
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const { hash } = require('../ecommerce-repair/core');
const schema = require('../../config/project.schema.json');
const validate = new Ajv({ allErrors: true }).compile(schema);
const root = path.resolve(__dirname, '../..');

function containedFile(directory, relative) {
  if (
    typeof relative !== 'string' ||
    path.isAbsolute(relative) ||
    relative.split(/[\\/]/).some((p) => p === '..' || p.startsWith('.'))
  )
    throw new Error('Project paths must be relative non-hidden files');
  const base = fs.realpathSync(directory),
    file = fs.realpathSync(path.resolve(base, relative));
  if (
    !file.startsWith(base + path.sep) ||
    !fs.statSync(file).isFile() ||
    fs.statSync(file).size > 8 * 1024 * 1024
  )
    throw new Error('Project source must be a bounded file inside its root');
  return file;
}

function validateProject(config, directory = root) {
  if (!validate(config)) throw new Error('Project configuration does not match schema version 1');
  let origin;
  try {
    origin = new URL(config.origin);
  } catch {
    throw new Error('Project origin must be credential-free HTTPS');
  }
  if (
    origin.protocol !== 'https:' ||
    origin.username ||
    origin.password ||
    origin.port ||
    origin.search ||
    origin.hash ||
    origin.pathname !== '/'
  )
    throw new Error('Project origin must be credential-free HTTPS');
  if (
    config.agentSupport === 'zeouf-scoped' &&
    (config.id !== 'zeouf' ||
      config.repository !== 'varunsidr/Luxury_fashion_ecommerce' ||
      config.playwright.project !== 'ecommerce-chromium' ||
      config.playwright.seed !== 'tests/ecommerce/seed.spec.ts' ||
      config.playwright.fixture !== 'fixtures/ecommerce-base.ts')
  )
    throw new Error('Existing agent profiles remain scoped to the Zeouf fixture and seed');
  if (
    !config.execution.allowedModes.includes('public-read-only') &&
    config.execution.publicSafeFiles.length
  )
    throw new Error('Public-safe files require the public-read-only mode');
  const files = [
    config.playwright.config,
    config.playwright.seed,
    config.playwright.fixture,
    ...Object.values(config.inventory).filter(Boolean),
    ...config.execution.publicSafeFiles,
  ];
  const sourceHashes = Object.fromEntries(
    [...new Set(files)].map((relative) => [
      relative,
      hash(fs.readFileSync(containedFile(directory, relative))),
    ]),
  );
  return { config, sourceHashes };
}

function zeoufConfig() {
  const legacy = require('../../config/ecommerce-project.json');
  const files = require('../run-ecommerce-read-only').files;
  return {
    schemaVersion: 1,
    id: 'zeouf',
    name: legacy.name,
    repository: legacy.websiteRepository,
    sourceRevision: legacy.websiteRevision,
    origin: legacy.publicOrigin,
    playwright: {
      config: 'playwright.config.ts',
      project: 'ecommerce-chromium',
      specRoot: 'tests/ecommerce',
      seed: 'tests/ecommerce/seed.spec.ts',
      fixture: 'fixtures/ecommerce-base.ts',
    },
    inventory: {
      cases: 'specs/ecommerce/requirements/case-catalog.json',
      checks: 'specs/ecommerce/requirements/check-links.json',
      otherChecks: 'specs/ecommerce/requirements/non-browser-check-links.json',
    },
    execution: {
      allowedModes: ['public-read-only', 'isolated-frontend', 'local-backend', 'hosted-staging'],
      publicSafeFiles: [...files],
    },
    secretReferences: {
      customerEmail: 'ECOMMERCE_TEST_USER_EMAIL',
      customerPassword: 'ECOMMERCE_TEST_USER_PASSWORD',
    },
    agentSupport: 'zeouf-scoped',
  };
}

function inspect(config, directory = root) {
  const { sourceHashes } = validateProject(config, directory);
  const read = (relative) =>
    JSON.parse(fs.readFileSync(containedFile(directory, relative), 'utf8'));
  const catalog = read(config.inventory.cases),
    manifest = read(config.inventory.checks);
  if (!Array.isArray(catalog.cases) || !Array.isArray(manifest.checks))
    throw new Error('Project inventory requires cases and checks arrays');
  // Reuse the current mapping validator rather than inventing a second linkage engine.
  require('../build-ecommerce-monitoring').validateManifest(
    catalog,
    manifest,
    (file) => {
      try {
        containedFile(directory, file);
        return true;
      } catch {
        return false;
      }
    },
    {
      project: config.playwright.project,
      testRoot: config.playwright.specRoot.replace(/\/$/, '') + '/',
    },
  );
  return {
    schemaVersion: 1,
    projectId: config.id,
    status: 'configuration-validated',
    configurationSha256: hash(JSON.stringify(config)),
    sourceRevision: config.sourceRevision,
    sourceRevisionStatus: 'declared-not-verified',
    cases: catalog.cases.length,
    checks: manifest.checks.length,
    allowedModes: config.execution.allowedModes,
    publicSafeFileCount: config.execution.publicSafeFiles.length,
    agentSupport: config.agentSupport,
    sourceHashes,
    executionAuthorized: false,
    hostedAcceptance: 'not-assessed',
    note: 'Configuration inspection only. Execution modes describe supported tiers; each runner retains its own authorization guards.',
  };
}

function main(args = process.argv.slice(2)) {
  if (args.length > 2) throw new Error('Use [project.json] [project-root]');
  const directory = args[1] ? path.resolve(args[1]) : root;
  let config = zeoufConfig();
  if (args[0]) {
    const file = path.resolve(args[0]);
    if (fs.statSync(file).size > 65536) throw new Error('Project configuration is too large');
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  const record = inspect(config, directory);
  console.log(JSON.stringify(record, null, 2));
  return record;
}
if (require.main === module) {
  try {
    main();
  } catch {
    console.error(
      'Project inspection failed. Check schema, contained paths and inventory mappings. No rejected values are logged.',
    );
    process.exitCode = 1;
  }
}
module.exports = { containedFile, validateProject, zeoufConfig, inspect, main };
