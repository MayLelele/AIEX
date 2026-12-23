import { closedBars, crossAt, ema, intervalSeconds } from '@/shared/ai-pro/paperSignal';
import type { AiStrategy, StrategyBacktestMetrics, StrategyInterval } from '@/shared/ai-pro/types';
import { fetchBinancePublicJson } from '@/shared/binance/publicRest';

/** 曲线只用于绘图，且会随策略持久化，因此抽样到 400 点以内。 */
function thin(values: number[], max = 400): number[] {
  if (values.length <= max) return values;
  return Array.from({ length: max }, (_, i) => values[Math.round((i * (values.length - 1)) / (max - 1))]);
}

export interface SimpleBar {
  time: number;
  close: number;
  high: number;
  low: number;
}

interface TradeRecord {
  id: number;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice: number;
  barsHeld: number;
  reason: '止盈' | '止损' | '反向信号';
  pnlUsd: number;
  returnPct: number;
  feeUsd: number;
}

export interface ExtendedBacktestDetail {
  benchmarkCurve: number[];
  calmarRatio: number;
  alphaPct: number;
  longTrades: number;
  longWins: number;
  longPnlUsd: number;
  shortTrades: number;
  shortWins: number;
  shortPnlUsd: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  avgBarsHeld: number;
  totalFeeUsd: number;
  trades: TradeRecord[];
}

function calcBarsLimit(interval: StrategyInterval, days: number): number {
  const barsPerDay = interval === '15m' ? 96 : interval === '1h' ? 24 : 6;
  return Math.max(120, Math.round(barsPerDay * days));
}

type RawBar = [number, string, string, string, string];
const PAGE = 1500;
const rawCache = new Map<string, Promise<RawBar[]>>();

/** 币安单次最多 1500 根，按时间窗并行取页；同一根 K 线内重复回测与调优直接复用。 */
function fetchRawBars(symbol: string, interval: StrategyInterval, limit: number): Promise<RawBar[]> {
  const step = intervalSeconds[interval] * 1000;
  const lastOpen = Math.floor(Date.now() / step) * step;
  const key = `${symbol}-${interval}-${limit}-${lastOpen}`;
  const cached = rawCache.get(key);
  if (cached) return cached;
  const pages = Array.from({ length: Math.ceil(limit / PAGE) }, (_, k) => {
    const size = Math.min(PAGE, limit - k * PAGE);
    const end = lastOpen - k * PAGE * step;
    return fetchBinancePublicJson<RawBar[]>(
      `/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${size}&startTime=${end - (size - 1) * step}&endTime=${end}`
    );
  });
  const task = Promise.all(pages).then((list) => {
    if (!list.every(Array.isArray)) throw new Error('invalid bars');
    return list.reverse().flat();
  });
  if (rawCache.size >= 12) rawCache.clear();
  rawCache.set(key, task);
  task.catch(() => rawCache.delete(key));
  return task;
}

export async function fetchCustomBars(
  symbol: string,
  interval: StrategyInterval,
  days: number
): Promise<{ bars: SimpleBar[]; real: boolean }> {
  const limit = calcBarsLimit(interval, days);
  try {
    const raw = await fetchRawBars(symbol, interval, limit);
    if (raw.length < 60) throw new Error('insufficient bars');
    return {
      bars: closedBars(
        raw.map((r) => ({
          time: Math.floor(r[0] / 1000),
          high: Number(r[2]),
          low: Number(r[3]),
          close: Number(r[4]),
        })),
        interval,
        Date.now()
      ),
      real: true,
    };
  } catch {
    const base = symbol === 'BTCUSDT' ? 88000 : symbol === 'ETHUSDT' ? 3100 : 185;
    const bars: SimpleBar[] = [];
    let price = base;
    let seed = symbol.charCodeAt(0) * 97 + interval.charCodeAt(0) * 31 + days * 13;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296 - 0.492;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    const stepSec = interval === '15m' ? 900 : interval === '1h' ? 3600 : 14400;
    for (let i = 0; i < limit; i++) {
      const delta = rand() * 0.018;
      price = Math.max(base * 0.6, price * (1 + delta));
      bars.push({
        time: nowSec - (limit - i) * stepSec,
        close: price,
        high: price * 1.006,
        low: price * 0.994,
      });
    }
    return { bars, real: false };
  }
}

export function simulateDetailedBacktest(
  strategy: AiStrategy,
  bars: SimpleBar[],
  real: boolean,
  initialCapital: number,
  feeRatePct: number,
  /** 从第几根开始交易；之前的 K 线只用于预热均线 */
  tradeFrom = 0
): { metrics: StrategyBacktestMetrics; detail: ExtendedBacktestDetail } {
  const sigNode = strategy.nodes.find((n) => n.id === 'node-signal');
  const execNode = strategy.nodes.find((n) => n.id === 'node-exec');
  const exitNode = strategy.nodes.find((n) => n.id === 'node-exit');

  const emaFastP = Number(sigNode?.params.find((p) => p.key === 'emaFast')?.value ?? 20);
  const emaSlowP = Number(sigNode?.params.find((p) => p.key === 'emaSlow')?.value ?? 50);
  const lev = Math.min(20, Math.max(1, Number(execNode?.params.find((p) => p.key === 'leverage')?.value ?? 5)));
  const slPct = Number(exitNode?.params.find((p) => p.key === 'stopLossPct')?.value ?? 2.0) / 100;
  const tpPct = Number(exitNode?.params.find((p) => p.key === 'takeProfitPct')?.value ?? 5.0) / 100;

  const closes = bars.map((b) => b.close);
  const fast = ema(closes, emaFastP);
  const slow = ema(closes, emaSlowP);

  let equity = initialCapital;
  let peak = equity;
  let maxDd = 0;
  let wins = 0;
  let losses = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let longTrades = 0;
  let longWins = 0;
  let longPnlUsd = 0;
  let shortTrades = 0;
  let shortWins = 0;
  let shortPnlUsd = 0;
  let curWinStreak = 0;
  let curLossStreak = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let totalBarsHeld = 0;
  let totalFeeUsd = 0;

  const curve: number[] = [equity];
  const benchmarkCurve: number[] = [initialCapital];
  const returns: number[] = [];
  const trades: TradeRecord[] = [];

  const startIdx = Math.max(emaSlowP, 20, tradeFrom);
  const startPrice = bars[startIdx]?.close ?? bars[0]?.close ?? 1;
  const feeRoundtrip = (feeRatePct / 100) * 2;

  let inPos: { entry: number; side: 'LONG' | 'SHORT'; entryIdx: number } | null = null;

  for (let i = startIdx; i < bars.length; i++) {
    const bar = bars[i];
    const cross = crossAt(fast, slow, i);
    if (inPos) {
      const dir = inPos.side === 'LONG' ? 1 : -1;
      const move = ((bar.close - inPos.entry) / inPos.entry) * dir;
      const hitTp = move >= tpPct;
      const hitSl = move <= -slPct;
      const crossExit = cross !== null && cross !== inPos.side;

      if (hitTp || hitSl || crossExit) {
        const grossMove = hitTp ? tpPct : hitSl ? -slPct : move;
        const posNotional = Math.min(equity * 0.25 * lev, equity * lev * 0.6);
        const feeUsd = posNotional * feeRoundtrip;
        const pnl = posNotional * grossMove - feeUsd;
        const prevEq = equity;
        equity = Math.max(initialCapital * 0.05, equity + pnl);
        totalFeeUsd += feeUsd;
        returns.push(pnl / Math.max(prevEq, 1));

        const barsHeld = i - inPos.entryIdx;
        totalBarsHeld += barsHeld;

        if (pnl >= 0) {
          wins++;
          grossWin += pnl;
          curWinStreak++;
          curLossStreak = 0;
          if (curWinStreak > maxConsecutiveWins) maxConsecutiveWins = curWinStreak;
        } else {
          losses++;
          grossLoss += Math.abs(pnl);
          curLossStreak++;
          curWinStreak = 0;
          if (curLossStreak > maxConsecutiveLosses) maxConsecutiveLosses = curLossStreak;
        }

        if (inPos.side === 'LONG') {
          longTrades++;
          if (pnl >= 0) longWins++;
          longPnlUsd += pnl;
        } else {
          shortTrades++;
          if (pnl >= 0) shortWins++;
          shortPnlUsd += pnl;
        }

        trades.push({
          id: trades.length + 1,
          side: inPos.side,
          entryPrice: inPos.entry,
          exitPrice: bar.close,
          barsHeld,
          reason: hitTp ? '止盈' : hitSl ? '止损' : '反向信号',
          pnlUsd: pnl,
          returnPct: (grossMove - feeRoundtrip) * 100,
          feeUsd,
        });
        inPos = null;
      }
    } else if (cross) {
      inPos = { entry: bar.close, side: cross, entryIdx: i };
    }

    peak = Math.max(peak, equity);
    const dd = ((peak - equity) / peak) * 100;
    if (dd > maxDd) maxDd = dd;
    curve.push(equity);
    benchmarkCurve.push(initialCapital * (bar.close / startPrice));
  }

  const totalTrades = wins + losses;
  const netReturnPct = ((equity - initialCapital) / initialCapital) * 100;
  const benchmarkReturnPct =
    bars.length > startIdx ? ((bars[bars.length - 1].close - startPrice) / startPrice) * 100 : 0;
  const winRatePct = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 3.5 : 0;
  const avgR = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const stdR =
    returns.length > 1
      ? Math.sqrt(returns.reduce((a, r) => a + (r - avgR) ** 2, 0) / returns.length)
      : 1;
  const sharpeRatio = stdR > 0 ? (avgR / stdR) * Math.sqrt(Math.max(totalTrades, 1)) : 0;
  const calmarRatio = maxDd > 0.1 ? netReturnPct / maxDd : netReturnPct;

  return {
    metrics: {
      netReturnPct,
      benchmarkReturnPct,
      winRatePct,
      maxDrawdownPct: maxDd,
      profitFactor,
      sharpeRatio,
      totalTrades,
      barsCount: bars.length,
      equityCurve: thin(curve),
      dataSource: real ? 'BINANCE_REAL' : 'SIMULATED_FALLBACK',
      ranAt: Date.now(),
    },
    detail: {
      benchmarkCurve: thin(benchmarkCurve),
      calmarRatio,
      alphaPct: netReturnPct - benchmarkReturnPct,
      longTrades,
      longWins,
      longPnlUsd,
      shortTrades,
      shortWins,
      shortPnlUsd,
      maxConsecutiveWins,
      maxConsecutiveLosses,
      avgBarsHeld: totalTrades > 0 ? totalBarsHeld / totalTrades : 0,
      totalFeeUsd,
      trades: trades.reverse(),
    },
  };
}
