import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('./riskGuard.ts', import.meta.url))],
  platform: 'node', bundle: true, write: false,
  alias: { '@': fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '') },
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', 'window', outputFiles[0].text)(
  mod, mod.exports, createRequire(import.meta.url), { localStorage: { getItem: () => null, setItem() {} } });
const { accountDayPnl, dayLossBlock, deploymentDayPnl, entryBlock, frequencyUsage } = mod.exports;

const now = Date.UTC(2026, 11, 23, 12);
const today = '2026-12-23';
const guardrails = {
  maxSingleOrderUsd: 5000, maxDailyLossUsd: 2000, maxLeverage: 15, maxConcurrentStrategies: 10,
  maxPriceDeviationPct: 1.5, symbolWhitelist: ['BTCUSDT'], maxDailyEntries: 3, cooldownMinutes: 15, closeOnDailyLoss: true,
};
const dep = (o = {}) => ({
  id: 'd1', strategyId: 's1', symbol: 'BTCUSDT', budgetUsd: 1500, maxLeverage: 5, maxDailyLossUsd: 600, ...o,
});
const pos = (o = {}) => ({ deploymentId: 'd1', symbol: 'BTCUSDT', side: 'LONG', entryPrice: 100, size: 10, leverage: 5, margin: 200, openFee: 0, ...o });
const ctx = (o = {}) => ({
  deployments: [dep()], positions: [], priceOf: () => 100, guardrails, futuresAllowed: true, price: 100, now, ...o,
});

test('floating loss counts toward the daily limit before anything is closed', () => {
  const held = { deployments: [dep()], positions: [pos()], guardrails, now };
  assert.equal(dayLossBlock(dep(), { ...held, priceOf: () => 45 }), null);
  assert.equal(dayLossBlock(dep(), { ...held, priceOf: () => 39 }).code, 'DAILY_LOSS');
});

test('realized and floating add up, and yesterday does not count', () => {
  const d = dep({ dailyPnlDate: today, dailyPnlUsd: -400 });
  assert.equal(dayLossBlock(d, { deployments: [d], positions: [pos()], priceOf: () => 75, guardrails, now }).code, 'DAILY_LOSS');
  const old = dep({ dailyPnlDate: '2026-12-22', dailyPnlUsd: -900 });
  assert.equal(dayLossBlock(old, { deployments: [old], positions: [], priceOf: () => 100, guardrails, now }), null);
});

test('unavailable prices never invent a floating loss', () => {
  assert.equal(deploymentDayPnl(dep(), [pos()], () => Number.NaN, now).total, 0);
});

test('several strategies below their own limits still trip the account limit', () => {
  const deps = [1, 2, 3, 4].map((i) => dep({ id: `d${i}`, strategyId: `s${i}`, dailyPnlDate: today, dailyPnlUsd: -500, status: i === 4 ? 'DEACTIVATED' : 'RUNNING' }));
  assert.equal(accountDayPnl(deps, [], () => 100, now).total, -2000);
  assert.equal(dayLossBlock(deps[0], { deployments: deps, positions: [], priceOf: () => 100, guardrails, now }).code, 'ACCOUNT_LOSS');
});

test('entries are capped per strategy per day, across redeployments', () => {
  const deps = [dep({ dayEntriesDate: today, dayEntries: 1 }), dep({ id: 'd2', dayEntriesDate: today, dayEntries: 2 })];
  assert.equal(entryBlock(deps[0], ctx({ deployments: deps })).code, 'DAILY_ENTRIES');
  assert.equal(entryBlock(deps[0], ctx({ deployments: deps, guardrails: { ...guardrails, maxDailyEntries: 0 } })), null);
  assert.equal(frequencyUsage('s1', deps, guardrails, now + 86_400_000).entriesToday, 0);
});

test('cooldown blocks until the interval has fully elapsed', () => {
  const at = (min) => entryBlock(dep(), ctx({ deployments: [dep({ lastTradeAt: now - min * 60_000 })] }));
  assert.equal(at(14).code, 'COOLDOWN');
  assert.equal(at(15), null);
});

test('price deviation applies to signals only', () => {
  assert.equal(entryBlock(dep(), ctx({ price: 102, signalPrice: 100 })).code, 'PRICE_DEVIATION');
  assert.equal(entryBlock(dep(), ctx({ price: 101, signalPrice: 100 })), null);
  assert.equal(entryBlock(dep(), ctx({ price: 102 })), null);
});

test('static limits report their own reason', () => {
  assert.equal(entryBlock(dep(), ctx({ futuresAllowed: false })).code, 'PERMISSION');
  assert.equal(entryBlock(dep({ symbol: 'SOLUSDT' }), ctx()).code, 'WHITELIST');
  assert.equal(entryBlock(dep({ maxLeverage: 20 }), ctx()).code, 'LEVERAGE');
  assert.equal(entryBlock(dep({ budgetUsd: 6000 }), ctx()).code, 'ORDER_SIZE');
});
