import {
  BACKTEST_STRATEGIES,
  DEFAULT_BACKTEST_CONFIG,
  needsFunding,
  runBacktest,
  type BacktestConfig,
  type BacktestSummary,
} from './backtestEngine.ts';
import { WARMUP, type HistoricalDataset } from './binanceHistory.ts';

export const researchDefaults = {
  initialCapital: 10000,
  maxLeverage: 3,
  riskPerTradePct: 1,
  feeRatePct: 0.04,
  slippagePct: 0.02,
};
export type Assumptions = typeof researchDefaults;

export function compare(dataset: HistoricalDataset, assumptions: Assumptions) {
  const { symbol, candles, fundingRates } = dataset;
  return BACKTEST_STRATEGIES.filter((s) => fundingRates.length || !needsFunding(s.id)).map((meta) => {
    const config: BacktestConfig = { ...DEFAULT_BACKTEST_CONFIG, ...assumptions, strategyId: meta.id };
    const full = runBacktest(symbol, candles, fundingRates, config);
    return { meta, config, full };
  });
}
export type Entry = ReturnType<typeof compare>[number];

export function investigate(dataset: HistoricalDataset, entry: Entry) {
  const { symbol, candles, fundingRates } = dataset;
  const { full, config } = entry;
  const boundary = WARMUP + Math.floor(((candles.length - WARMUP) * 7) / 10);
  const early = runBacktest(symbol, candles.slice(0, boundary), fundingRates, config);
  const late = runBacktest(symbol, candles, fundingRates, config, boundary);
  const stress = runBacktest(symbol, candles, fundingRates, {
    ...config,
    feeRatePct: config.feeRatePct * 2,
    slippagePct: config.slippagePct * 2,
  });
  const sides = (['LONG', 'SHORT'] as const).map((side) => {
    const trades = full.trades.filter((t) => t.side === side);
    return { side, count: trades.length, net: trades.reduce((n, t) => n + t.netPnl, 0) };
  });
  return { early, late, stress, sides };
}

export function drawdownPeriod(full: BacktestSummary) {
  const curve = full.equityCurve;
  let low = 0,
    peak = 0;
  for (let i = 1; i < curve.length; i++) if (curve[i].drawdownPct > curve[low].drawdownPct) low = i;
  for (let i = 1; i < low; i++) if (curve[i].equity >= curve[peak].equity) peak = i;
  const recovery = curve.find((p, i) => i > low && p.equity >= curve[peak].equity);
  return { peak: curve[peak], low: curve[low], recovery };
}
