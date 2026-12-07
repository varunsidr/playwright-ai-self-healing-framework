'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { assess, safeOrigin, readEvidence } = require('./ecommerce-staging-readiness');
const { hash } = require('./ecommerce-repair/core');
const project = require('./ecommerce-project');
const template = require('../config/ecommerce-staging.example.json');
const { verify } = require('./verify-ecommerce-staging');
const { readyForStaging } = require('./ecommerce-staging-proof');

test('browser write guard requires a fresh matching preflight and rejects stale, edited or missing metadata', async (t) => {
  const f = fixture(t),
    services = requester(f.config);
  const configFile = path.join(f.directory, 'staging.json'),
    reportFile = path.join(f.directory, 'readiness.json');
  fs.writeFileSync(configFile, JSON.stringify(f.config));
  const record = await assess(f.config, { ...f, ...services, probe: true });
  const env = {
    ECOMMERCE_STAGING_CONFIRMED: 'true',
    ECOMMERCE_STAGING_CONFIG: configFile,
    ECOMMERCE_STAGING_READINESS_REPORT: reportFile,
  };
  const write = (report) => fs.writeFileSync(reportFile, JSON.stringify(report));
  assert.equal(
    readyForStaging(f.config.deployment.origin, { ECOMMERCE_STAGING_CONFIRMED: 'true' }),
    false,
  );
  write(record);
  assert.equal(readyForStaging(f.config.deployment.origin, env), true);
  assert.equal(readyForStaging('https://other.invalid', env), false);
  assert.equal(readyForStaging(project.publicOrigin, env), false);
  for (const mutate of [
    (r) => {
      r.generatedAt = '2000-01-01T00:00:00Z';
    },
    (r) => {
      r.generatedAt = 'invalid';
    },
    (r) => {
      r.generatedAt = '2099-01-01T00:00:00Z';
    },
    (r) => {
      r.status = 'blocked';
    },
    (r) => {
      r.probeRequested = false;
    },
    (r) => {
      r.checks = [];
    },
    (r) => {
      r.configurationSha256 = 'invalid';
    },
  ]) {
    const changed = structuredClone(record);
    mutate(changed);
    write(changed);
    assert.equal(readyForStaging(f.config.deployment.origin, env), false);
  }
  write(record);
  fs.writeFileSync(
    configFile,
    JSON.stringify({ ...f.config, runNamespace: 'zeouf-staging-edited' }),
  );
  assert.equal(readyForStaging(f.config.deployment.origin, env), false);
});

test('full-suite preflight rejects flag-only configuration and target/identity drift before network access', async (t) => {
  const f = fixture(t);
  const env = {
    ...f.env,
    ECOMMERCE_STAGING_CONFIRMED: 'true',
    ECOMMERCE_BASE_URL: f.config.deployment.origin,
  };
  const request = () => assert.fail('invalid suite target must not fetch');
  await assert.rejects(() => verify({ env, request }), /STAGING_CONFIG/);
  env.ECOMMERCE_STAGING_CONFIG = path.join(f.directory, 'staging.json');
  fs.writeFileSync(env.ECOMMERCE_STAGING_CONFIG, JSON.stringify(f.config));
  await assert.rejects(
    () => verify({ env: { ...env, ECOMMERCE_BASE_URL: 'https://other.invalid' }, request }),
    /differs/,
  );
  const changed = structuredClone(f.config);
  changed.identities.customer.emailEnv = 'ECOMMERCE_SECOND_USER_EMAIL';
  fs.writeFileSync(env.ECOMMERCE_STAGING_CONFIG, JSON.stringify(changed));
  await assert.rejects(() => verify({ env, request }), /differs/);
});

test('full-suite preflight records readiness under operator authorization without claiming hosted acceptance', async (t) => {
  const f = fixture(t),
    services = requester(f.config);
  const configFile = path.join(f.directory, 'staging.json');
  fs.writeFileSync(configFile, JSON.stringify(f.config));
  const env = {
    ...f.env,
    ECOMMERCE_STAGING_CONFIRMED: 'true',
    ECOMMERCE_BASE_URL: f.config.deployment.origin,
    ECOMMERCE_STAGING_CONFIG: configFile,
  };
  const reportDirectory = path.join(f.directory, 'preflight');
  const record = await verify({ env, request: services.request, reportDirectory });
  assert.equal(record.hostedAcceptance, 'not-assessed');
  assert.equal(record.writesAuthorized, false);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(reportDirectory, 'readiness.json'))).status,
    'ready-for-operator-review',
  );
  f.config.attestation.confirmed = false;
  fs.writeFileSync(configFile, JSON.stringify(f.config));
  await assert.rejects(
    () => verify({ env, request: () => assert.fail('must not fetch') }),
    /blocked/,
  );
});

test('CI requires successful readiness and keeps probe credentials out of browser execution', () => {
  const yaml = require('js-yaml'),
    vm = require('node:vm');
  const workflow = yaml.load(
    fs.readFileSync(path.join(__dirname, '../.github/workflows/playwright.yml'), 'utf8'),
  );
  const steps = workflow.jobs.test.steps;
  const preflight = steps.find((s) => s.id === 'staging');
  const browser = steps.find(
    (s) => s.name === 'Run full ecommerce tests on confirmed isolated staging',
  );
  assert.equal(preflight.env.GITHUB_TOKEN, '${{ github.token }}');
  assert.equal(browser.env.GITHUB_TOKEN, undefined);
  assert.equal(browser.env.ECOMMERCE_ADMIN_PASSWORD, undefined);
  assert.equal(browser.env.ECOMMERCE_INBOX_TOKEN, undefined);
  assert.ok(steps.indexOf(preflight) < steps.indexOf(browser));
  const condition = browser.if.replace(/^\$\{\{\s*/, '').replace(/\s*\}\}$/, '');
  for (const outcome of ['failure', 'skipped', 'cancelled', 'success']) {
    assert.equal(
      vm.runInNewContext(
        condition,
        {
          always: () => true,
          vars: { ECOMMERCE_STAGING_CONFIRMED: 'true' },
          steps: { staging: { outcome } },
        },
        { timeout: 100 },
      ),
      outcome === 'success',
    );
  }
});

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-readiness-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const config = structuredClone(template);
  config.deployment = {
    origin: 'https://zeouf-luxury-fashion-ecommerce-staging123.vercel.app',
    websiteRevision: project.websiteRevision,
    deploymentId: 123,
    environment: 'Preview',
  };
  config.database = {
    projectRef: 'a'.repeat(20),
    productionProjectRef: 'b'.repeat(20),
    origin: `https://${'a'.repeat(20)}.supabase.co`,
  };
  config.inbox.origin = 'https://inbox.example.invalid';
  config.runNamespace = 'zeouf-staging-fixture';
  config.attestation = {
    confirmed: true,
    reviewer: 'Fixture reviewer',
    reviewedAt: new Date().toISOString(),
  };
  const env = { GITHUB_TOKEN: 'github-fixture-secret' };
  for (const [role, refs] of Object.entries(config.identities)) {
    env[refs.emailEnv] = `${role}@example.invalid`;
    env[refs.passwordEnv] = 'password-fixture-secret';
  }
  env[config.inbox.tokenEnv] = 'inbox-fixture-secret';
  for (const kind of Object.keys(config.evidence)) {
    const bytes = Buffer.from(
      JSON.stringify({
        schemaVersion: 1,
        kind,
        passed: true,
        checkedAt: new Date().toISOString(),
        websiteRevision: config.deployment.websiteRevision,
        databaseProjectRef: config.database.projectRef,
        runNamespace: config.runNamespace,
      }),
    );
    fs.writeFileSync(path.join(directory, `${kind}.json`), bytes);
    config.evidence[kind] = { file: `${kind}.json`, sha256: hash(bytes) };
  }
  return { config, directory, env };
}

function requester(config, change = {}) {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    assert.equal(options.redirect, 'manual');
    if (url.startsWith('https://api.github.com/')) {
      assert.equal(options.headers.Authorization, 'Bearer github-fixture-secret');
      if (url.includes('/statuses?'))
        return Response.json([
          {
            id: 456,
            state: 'success',
            environment_url: config.deployment.origin,
            creator: { login: 'vercel[bot]' },
            ...change.status,
          },
        ]);
      return Response.json({
        id: 123,
        sha: config.deployment.websiteRevision,
        environment: 'Preview',
        creator: { login: 'vercel[bot]' },
        ...change.deployment,
      });
    }
    assert.equal(options.headers, undefined, 'health must not receive GitHub or inbox credentials');
    return change.health
      ? change.health()
      : Response.json({ status: 'ok', timestamp: new Date().toISOString() });
  };
  return { request, calls };
}

test('empty template reports individual prerequisites without network or secrets', async () => {
  const report = await assess(template, {
    env: {},
    request: () => assert.fail('offline command must not fetch'),
  });
  assert.equal(report.status, 'blocked');
  for (const id of [
    'deployment.origin',
    'deployment.build',
    'database.isolation',
    'identities.customer',
    'inbox',
    'evidence.cleanup',
    'operator.confirmation',
  ])
    assert.ok(report.blockers.some((b) => b.startsWith(id + ':')));
  assert.equal(report.writesAuthorized, false);
  assert.equal(report.hostedAcceptance, 'not-assessed');
});

test('configured evidence never becomes independent backend verification or write authorization', async (t) => {
  const f = fixture(t),
    services = requester(f.config);
  const report = await assess(f.config, { ...f, ...services, probe: true });
  assert.equal(report.status, 'ready-for-operator-review');
  assert.equal(report.blockers.length, 0);
  assert.equal(report.writesAuthorized, false);
  assert.equal(
    report.checks.find((c) => c.id === 'evidence.databaseIsolation').status,
    'operator-attested',
  );
  assert.equal(
    report.checks.find((c) => c.id === 'deployment.identity').status,
    'independently-checked',
  );
  assert.equal(services.calls.length, 3);
  assert.doesNotMatch(
    JSON.stringify(report),
    /password-fixture-secret|github-fixture-secret|inbox-fixture-secret|customer@example/,
  );
  const offline = await assess(f.config, { ...f, request: () => assert.fail('offline') });
  assert.equal(offline.status, 'blocked');
});

test('production origins, shared database references and wrong reviewed builds block all probes', async (t) => {
  for (const mutate of [
    (c) => {
      c.deployment.origin = project.publicOrigin;
    },
    (c) => {
      c.database.projectRef = c.database.productionProjectRef;
    },
    (c) => {
      c.deployment.websiteRevision = 'f'.repeat(40);
    },
    (c) => {
      c.database.origin = 'https://production.supabase.co';
    },
    (c) => {
      c.deployment.environment = 'Production';
    },
  ]) {
    const f = fixture(t);
    mutate(f.config);
    const report = await assess(f.config, {
      ...f,
      probe: true,
      request: () => assert.fail('invalid target must not fetch'),
    });
    assert.equal(report.status, 'blocked');
  }
});

test('deployment identity checks reject wrong build, production, mutable origin and failed status before health', async (t) => {
  const f = fixture(t);
  for (const change of [
    { deployment: { sha: 'f'.repeat(40) } },
    { deployment: { environment: 'Production' } },
    { status: { environment_url: project.publicOrigin } },
    { status: { state: 'failure' } },
    { deployment: { creator: { login: 'other' } } },
  ]) {
    const services = requester(f.config, change);
    const report = await assess(f.config, { ...f, ...services, probe: true });
    assert.equal(report.status, 'blocked');
    assert.equal(services.calls.length, 2);
    assert.ok(report.blockers.some((b) => b.startsWith('deployment.identity:')));
  }
});

test('health redirects and 200 login pages stay blocked without forwarding credentials or following redirects', async (t) => {
  const f = fixture(t);
  for (const health of [
    () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://user:secret@vercel.com/private?token=hidden' },
      }),
    () => new Response('<html>Login</html>', { headers: { 'content-type': 'text/html' } }),
    () => Response.json({ status: 'ok' }),
  ]) {
    const services = requester(f.config, { health });
    const report = await assess(f.config, { ...f, ...services, probe: true });
    assert.equal(report.status, 'blocked');
    assert.equal(services.calls.length, 3);
    assert.doesNotMatch(JSON.stringify(report), /hidden|user:secret|private|password-fixture/);
  }
});

test('Preview health can verify a newer deployment while the baseline and acceptance gates stay blocked', async (t) => {
  const f = fixture(t);
  const preview = require('../config/ecommerce-staging.preview.json');
  f.config.deployment.origin = preview.deployment.origin;
  f.config.deployment.websiteRevision = preview.deployment.websiteRevision;
  f.config.inbox.origin = null;
  f.env.VERCEL_AUTOMATION_BYPASS_SECRET = 'preview-fixture-secret';
  const github = requester(f.config);
  const expected = {
    status: 'ok',
    time: new Date().toISOString(),
    revision: f.config.deployment.websiteRevision,
    environment: 'staging',
    catalogProject: f.config.database.projectRef,
  };
  let healthCalls = 0;
  const check = (health) =>
    assess(f.config, {
      ...f,
      previewProbe: true,
      request: (url, options) => {
        if (url.startsWith('https://api.github.com/')) {
          assert.equal(options.headers['x-vercel-protection-bypass'], undefined);
          return github.request(url, options);
        }
        healthCalls++;
        assert.equal(url, preview.deployment.origin + '/api/health');
        assert.equal(options.redirect, 'manual');
        assert.deepEqual(options.headers, {
          'x-vercel-protection-bypass': 'preview-fixture-secret',
        });
        return Response.json(health);
      },
    });
  const matched = await check(expected);
  assert.equal(matched.status, 'blocked');
  assert.ok(matched.blockers.some((b) => b.startsWith('deployment.build:')));
  assert.ok(matched.blockers.some((b) => b.startsWith('inbox:')));
  assert.equal(
    matched.checks.find((check) => check.id === 'deployment.health').status,
    'independently-checked',
  );
  assert.doesNotMatch(JSON.stringify(matched), /preview-fixture-secret/);
  const mismatched = await check({ ...expected, revision: 'f'.repeat(40) });
  assert.equal(
    mismatched.checks.find((check) => check.id === 'deployment.health').reason,
    'preview-identity-mismatch',
  );
  f.config.deployment.origin = project.publicOrigin;
  const unsafe = await check(expected);
  assert.equal(unsafe.checks.find((check) => check.id === 'deployment.identity').status, 'missing');
  assert.equal(healthCalls, 2);
});

test('the Playwright cookie bootstrap never follows a redirect and accepts a cookie only for the exact Preview', async () => {
  const { previewCookie } = require('./ecommerce-preview-session');
  const origin = require('../config/ecommerce-staging.preview.json').deployment.origin;
  const bootstrap = (location) =>
    previewCookie('preview-fixture-secret', async (url, options) => {
      assert.equal(url, origin + '/api/health');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.headers['x-vercel-protection-bypass'], 'preview-fixture-secret');
      return new Response(null, {
        status: 307,
        headers: { location, 'set-cookie': '_vercel_jwt=fixture.jwt; Secure; HttpOnly' },
      });
    });
  assert.deepEqual(await bootstrap('/api/health'), { name: '_vercel_jwt', value: 'fixture.jwt' });
  await assert.rejects(() => bootstrap('https://vercel.com/api/health'), /did not issue/);
  await assert.rejects(
    () => previewCookie('', () => assert.fail('missing credential must not fetch')),
    /is missing/,
  );
});

test('unknown configuration fields and credential-bearing URLs are rejected without echoing data', async (t) => {
  const f = fixture(t);
  f.config.password = 'must-never-appear';
  const report = await assess(f.config, f);
  assert.equal(report.checks.length, 1);
  assert.doesNotMatch(JSON.stringify(report), /must-never-appear|password/);
  for (const url of [
    'https://user:secret@staging.invalid',
    'https://staging.invalid?token=secret',
    'https://staging.invalid/private',
    'http://staging.invalid',
    'https://localhost',
    'https://staging.invalid:444',
  ])
    assert.equal(safeOrigin(url), null);
});

test('evidence digests and build/database/namespace bindings are enforced', (t) => {
  const f = fixture(t),
    reference = f.config.evidence.cleanup;
  fs.appendFileSync(path.join(f.directory, reference.file), '\n');
  assert.equal(readEvidence(reference, f.directory, f.config, 'cleanup').status, 'missing');
  const bytes = fs.readFileSync(path.join(f.directory, reference.file));
  reference.sha256 = hash(bytes);
  for (const mutation of [
    (c) => {
      c.deployment.websiteRevision = 'f'.repeat(40);
    },
    (c) => {
      c.database.projectRef = 'z'.repeat(20);
    },
    (c) => {
      c.runNamespace = 'zeouf-staging-other';
    },
  ]) {
    const changed = structuredClone(f.config);
    mutation(changed);
    assert.equal(readEvidence(reference, f.directory, changed, 'cleanup').status, 'missing');
  }
});

test('evidence cannot escape the config directory or read hidden credential files', (t) => {
  const f = fixture(t);
  for (const file of [
    '../outside.json',
    '/outside.json',
    '.env',
    path.join(f.directory, 'cleanup.json'),
  ])
    assert.equal(
      readEvidence({ file, sha256: 'a'.repeat(64) }, f.directory, f.config, 'cleanup').status,
      'missing',
    );
  fs.mkdirSync(path.join(f.directory, 'nested'));
  assert.equal(
    readEvidence(
      { file: '../cleanup.json', sha256: f.config.evidence.cleanup.sha256 },
      path.join(f.directory, 'nested'),
      f.config,
      'cleanup',
    ).status,
    'missing',
  );
});

test('missing credentials, duplicate identities, unconfirmed isolation and missing evidence remain blockers', async (t) => {
  for (const mutate of [
    (f) => {
      delete f.env.ECOMMERCE_SECOND_USER_PASSWORD;
    },
    (f) => {
      f.env.ECOMMERCE_SECOND_USER_EMAIL = f.env.ECOMMERCE_TEST_USER_EMAIL;
    },
    (f) => {
      f.config.attestation.confirmed = false;
    },
    (f) => {
      f.config.evidence.cleanup = null;
    },
    (f) => {
      f.config.attestation.reviewedAt = '2099-01-01T00:00:00Z';
    },
  ]) {
    const f = fixture(t);
    mutate(f);
    const report = await assess(f.config, {
      ...f,
      probe: true,
      request: () => assert.fail('prerequisites missing'),
    });
    assert.equal(report.status, 'blocked');
  }
});

test('CLI emits a blocked template report and refuses to overwrite its evidence', (t) => {
  const f = fixture(t),
    output = path.join(f.directory, 'report');
  const command = path.join(__dirname, 'ecommerce-staging-readiness.js');
  const args = [command, path.join(__dirname, '../config/ecommerce-staging.example.json'), output];
  assert.equal(
    spawnSync(process.execPath, args, { env: {}, encoding: 'utf8', windowsHide: true }).status,
    1,
  );
  const before = fs.readFileSync(path.join(output, 'readiness.json'));
  assert.equal(JSON.parse(before).status, 'blocked');
  assert.equal(
    spawnSync(process.execPath, args, { env: {}, encoding: 'utf8', windowsHide: true }).status,
    1,
  );
  assert.deepEqual(fs.readFileSync(path.join(output, 'readiness.json')), before);
});
