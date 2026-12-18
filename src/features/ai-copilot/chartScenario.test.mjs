import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const source = buildSync({
  entryPoints: [fileURLToPath(new URL('./chartScenario.ts', import.meta.url))],
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
  bundle: true,
  write: false,
  platform: 'node',
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', source)(mod);
const { chartScenarios, comparePrice, ratioLabel } = mod.exports;

const sample = {
  symbol: 'ETHUSDT',
  analyze: true,
  support: 100,
  resistance: 110,
  lastPrice: 103,
  last20: Array.from({ length: 20 }, (_, i) => ({ low: 100 + (i % 7), high: 102 + (i % 7) })),
};

test('long and short bands use the same confirmed chart levels and average range', () => {
  const [long, short] = chartScenarios(sample);
  assert.deepEqual(long.position, { entry: 101, stop: 99, target: 110 });
  assert.deepEqual(short.position, { entry: 109, stop: 111, target: 100 });
  assert.equal(long.riskReward, 4.5);
  assert.equal(comparePrice(long, 103).ratio, 7 / 4);
  assert.equal(comparePrice(short, 103).ratio, 3 / 8);
  assert.equal(chartScenarios({ ...sample, lastPrice: 108 })[0].long, false);
  assert.equal(ratioLabel(0.002), '<0.01');
});

test('checking prices never moves the stored levels and treats exact boundaries as reached', () => {
  const [long, short] = chartScenarios(sample);
  for (const [plan, quotes] of [
    [long, [105, 101, 100, 99.5, 99, 98, 110, 111]],
    [short, [105, 109, 110, 110.5, 111, 112, 100, 99]],
  ]) {
    const saved = structuredClone(plan);
    assert.deepEqual(
      quotes.map((q) => comparePrice(plan, q).state),
      ['waiting', 'testing', 'testing', 'outside', 'invalid', 'invalid', 'target', 'target'],
    );
    assert.deepEqual(plan, saved);
  }
});

test('skip narrow, partial, non-finite or flat data and leave unrelated tool receipts alone', () => {
  for (const patch of [
    { support: undefined },
    { support: 104 },
    { resistance: Infinity },
    { resistance: 102, lastPrice: 101 },
    { last20: sample.last20.slice(0, 9) },
    { last20: Array(20).fill({ high: 105, low: 105 }) },
    { last20: Array(20).fill({ high: NaN, low: 101 }) },
    { analyze: false, drawn: ['support'] },
  ])
    assert.deepEqual(chartScenarios({ ...sample, ...patch }), []);
  assert.equal(chartScenarios({ ...sample, analyze: false, drawn: ['support', 'resistance'] }).length, 2);
});

test('small tick prices do not collapse to zero, explicit drawings retain their anchors', () => {
  const [long] = chartScenarios({
    ...sample,
    symbol: 'TINYUSDT',
    support: 0.000003,
    resistance: 0.000004,
    lastPrice: 0.00000325,
    last20: Array(20).fill({ low: 0.000003, high: 0.0000032 }),
  });
  assert.deepEqual(long.position, { entry: 0.0000031, stop: 0.0000029, target: 0.000004 });
  const position = { entry: 103, stop: 106.003, target: 95.082 };
  const plans = chartScenarios({ ...sample, position, analyze: false });
  assert.equal(plans.length, 1);
  assert.deepEqual(plans[0].position, position);
  assert.equal(comparePrice(plans[0], 103).state, 'drawing');
  assert.deepEqual(chartScenarios({ ...sample, position: { ...position, stop: 102 } }), []);
});

test('band evidence counts candles and excludes the forming live candle', () => {
  const [long, short] = chartScenarios(sample);
  const last20 = [
    { low: 100, high: 103, close: 102 },
    { low: 100, high: 103, close: 100 },
    { low: 107, high: 109, close: 108 },
    { low: 100, high: 110, close: 104 },
  ];
  const evidence = mod.exports.bandHistory;
  assert.deepEqual(evidence({ last20 }, long), { low: 100, high: 101, count: 3, touches: 2, returns: 1 });
  assert.deepEqual(evidence({ last20 }, short), { low: 109, high: 110, count: 3, touches: 1, returns: 1 });
  assert.deepEqual(evidence({ last20, replay: true }, short), {
    low: 109,
    high: 110,
    count: 4,
    touches: 2,
    returns: 2,
  });
});
