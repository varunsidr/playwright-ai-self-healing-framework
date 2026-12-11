'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { load, websiteRequire } = require('../../../scripts/ecommerce-contracts/source');

test('TC-CNT-04-CORE renders local time remaining, then stays at zero and clears its timer', ({
  mock,
}) => {
  const website = websiteRequire();
  const { renderToStaticMarkup } = website('react-dom/server');
  const end = new Date(2026, 11, 31, 23, 59, 59).getTime();
  const twoSecondsBefore = end - 2000;
  mock.timers.enable({ apis: ['Date', 'setInterval'], now: end - 93_784_000 });

  let state;
  let start;
  const { default: SaleBanner } = load(
    'src/components/SaleBanner.tsx',
    {
      react: {
        useState(initial) {
          state ??= initial();
          return [state, (next) => (state = next)];
        },
        useEffect(effect) {
          start = effect;
        },
      },
      'react/jsx-runtime': website('react/jsx-runtime'),
    },
    undefined,
    { globals: { Date, setInterval, clearInterval } },
  );

  function expectDisplay(expected) {
    const markup = renderToStaticMarkup(SaleBanner());
    const units = [...markup.matchAll(/>(\d+)<\/span><span[^>]*>(Days|Hrs|Min|Sec)<\/span>/g)];
    assert.deepEqual(
      units.map(([, , label]) => label),
      ['Days', 'Hrs', 'Min', 'Sec'],
    );
    assert.deepEqual(
      units.map(([, value]) => value),
      expected,
    );
    assert.doesNotMatch(markup, /<(?:button|input|form|a)\b/i);
  }

  expectDisplay(['01', '02', '03', '04']);
  mock.timers.setTime(twoSecondsBefore - 1000);
  const stop = start();
  mock.timers.tick(1000);
  expectDisplay(['00', '00', '00', '02']);
  mock.timers.tick(1000);
  expectDisplay(['00', '00', '00', '01']);
  mock.timers.tick(1000);
  expectDisplay(['00', '00', '00', '00']);
  mock.timers.tick(1000);
  expectDisplay(['00', '00', '00', '00']);

  stop();
  const lastState = state;
  mock.timers.tick(1000);
  assert.equal(state, lastState);
});
