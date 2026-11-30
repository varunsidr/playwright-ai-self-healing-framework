'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const deployment = require('./deployment');
const core = require('./core');

const source = {
  id: 123,
  sha: 'a'.repeat(40),
  environment: 'Production',
  creator: { login: 'vercel[bot]' },
};
const status = {
  id: 456,
  state: 'success',
  environment_url: 'https://zeouf-luxury-fashion-ecommerce-fixture123.vercel.app',
  creator: { login: 'vercel[bot]' },
};
const record = deployment.recordFrom(source, status);

test('health probe keeps redirects blocked and retains no credential-bearing URL components', async () => {
  let calls = 0;
  const health = await deployment.probeHealth(record, async (url, options) => {
    calls++;
    assert.equal(url, record.url + '/api/health');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers, undefined);
    return new Response(null, {
      status: 302,
      headers: {
        location: 'https://user:password@login.invalid/private-secret?token=secret#secret',
      },
    });
  });
  assert.equal(calls, 1);
  assert.equal(health.accessible, false);
  assert.equal(health.reason, 'redirect');
  assert.deepEqual(health.redirect, {
    origin: 'https://login.invalid',
    path: '[redacted]',
    hasQuery: true,
  });
  assert.doesNotMatch(JSON.stringify(health), /password|private-secret|token|user:/);
  const missingLocation = await deployment.inspectHealthResponse(
    new Response(null, { status: 302 }),
    record.url,
  );
  assert.equal(missingLocation.accessible, false);
  assert.equal(missingLocation.redirect, null);
});

test('only the real health JSON contract passes, never a login HTML page or arbitrary 200', async () => {
  const inspect = (response) => deployment.inspectHealthResponse(response, record.url);
  assert.equal(
    (await inspect(Response.json({ status: 'ok', timestamp: '2026-11-17T00:00:00Z' }))).accessible,
    true,
  );
  for (const response of [
    new Response('<html>Login</html>', { headers: { 'content-type': 'text/html' } }),
    Response.json({ status: 'ok' }),
    Response.json({ status: 'failed', timestamp: '2026-11-17' }),
    Response.json({ status: 'ok', timestamp: 'invalid' }),
    new Response('{', { headers: { 'content-type': 'application/json' } }),
    Response.json({ status: 'ok', timestamp: '2026-11-17' }, { status: 503 }),
    Response.json({ status: 'ok', timestamp: '2026-11-17', extra: 'x'.repeat(9000) }),
  ])
    assert.equal((await inspect(response)).accessible, false);
});

test('health transport errors are sanitized and invalid targets are never requested', async () => {
  const health = await deployment.probeHealth(record, async () => {
    throw new Error('secret request URL');
  });
  assert.equal(health.reason, 'transport-error');
  assert.doesNotMatch(JSON.stringify(health), /secret/);
  await assert.rejects(
    () =>
      deployment.probeHealth({ ...record, url: 'https://example.com' }, () =>
        assert.fail('must not fetch'),
      ),
    /Invalid Zeouf/,
  );
});

test('capture uses a successful Vercel Production deployment and never guesses a revision', async () => {
  const calls = [];
  const get = async (endpoint) => {
    calls.push(endpoint);
    if (endpoint.startsWith('/deployments?'))
      return [{ ...source, creator: { login: 'untrusted' } }, source];
    return [status];
  };
  assert.equal((await deployment.capture(get)).websiteRevision, source.sha);
  assert.equal(calls.length, 2);
  await assert.rejects(
    () =>
      deployment.capture(async (endpoint) =>
        endpoint.startsWith('/deployments?') ? [source] : [{ ...status, state: 'failure' }],
      ),
    /No successful/,
  );
  assert.throws(
    () => deployment.recordFrom(source, { ...status, state: 'pending' }),
    /successful Vercel/,
  );
  assert.throws(
    () => deployment.recordFrom({ ...source, environment: 'Preview' }, status),
    /successful Vercel/,
  );
});

test('deployment identity excludes mutable aliases, other websites and credentials in URLs', () => {
  for (const url of [
    'https://zeouf-luxury-fashion-ecommerce.vercel.app',
    'https://example.com',
    'http://zeouf-luxury-fashion-ecommerce-fixture123.vercel.app',
    'https://token@zeouf-luxury-fashion-ecommerce-fixture123.vercel.app',
    'https://zeouf-luxury-fashion-ecommerce-fixture123.vercel.app/?token=secret',
  ])
    assert.throws(() => deployment.validateRecord({ ...record, url }), /Invalid Zeouf/);
  assert.throws(
    () => deployment.validateRecord({ ...record, websiteRevision: 'main' }),
    /Invalid Zeouf/,
  );
});

test('record verification rejects changed SHA, status identity and URL', async () => {
  const get =
    (d = source, s = status) =>
    async (endpoint) =>
      endpoint.endsWith('/123') ? d : [s];
  await deployment.verifyRecord(record, get());
  await assert.rejects(
    () => deployment.verifyRecord(record, get({ ...source, sha: 'b'.repeat(40) })),
    /identity changed/,
  );
  await assert.rejects(
    () => deployment.verifyRecord(record, get(source, { ...status, id: 789 })),
    /unavailable/,
  );
  await assert.rejects(
    () =>
      deployment.verifyRecord(
        record,
        get(source, {
          ...status,
          environment_url: 'https://zeouf-luxury-fashion-ecommerce-other123.vercel.app',
        }),
      ),
    /identity changed/,
  );
});

test('reports and repair checkouts must match the same deployment bytes, origin and immutable revisions', () => {
  const bytes = Buffer.from(JSON.stringify(record));
  const metadata = {
    websiteRevision: source.sha,
    websiteDeploymentId: '123',
    ecommerceOrigin: record.url,
    websiteDeploymentSha256: core.hash(bytes),
  };
  deployment.validateBinding(metadata, record, bytes);
  for (const change of [
    { websiteRevision: null },
    { websiteRevision: 'b'.repeat(40) },
    { websiteDeploymentId: '999' },
    { ecommerceOrigin: 'https://zeouf-luxury-fashion-ecommerce.vercel.app' },
    { websiteDeploymentSha256: 'wrong' },
  ])
    assert.throws(
      () => deployment.validateBinding({ ...metadata, ...change }, record, bytes),
      /not bound/,
    );
  const packet = {
    reports: [
      {
        codeRevision: 'f'.repeat(40),
        websiteRevision: metadata.websiteRevision,
        websiteDeploymentId: metadata.websiteDeploymentId,
        websiteDeploymentSha256: metadata.websiteDeploymentSha256,
        origin: metadata.ecommerceOrigin,
      },
    ],
  };
  deployment.validatePacket(packet, record, bytes, 'f'.repeat(40), source.sha);
  assert.throws(
    () => deployment.validatePacket({ reports: [] }, record, bytes, 'f'.repeat(40), source.sha),
    /original test reports/,
  );
  assert.throws(
    () => deployment.validatePacket(packet, record, bytes, 'f'.repeat(40), 'b'.repeat(40)),
    /tested deployment/,
  );
  assert.throws(
    () => deployment.validatePacket(packet, record, bytes, 'e'.repeat(40), source.sha),
    /Framework checkout/,
  );
});
