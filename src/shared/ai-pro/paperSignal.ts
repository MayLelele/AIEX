import type { AiStrategy, StrategyInterval, StrategyDeployment } from './types';

export type SignalSide = 'LONG' | 'SHORT';
export type PaperRule = { interval: StrategyInterval; fast: number; slow: number; takeProfitPct: number };
export const intervalSeconds: Record<StrategyInterval, number> = { '15m': 900, '1h': 3600, '4h': 14400 };

export function paperRuleFor(strategy: AiStrategy): PaperRule | null {
  const signal = strategy.nodes.find((n) => n.id === 'node-signal' && n.enabled);
  const exec = strategy.nodes.find((n) => n.id === 'node-exec' && n.enabled);
  const exit = strategy.nodes.find((n) => n.id === 'node-exit' && n.enabled);
  if (strategy.marketType !== 'USDS_M_FUTURES' || !signal || !exec || !exit) return null;
  const fast = Number(signal.params.find((p) => p.key === 'emaFast')?.value);
  const slow = Number(signal.params.find((p) => p.key === 'emaSlow')?.value);
  const takeProfitPct = Number(exit.params.find((p) => p.key === 'takeProfitPct')?.value);
  if (!Number.isInteger(fast) || !Number.isInteger(slow) || fast < 2 || slow <= fast || slow > 200 ||
      !Number.isFinite(takeProfitPct) || takeProfitPct <= 0 || takeProfitPct >= 100 ||
      !Object.hasOwn(intervalSeconds, strategy.interval)) return null;
  return { interval: strategy.interval, fast, slow, takeProfitPct };
}

export function ema(values: number[], period: number): number[] {
  const weight = 2 / (period + 1);
  let prev = values[0] ?? 0;
  return values.map((v, i) => (prev = i ? v * weight + prev * (1 - weight) : v));
}

export function crossAt(fast: number[], slow: number[], i: number): SignalSide | null {
  if (i < 1 || ![fast[i], slow[i], fast[i - 1], slow[i - 1]].every(Number.isFinite)) return null;
  if (fast[i] > slow[i] && fast[i - 1] <= slow[i - 1]) return 'LONG';
  if (fast[i] < slow[i] && fast[i - 1] >= slow[i - 1]) return 'SHORT';
  return null;
}

export function closedBars<T extends { time: number; close: number }>(bars: T[], interval: StrategyInterval, now: number): T[] {
  return bars.filter((b) => Number.isFinite(b.time) && Number.isFinite(b.close) && b.close > 0 && (b.time + intervalSeconds[interval]) * 1000 <= now);
}

export function utcDay(now = Date.now()): string { return new Date(now).toISOString().slice(0, 10); }
export function currentDayPnl(dep: StrategyDeployment, now = Date.now()): number {
  return dep.dailyPnlDate === utcDay(now) ? (dep.dailyPnlUsd ?? 0) : 0;
}
