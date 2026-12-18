import assert from 'node:assert/strict';
import test from 'node:test';
import { runBacktest, DEFAULT_BACKTEST_CONFIG, runWalkForwardOptimizer } from './backtestEngine.ts';
import { WARMUP, fetchBinanceHistoricalDataset } from './binanceHistory.ts';

const config = {
  ...DEFAULT_BACKTEST_CONFIG,
  strategyId: 'trend_breakout',
  initialCapital: 500,
  atrStopMult: 1,
  slippagePct: 0,
};
const candle = (i, open = 100, high = 101, low = 99, close = 100, volume = 10) => ({
  time: i * 3600,
  open,
  high,
  low,
  close,
  volume,
});
const warm = Array.from({ length: WARMUP }, (_, i) => candle(i));
warm[199] = candle(199, 100, 104, 99, 103, 100);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, `${x} vs ${y}`);

test('warmup excluded, funding charged on remainder, fees reconcile including partial exit', () => {
  const bars = [...warm, candle(200, 103, 106, 102, 105), candle(201, 105, 110, 104, 109)];
  const rates = [200, 201].map((i) => ({ fundingTime: i * 3600000 + 1, fundingRate: 0.001, markPrice: 105 }));
  const s = runBacktest('BTCUSDT', bars, rates, config);
  assert.equal(s.barsCount, 2);
  assert.equal(s.equityCurve.length, 3);
  assert.equal(s.equityCurve[0].equity, 500);
  assert.equal(s.startTime, 200 * 3600);
  assert.equal(s.endTime, 202 * 3600);
  near(s.benchmarkReturnPct, 600 / 103);
  const t = s.trades[0];
  assert.equal(t.entryTime, s.startTime);
  assert.equal(t.partialTriggered, true);
  assert.equal(t.exitReason, 'TP');
  near(t.fundingPaid, 105 * t.size * 0.5 * 0.001);
  near(t.feePaid, (103 + (103 + 31 / 14 + t.exitPrice) / 2) * t.size * 0.0004);
  near(t.feePaid, s.totalFeesUsd);
  near(t.netPnl, t.grossPnl - t.feePaid - t.fundingPaid);
  near(s.finalEquity, 500 + t.netPnl);
  near(s.equityCurve.at(-1).equity, s.finalEquity);
});
test('both targets in the same candle favor the stop, gap exits use open', () => {
  const t = runBacktest('BTCUSDT', [...warm, candle(200, 103, 115, 90)], [], config).trades[0];
  assert.equal(t.exitReason, 'SL');
  assert.equal(t.partialTriggered, false);
  const g = runBacktest(
    'BTCUSDT',
    [...warm, candle(200, 103, 104, 102, 103), candle(201, 91, 92, 90, 91)],
    [],
    config
  );
  assert.equal(g.trades[0].exitPrice, 91);
});
test('unopened future candle cannot change prior equity', () => {
  const initial = [...warm.slice(0, 199), candle(199), candle(200, 100, 104, 99, 103, 100)];
  for (const price of [100, 140]) {
    const s = runBacktest(
      'BTCUSDT',
      [...initial, candle(201, price, price + 1, price - 1, price)],
      [],
      config
    );
    assert.equal(s.equityCurve[1].equity, 500);
    assert.equal(s.trades[0].entryPrice, price);
  }
});
test('missing rates block dependent strategies and empty samples stay empty', () => {
  const bars = Array.from({ length: 380 }, (_, i) => candle(i));
  assert.throws(() => runBacktest('BTCUSDT', bars, [], DEFAULT_BACKTEST_CONFIG), /资金费率/);
  assert.equal(runBacktest('BTCUSDT', bars, [], config).totalTrades, 0);
  assert.deepEqual(runWalkForwardOptimizer('BTCUSDT', bars, [], config), []);
});
test('180 days of 15m history excludes live candle and rejects time gaps', async (t) => {
  const step = 900000,
    end = 1800000000000;
  let gap = false;
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(url, 'http://localhost');
    const start = Number(u.searchParams.get('startTime'));
    const rows = u.pathname.endsWith('klines')
      ? Array.from({ length: Number(u.searchParams.get('limit')) }, (_, i) => [
          start + (i + (gap ? 1 : 0)) * step,
          100,
          101,
          99,
          100,
          10,
        ])
      : [];
    return Response.json(rows);
  });
  const request = () =>
    fetchBinanceHistoricalDataset('BTCUSDT', '15m', 180, () => {}, new AbortController().signal, end);
  const { candles } = await request();
  assert.equal(candles.length, 17280 + WARMUP);
  assert.equal(candles.at(-1).time * 1000, end - step);
  gap = true;
  await assert.rejects(request(), /缺口/);
});

import { compare, drawdownPeriod, investigate, researchDefaults } from './research.ts';
test('research compares common windows and splits without overlapping evaluated bars', () => {
  const candles = Array.from({ length: WARMUP + 180 }, (_, i) => candle(i));
  const dataset = { symbol: 'BTCUSDT', interval: '1h', candles, fundingRates: [] };
  const entries = compare(dataset, researchDefaults);
  assert.equal(entries.length, 3);
  for (const entry of entries) {
    const { early, late, sides, stress } = investigate(dataset, entry);
    assert.equal(early.barsCount, 126);
    assert.equal(early.barsCount + late.barsCount, 180);
    assert.equal(early.endTime, late.startTime);
    assert.equal(late.equityCurve[0].equity, researchDefaults.initialCapital);
    assert.equal(entry.full.startTime, stress.startTime);
    assert.equal(entry.full.endTime, stress.endTime);
    near(sides[0].net + sides[1].net, entry.full.finalEquity - entry.full.initialCapital);
  }
});
test('drawdown follows the latest high water mark and first recovery', () => {
  const equityCurve = [100, 105, 104, 105, 91, 102, 106].map((equity, time) => ({
    time,
    equity,
    drawdownPct: time ? Math.max(0, ((105 - equity) / 105) * 100) : 0,
  }));
  const { peak, low, recovery } = drawdownPeriod({ equityCurve });
  assert.equal(peak.time, 3);
  assert.equal(low.time, 4);
  assert.equal(recovery.time, 6);
  assert.equal(drawdownPeriod({ equityCurve: equityCurve.slice(0, 6) }).recovery, undefined);
});
