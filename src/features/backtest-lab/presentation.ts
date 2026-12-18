import { formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import {
  BACKTEST_STRATEGIES,
  type BacktestConfig,
  type BacktestSummary,
  type StrategyId,
} from './backtestEngine';
import type { BacktestInterval, HistoricalDataset } from './binanceHistory';
import type { SymbolCode } from '@/shared/binance/types';

export interface Setup {
  symbol: SymbolCode;
  interval: BacktestInterval;
  days: number;
  config: BacktestConfig;
}
export interface Report {
  setup: Setup;
  dataset: HistoricalDataset;
  summary: BacktestSummary;
  created: number;
}
export const strategy = (id: StrategyId) => BACKTEST_STRATEGIES.find((s) => s.id === id)!;
export const tone = (v: number) => (v > 0 ? 'text-buy' : v < 0 ? 'text-sell' : 'text-foreground');
export const pct = (v: number) => formatSignedUsd(v) + '%';
export const ratio = (v: number) => (v === Infinity ? '∞' : Number.isFinite(v) ? formatUsd(v) : '—');
export const date = (seconds: number) => {
  const d = new Date(seconds * 1000);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
