'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { zeoufConfig, validateProject, inspect, containedFile } = require('./project');
const { validateManifest } = require('../build-ecommerce-monitoring');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'project-config-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const directory = path.join(base, 'root');
  fs.mkdirSync(directory);
  const config = {
    schemaVersion: 1,
    id: 'local-harness',
    name: 'Static onboarding harness',
    repository: 'fixture/second-app',
    sourceRevision: 'a'.repeat(40),
    origin: 'https://second-app.example.invalid',
    playwright: {
      config: 'playwright.config.ts',
      project: 'harness-chromium',
      specRoot: 'checks',
      seed: 'checks/seed.spec.ts',
      fixture: 'fixtures/base.ts',
    },
    inventory: { cases: 'cases.json', checks: 'checks.json', otherChecks: null },
    execution: { allowedModes: ['public-read-only'], publicSafeFiles: ['checks/flow.spec.ts'] },
    secretReferences: { customer: 'HARNESS_CUSTOMER' },
    agentSupport: 'not-configured',
  };
  for (const file of [
    config.playwright.config,
    config.playwright.seed,
    config.playwright.fixture,
    ...config.execution.publicSafeFiles,
  ]) {
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.writeFileSync(
      path.join(directory, file),
      "throw new Error('inspection must never execute source');",
    );
  }
  const catalog = { cases: [{ id: 'CASE-1', automationFile: 'checks/flow.spec.ts' }] };
  const manifest = {
    schemaVersion: 1,
    checks: [
      {
        id: 'CHK-HARNESS-ONE',
        file: 'checks/flow.spec.ts',
        project: 'harness-chromium',
        scope: 'Static local harness only',
        caseIds: ['CASE-1'],
      },
    ],
  };
  fs.writeFileSync(path.join(directory, 'cases.json'), JSON.stringify(catalog));
  fs.writeFileSync(path.join(directory, 'checks.json'), JSON.stringify(manifest));
  return { base, directory, config, catalog, manifest };
}

test('default adapter preserves Zeouf source, scope, inventory and reviewed public allowlist', () => {
  const legacy = require('../../config/ecommerce-project.json'),
    config = zeoufConfig(),
    report = inspect(config);
  assert.equal(config.sourceRevision, legacy.websiteRevision);
  assert.equal(config.origin, legacy.publicOrigin);
  assert.deepEqual(config.execution.publicSafeFiles, require('../run-ecommerce-read-only').files);
  assert.equal(report.cases, 147);
  assert.equal(report.checks, 306);
  assert.equal(report.agentSupport, 'zeouf-scoped');
  assert.equal(report.executionAuthorized, false);
  assert.deepEqual(require('../ecommerce-project'), legacy);
});

test('non-Zeouf static harness validates without executing code or enabling agents', (t) => {
  const f = fixture(t),
    report = inspect(f.config, f.directory);
  assert.equal(report.cases, 1);
  assert.equal(report.checks, 1);
  assert.equal(report.agentSupport, 'not-configured');
  assert.equal(report.executionAuthorized, false);
  assert.equal(report.hostedAcceptance, 'not-assessed');
});

test('mapping generalization keeps default Zeouf policy strict and enforces explicit project roots', (t) => {
  const f = fixture(t);
  assert.throws(
    () => validateManifest(f.catalog, f.manifest, () => true),
    /Invalid check location/,
  );
  validateManifest(f.catalog, f.manifest, () => true, {
    project: f.config.playwright.project,
    testRoot: 'checks/',
  });
  assert.throws(
    () =>
      validateManifest(f.catalog, f.manifest, () => true, {
        project: 'different',
        testRoot: 'checks/',
      }),
    /Invalid check location/,
  );
  assert.throws(
    () =>
      validateManifest(f.catalog, f.manifest, () => true, {
        project: f.config.playwright.project,
        testRoot: '../checks/',
      }),
    /Invalid project test root/,
  );
});

test('schema rejects secret values, executable commands, origin credentials and fabricated Zeouf agent support', (t) => {
  const f = fixture(t);
  for (const mutate of [
    (c) => {
      c.command = 'arbitrary shell';
    },
    (c) => {
      c.secretReferences.customer = 'actual-secret-value';
    },
    (c) => {
      c.origin = 'https://token@second-app.example.invalid';
    },
    (c) => {
      c.agentSupport = 'zeouf-scoped';
    },
    (c) => {
      c.playwright.seed = '../outside.ts';
    },
  ]) {
    const config = structuredClone(f.config);
    mutate(config);
    assert.throws(() => validateProject(config, f.directory));
  }
});

test('project source cannot traverse or escape through a directory junction', (t) => {
  const f = fixture(t),
    outside = path.join(f.base, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'source.ts'), 'outside');
  fs.symlinkSync(outside, path.join(f.directory, 'linked'), 'junction');
  for (const file of [
    '../outside/source.ts',
    path.join(outside, 'source.ts'),
    '.env',
    'linked/source.ts',
  ])
    assert.throws(() => containedFile(f.directory, file));
});

test('inspection detects broken requirement links and source drift', (t) => {
  const f = fixture(t),
    before = inspect(f.config, f.directory);
  fs.appendFileSync(path.join(f.directory, f.config.playwright.fixture), '\nchanged');
  const after = inspect(f.config, f.directory);
  assert.notEqual(
    before.sourceHashes[f.config.playwright.fixture],
    after.sourceHashes[f.config.playwright.fixture],
  );
  f.manifest.checks[0].caseIds = ['UNKNOWN'];
  fs.writeFileSync(path.join(f.directory, 'checks.json'), JSON.stringify(f.manifest));
  assert.throws(() => inspect(f.config, f.directory), /Unknown case/);
});

test('inspection CLI accepts an explicit local project root and logs no rejected values', (t) => {
  const f = fixture(t),
    file = path.join(f.base, 'project.json');
  fs.writeFileSync(file, JSON.stringify(f.config));
  const command = path.join(__dirname, 'project.js');
  const result = spawnSync(process.execPath, [command, file, f.directory], {
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).projectId, 'local-harness');
  fs.writeFileSync(file, JSON.stringify({ ...f.config, secret: 'do-not-log-this' }));
  const rejected = spawnSync(process.execPath, [command, file, f.directory], {
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.equal(rejected.status, 1);
  assert.doesNotMatch(rejected.stderr, /do-not-log-this/);
});
