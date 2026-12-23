import type { AiStrategy } from '@/shared/ai-pro/types';
import { simulateDetailedBacktest, type SimpleBar } from './strategyBacktest';

export interface TuneParams {
  fast: number;
  slow: number;
  stopLoss: number;
  takeProfit: number;
}

export interface TuneScore {
  returnPct: number;
  drawdownPct: number;
  trades: number;
}

export interface TuneOption {
  id: 'STEADY' | 'GROWTH';
  params: TuneParams;
  /** 仅来自验证段：挑选参数时没有使用过的后 30% K 线 */
  check: TuneScore;
}

export interface TuneResult {
  current: { params: TuneParams; check: TuneScore };
  options: TuneOption[];
  checkBars: number;
  tried: number;
}

const EMA_PAIRS = [[8, 21], [12, 26], [20, 50], [30, 80], [50, 100]] as const;
const STOPS = [1.2, 1.8, 2.5];
const PROFITS = [3, 5, 8];
const MIN_TRADES = 5;

const KEYS: Array<[keyof TuneParams, string, string]> = [
  ['fast', 'node-signal', 'emaFast'],
  ['slow', 'node-signal', 'emaSlow'],
  ['stopLoss', 'node-exit', 'stopLossPct'],
  ['takeProfit', 'node-exit', 'takeProfitPct'],
];

export function toPatches(params: TuneParams) {
  return KEYS.map(([key, nodeId, paramKey]) => ({ nodeId, paramKey, value: params[key] }));
}

function readParams(strategy: AiStrategy): TuneParams {
  const out = {} as TuneParams;
  for (const [key, nodeId, paramKey] of KEYS) {
    out[key] = Number(strategy.nodes.find((n) => n.id === nodeId)?.params.find((p) => p.key === paramKey)?.value);
  }
  return out;
}

function withParams(strategy: AiStrategy, params: TuneParams): AiStrategy {
  const patches = toPatches(params);
  return {
    ...strategy,
    nodes: strategy.nodes.map((n) => ({
      ...n,
      params: n.params.map((p) => {
        const patch = patches.find((x) => x.nodeId === n.id && x.paramKey === p.key);
        return patch ? { ...p, value: patch.value } : p;
      }),
    })),
  };
}

/** 前 70% K 线挑参数，后 30% 只用来验证，避免把过拟合的收益当成建议依据。 */
export function tuneStrategy(strategy: AiStrategy, bars: SimpleBar[], capital: number, feePct: number): TuneResult {
  const split = Math.floor(bars.length * 0.7);
  const train = bars.slice(0, split);
  const score = (params: TuneParams, data: SimpleBar[], from?: number): TuneScore => {
    const { metrics } = simulateDetailedBacktest(withParams(strategy, params), data, true, capital, feePct, from);
    return { returnPct: metrics.netReturnPct, drawdownPct: metrics.maxDrawdownPct, trades: metrics.totalTrades };
  };

  const current = readParams(strategy);
  const base = score(current, train);
  const candidates = EMA_PAIRS.flatMap(([fast, slow]) =>
    STOPS.flatMap((stopLoss) => PROFITS.map((takeProfit) => ({ fast, slow, stopLoss, takeProfit })))
  )
    .filter((p) => KEYS.some(([k]) => p[k] !== current[k]))
    .map((params) => ({ params, train: score(params, train) }))
    .filter((c) => c.train.trades >= MIN_TRADES);

  const growth = candidates
    .filter((c) => c.train.returnPct > base.returnPct)
    .sort((a, b) => b.train.returnPct - a.train.returnPct)[0];
  const steady = candidates
    .filter((c) => c !== growth && c.train.returnPct > 0 && c.train.drawdownPct < base.drawdownPct)
    .sort((a, b) => a.train.drawdownPct - b.train.drawdownPct)[0];

  const options: TuneOption[] = [];
  if (steady) options.push({ id: 'STEADY', params: steady.params, check: score(steady.params, bars, split) });
  if (growth) options.push({ id: 'GROWTH', params: growth.params, check: score(growth.params, bars, split) });
  return {
    current: { params: current, check: score(current, bars, split) },
    options,
    checkBars: bars.length - split,
    tried: candidates.length,
  };
}
