'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { classify, mutate } = require('./mutation');

test('an application mutation must change exactly one match', () => {
  const mutation = { id: 'total', before: 'price * quantity', after: 'price' };
  assert.equal(mutate('total = price * quantity;', mutation), 'total = price;');
  assert.throws(() => mutate('total = 0;', mutation), /exactly one/);
  assert.throws(() => mutate('price * quantity + price * quantity', mutation), /exactly one/);
  assert.throws(
    () => mutate('price * quantity', { ...mutation, after: mutation.before }),
    /exactly one/,
  );
});

const file = 'purchase.test.mjs';
const mutation = { check: 'checkout total', expected: 7500, actual: 5000 };
const passed = { type: 'test:pass', name: mutation.check, file, nesting: 0 };
const failed = {
  ...passed,
  type: 'test:fail',
  failureType: 'testCodeFailure',
  assertion: { operator: 'strictEqual', expected: mutation.expected, actual: mutation.actual },
};
const summary = (success) => ({
  type: 'test:summary',
  success,
  counts: {
    tests: 1,
    failed: Number(!success),
    passed: Number(success),
    skipped: 0,
    cancelled: 0,
    todo: 0,
  },
});

test('clean baseline and mutant survival require complete, passing execution', () => {
  assert.equal(classify([passed, summary(true)], 0, file).outcome, 'passed');
  assert.equal(
    classify([passed, summary(true)], 0, file, [mutation.check], mutation).outcome,
    'survived',
  );
  assert.equal(
    classify([passed, summary(true)], 0, file, ['a different check'], mutation).outcome,
    'invalid',
  );
  assert.equal(classify([passed], 0, file, [mutation.check], mutation).outcome, 'invalid');
});

test('only the intended business assertion detects a mutant', () => {
  const outcome = (event, code = 1) =>
    classify([event, summary(false)], code, file, [mutation.check], mutation).outcome;
  assert.equal(outcome(failed), 'detected');
  assert.equal(outcome({ ...failed, failureType: 'hookFailed' }), 'invalid');
  assert.equal(outcome({ ...failed, assertion: null }), 'invalid');
  assert.equal(outcome({ ...failed, assertion: { ...failed.assertion, actual: 0 } }), 'invalid');
  assert.equal(outcome(failed, null), 'invalid');
});
