'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { command } = require('../ecommerce-repair/runtime');
const {
  captureRevision,
  hydrateRevision,
  loadRevision,
  restoreRevision,
  verifyHydratedRevision,
} = require('./revisions');

test('case revisions deduplicate, restore earlier bytes and reject corrupted or missing inputs', () => {
  const temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'zeouf-revision-test-'));
  try {
    const source = path.join(temporary, 'source');
    const store = path.join(temporary, 'store');
    fs.mkdirSync(source);
    command('git', ['init', '--quiet'], source);
    const policy = 'tests/ecommerce/public.spec.ts';
    const write = (file, value) => {
      const target = path.join(source, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, value);
    };
    for (const file of [
      '.nvmrc',
      'config/ecommerce-project.json',
      'config/ecommerce-staging.schema.json',
      'config/project.schema.json',
      'package.json',
      'package-lock.json',
      'playwright.config.ts',
      'tsconfig.json',
      'specs/ecommerce/requirements/case-catalog.json',
      'specs/ecommerce/requirements/check-links.json',
    ])
      write(file, '{}');
    write(policy, 'initial assertion');
    write('config/ecommerce-staging.json', 'private local config');
    command('git', ['add', '.'], source);
    const capture = () => captureRevision(source, store, 'TC-CHK-001-01', () => [policy]);
    const original = capture();
    assert.equal(capture().id, original.id);
    assert.equal(Object.hasOwn(original.manifest.files, 'config/ecommerce-staging.json'), false);
    write(policy, 'changed assertion');
    const updated = capture();
    assert.notEqual(updated.id, original.id);
    const restored = restoreRevision(store, updated.id, original.id);
    assert.notEqual(restored, original.id);
    const destination = path.join(temporary, 'hydrated');
    const manifest = hydrateRevision(store, restored, destination);
    assert.equal(manifest.parent, updated.id);
    assert.equal(manifest.restoredFrom, original.id);
    assert.equal(fs.readFileSync(path.join(destination, policy), 'utf8'), 'initial assertion');
    assert.equal(fs.readFileSync(path.join(source, policy), 'utf8'), 'changed assertion');
    verifyHydratedRevision(destination, manifest);
    fs.writeFileSync(path.join(destination, policy), 'corrupted hydrated input');
    assert.throws(() => verifyHydratedRevision(destination, manifest), /Run source changed/);
    assert.throws(() => hydrateRevision(store, original.id, destination), { code: 'EEXIST' });
    const blob = path.join(store, 'blobs', original.manifest.files[policy]);
    fs.writeFileSync(blob, 'edited revision bytes');
    const unavailable = path.join(temporary, 'unavailable');
    assert.throws(() => hydrateRevision(store, original.id, unavailable), /digest verification/);
    assert.equal(fs.existsSync(unavailable), false);
    fs.unlinkSync(blob);
    assert.throws(() => hydrateRevision(store, original.id, unavailable), { code: 'ENOENT' });
    assert.throws(() => loadRevision(store, '../store'), /Invalid revision digest/);
  } finally {
    if (path.dirname(fs.realpathSync(temporary)) === fs.realpathSync(os.tmpdir()))
      fs.rmSync(temporary, { recursive: true, force: true });
  }
});
