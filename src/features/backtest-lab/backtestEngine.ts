import type { CandleBar, SymbolCode } from '@/shared/binance/types';
import { WARMUP, type HistoricalFundingPoint } from './binanceHistory.ts';

export type StrategyId =
  'trend_trailing' | 'multi_factor_consensus' | 'funding_squeeze' | 'trend_breakout' | 'bollinger_reversion';

export interface StrategyMeta {
  id: StrategyId;
  name: string;
  description: string;
}

export const BACKTEST_STRATEGIES: StrategyMeta[] = [
  {
    id: 'multi_factor_consensus',
    name: '多因子共振',
    description: '结合 EMA 趋势、RSI 动量、成交量与资金费率，四项条件同时满足时入场。',
  },
  {
    id: 'trend_trailing',
    name: '趋势回踩',
    description: '顺 EMA 趋势等待回踩，按 ATR 移动止损，不设固定止盈。',
  },
  {
    id: 'funding_squeeze',
    name: '资金费率反转',
    description: '资金费率或 RSI 达到极值后，等待动量和反转 K 线确认。',
  },
  {
    id: 'trend_breakout',
    name: '唐奇安突破',
    description: '沿 EMA200 方向，放量突破前 20 根 K 线高点或低点时入场。',
  },
  {
    id: 'bollinger_reversion',
    name: '布林带回归',
    description: '价格越过 2.2 倍标准差轨道，结合 RSI 和反转 K 线入场。',
  },
];

export function needsFunding(id: StrategyId) {
  return id === 'multi_factor_consensus' || id === 'funding_squeeze';
}

export interface BacktestConfig {
  strategyId: StrategyId;
  initialCapital: number;
  riskPerTradePct: number; // 单笔最大风险占当前权益百分比，如 1.5%
  maxLeverage: number;
  atrPeriod: number;
  atrStopMult: number; // 止损 = N * ATR
  tpRewardRatio: number; // 止盈 = M * R
  feeRatePct: number; // 单边手续费 (%)，币安 Taker 约 0.04%
  slippagePct: number; // 单边滑点 (%)，约 0.02%
  enablePartialTp: boolean; // 1R 落袋 50% + 移动保本止损
  cooldownBars: number; // 平仓后冷却 K 线根数
}

export const DEFAULT_BACKTEST_CONFIG: BacktestConfig = {
  strategyId: 'multi_factor_consensus',
  initialCapital: 100_000,
  riskPerTradePct: 1.5,
  maxLeverage: 10,
  atrPeriod: 14,
  atrStopMult: 1.8,
  tpRewardRatio: 2.2,
  feeRatePct: 0.04,
  slippagePct: 0.02,
  enablePartialTp: true,
  cooldownBars: 4,
};

export interface BacktestTrade {
  id: number;
  side: 'LONG' | 'SHORT';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  size: number;
  notionalUsd: number;
  stopLoss: number;
  takeProfit: number;
  partialTriggered: boolean;
  exitReason: 'TP' | 'SL' | 'BREAKEVEN' | 'TRAIL' | 'END';
  grossPnl: number;
  feePaid: number;
  fundingPaid: number;
  netPnl: number;
  rMultiple: number;
  equityAfter: number;
  signalNote: string;
}

export interface EquityPoint {
  time: number;
  equity: number;
  benchmarkEquity: number;
  drawdownPct: number;
}

export interface BacktestSummary {
  symbol: SymbolCode;
  strategyId: StrategyId;
  barsCount: number;
  startTime: number;
  endTime: number;
  initialCapital: number;
  finalEquity: number;
  netReturnPct: number;
  benchmarkReturnPct: number;
  totalTrades: number;
  winTrades: number;
  lossTrades: number;
  winRatePct: number;
  avgWinUsd: number;
  avgLossUsd: number;
  payoffRatio: number; // Avg Win / Avg Loss
  profitFactor: number; // Gross Win / Gross Loss
  expectancyUsd: number;
  expectancyR: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  totalFeesUsd: number;
  totalFundingUsd: number;
  longCount: number;
  longWinRatePct: number;
  shortCount: number;
  shortWinRatePct: number;
  equityCurve: EquityPoint[];
  trades: BacktestTrade[];
}

// ─── TECHNICAL INDICATORS (ZERO LOOKAHEAD) ───────────────────────────

function calcEma(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const k = 2 / (period + 1);
  let ema = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    ema = i === 0 ? values[i] : values[i] * k + ema * (1 - k);
    if (i >= period - 1) out[i] = ema;
  }
  return out;
}

function calcRsi(closes: number[], period = 14): number[] {
  const out = new Array<number>(closes.length).fill(NaN);
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    if (i <= period) {
      avgGain += gain;
      avgLoss += loss;
      if (i === period) {
        avgGain /= period;
        avgLoss /= period;
        const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
        out[i] = 100 - 100 / (1 + rs);
      }
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      out[i] = 100 - 100 / (1 + rs);
    }
  }
  return out;
}

function calcAtr(candles: CandleBar[], period = 14): number[] {
  const out = new Array<number>(candles.length).fill(NaN);
  let sumTr = 0;
  let atr = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = i > 0 ? candles[i - 1].close : c.open;
    const tr = Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
    if (i < period) {
      sumTr += tr;
      if (i === period - 1) {
        atr = sumTr / period;
        out[i] = atr;
      }
    } else {
      atr = (atr * (period - 1) + tr) / period;
      out[i] = atr;
    }
  }
  return out;
}

function calcBollinger(closes: number[], period = 20, mult = 2.2) {
  const mid = new Array<number>(closes.length).fill(NaN);
  const upper = new Array<number>(closes.length).fill(NaN);
  const lower = new Array<number>(closes.length).fill(NaN);

  for (let i = period - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = closes[j] - mean;
      sq += d * d;
    }
    const std = Math.sqrt(sq / period);
    mid[i] = mean;
    upper[i] = mean + mult * std;
    lower[i] = mean - mult * std;
  }
  return { mid, upper, lower };
}

function findLatestFunding(fundingRates: HistoricalFundingPoint[], barTimeMs: number): number {
  if (fundingRates.length === 0) return 0;
  let lo = 0;
  let hi = fundingRates.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (fundingRates[mid].fundingTime <= barTimeMs) {
      ans = fundingRates[mid].fundingRate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * 严格无未来函数事件驱动回测引擎：
 * - 在第 i 根 K 线收盘时产生信号，按第 i+1 根开盘价 + 滑点成交
 * - 盘中严格先检查止损（保守原则），再检查 1R 落袋保本，再检查最终止盈
 */
export function runBacktest(
  symbol: SymbolCode,
  candles: CandleBar[],
  fundingRates: HistoricalFundingPoint[],
  cfg: BacktestConfig,
  startIdx = WARMUP
): BacktestSummary {
  if (candles.length <= startIdx || startIdx < WARMUP) throw new Error('指标预热数据不足');
  if (needsFunding(cfg.strategyId) && !fundingRates.length)
    throw new Error('资金费率数据不完整，请重试或选择唐奇安突破');
  const step = candles[1].time - candles[0].time;
  const closes = candles.map((c) => c.close);
  const volumes = candles.map((c) => c.volume);
  const ema20 = calcEma(closes, 20);
  const ema50 = calcEma(closes, 50);
  const ema200 = calcEma(closes, 200);
  const rsi14 = calcRsi(closes, 14);
  const atr = calcAtr(candles, cfg.atrPeriod);
  const bb = calcBollinger(closes, 20, 2.2);
  const volSma20 = calcEma(volumes, 20);

  const feeRate = cfg.feeRatePct / 100;
  const slipRate = cfg.slippagePct / 100;

  let equity = cfg.initialCapital;
  let peakEquity = equity;
  let maxDrawdownPct = 0;
  let totalFeesUsd = 0;

  interface OpenPos {
    side: 'LONG' | 'SHORT';
    entryTime: number;
    entryPrice: number;
    initialSize: number;
    remainSize: number;
    riskUsd: number;
    stopLoss: number;
    partialTpPrice: number;
    takeProfit: number;
    useTrailing: boolean;
    trailDist: number;
    peakPrice: number;
    partialTriggered: boolean;
    realizedPartialPnl: number;
    entryFee: number;
    partialFee: number;
    fundingPaid: number;
    signalNote: string;
  }

  let pos: OpenPos | null = null;
  let cooldownUntilIdx = 0;
  const trades: BacktestTrade[] = [];
  const equityCurve: EquityPoint[] = [];

  const firstPrice = candles[startIdx].open;
  equityCurve.push({ time: candles[startIdx].time, equity, benchmarkEquity: equity, drawdownPct: 0 });
  let fundingIndex = 0;
  let totalFundingUsd = 0;
  for (let i = startIdx - 1; i < candles.length; i++) {
    const bar = candles[i];
    const closeTime = bar.time + step;

    // 结算时刻对齐到秒，先结算跨越费率时点的旧仓，再撮合本根价格。
    while (fundingIndex < fundingRates.length && fundingRates[fundingIndex].fundingTime < closeTime * 1000) {
      const rate = fundingRates[fundingIndex++];
      if (pos && Math.floor(rate.fundingTime / 1000) > pos.entryTime) {
        const cost =
          (pos.side === 'LONG' ? 1 : -1) * pos.remainSize * (rate.markPrice ?? bar.open) * rate.fundingRate;
        equity -= cost;
        pos.fundingPaid += cost;
        totalFundingUsd += cost;
      }
    }
    if (pos) {
      let exitPrice: number | null = null;
      let exitReason: BacktestTrade['exitReason'] | null = null;

      if (pos.side === 'LONG') {
        // 保守优先检查止损
        if (bar.low <= pos.stopLoss) {
          exitPrice = Math.min(bar.open, pos.stopLoss) * (1 - slipRate);
          exitReason =
            pos.useTrailing && pos.stopLoss > pos.entryPrice
              ? 'TRAIL'
              : pos.partialTriggered
                ? 'BREAKEVEN'
                : 'SL';
        } else {
          // 移动追踪止盈模式：不设死止盈上限，新高不断抬高追踪止损线
          if (pos.useTrailing) {
            if (bar.high > pos.peakPrice) {
              pos.peakPrice = bar.high;
              const nextTrail = pos.peakPrice - pos.trailDist;
              if (nextTrail > pos.stopLoss) {
                pos.stopLoss = nextTrail;
              }
            }
          } else {
            // 检查 1R 落袋 50% + 移动保本
            if (cfg.enablePartialTp && !pos.partialTriggered && bar.high >= pos.partialTpPrice) {
              const half = pos.remainSize * 0.5;
              const partialExit = pos.partialTpPrice * (1 - slipRate);
              const partialFee = half * partialExit * feeRate;
              const gross = (partialExit - pos.entryPrice) * half;
              pos.realizedPartialPnl += gross - partialFee;
              pos.partialFee += partialFee;
              totalFeesUsd += partialFee;
              equity += gross - partialFee;
              pos.remainSize -= half;
              pos.partialTriggered = true;
              pos.stopLoss = pos.entryPrice * (1 + feeRate * 2.2); // 保本微正
            }
            // 检查最终止盈
            if (bar.high >= pos.takeProfit) {
              exitPrice = pos.takeProfit * (1 - slipRate);
              exitReason = 'TP';
            }
          }
        }
      } else {
        // SHORT
        if (bar.high >= pos.stopLoss) {
          exitPrice = Math.max(bar.open, pos.stopLoss) * (1 + slipRate);
          exitReason =
            pos.useTrailing && pos.stopLoss < pos.entryPrice
              ? 'TRAIL'
              : pos.partialTriggered
                ? 'BREAKEVEN'
                : 'SL';
        } else {
          if (pos.useTrailing) {
            if (bar.low < pos.peakPrice) {
              pos.peakPrice = bar.low;
              const nextTrail = pos.peakPrice + pos.trailDist;
              if (nextTrail < pos.stopLoss) {
                pos.stopLoss = nextTrail;
              }
            }
          } else {
            if (cfg.enablePartialTp && !pos.partialTriggered && bar.low <= pos.partialTpPrice) {
              const half = pos.remainSize * 0.5;
              const partialExit = pos.partialTpPrice * (1 + slipRate);
              const partialFee = half * partialExit * feeRate;
              const gross = (pos.entryPrice - partialExit) * half;
              pos.realizedPartialPnl += gross - partialFee;
              pos.partialFee += partialFee;
              totalFeesUsd += partialFee;
              equity += gross - partialFee;
              pos.remainSize -= half;
              pos.partialTriggered = true;
              pos.stopLoss = pos.entryPrice * (1 - feeRate * 2.2);
            }
            if (bar.low <= pos.takeProfit) {
              exitPrice = pos.takeProfit * (1 + slipRate);
              exitReason = 'TP';
            }
          }
        }
      }

      // 最后一根 K 线强制平仓结算
      if (!exitReason && i === candles.length - 1) {
        exitPrice = bar.close * (pos.side === 'LONG' ? 1 - slipRate : 1 + slipRate);
        exitReason = 'END';
      }

      if (exitReason && exitPrice !== null) {
        const remainGross =
          pos.side === 'LONG'
            ? (exitPrice - pos.entryPrice) * pos.remainSize
            : (pos.entryPrice - exitPrice) * pos.remainSize;
        const exitFee = pos.remainSize * exitPrice * feeRate;
        totalFeesUsd += exitFee;
        equity += remainGross - exitFee;

        const totalNet = pos.realizedPartialPnl + remainGross - exitFee - pos.entryFee - pos.fundingPaid;
        const totalFeeForTrade = pos.entryFee + pos.partialFee + exitFee;
        const rMultiple = pos.riskUsd > 0 ? totalNet / pos.riskUsd : 0;

        trades.push({
          id: trades.length + 1,
          side: pos.side,
          entryTime: pos.entryTime,
          exitTime: closeTime,
          entryPrice: pos.entryPrice,
          exitPrice,
          size: pos.initialSize,
          notionalUsd: pos.initialSize * pos.entryPrice,
          stopLoss: pos.stopLoss,
          takeProfit: pos.takeProfit,
          partialTriggered: pos.partialTriggered,
          exitReason,
          grossPnl: totalNet + totalFeeForTrade + pos.fundingPaid,
          fundingPaid: pos.fundingPaid,
          feePaid: totalFeeForTrade,
          netPnl: totalNet,
          rMultiple,
          equityAfter: equity,
          signalNote: pos.signalNote,
        });

        pos = null;
        cooldownUntilIdx = i + cfg.cooldownBars;
      }
    }

    if (i >= startIdx) {
      // 必须在下一根开仓扣费之前记录本根收盘权益。
      const markEquity = pos
        ? equity +
          (pos.side === 'LONG'
            ? (bar.close - pos.entryPrice) * pos.remainSize
            : (pos.entryPrice - bar.close) * pos.remainSize)
        : equity;

      if (markEquity > peakEquity) peakEquity = markEquity;
      const ddPct = peakEquity > 0 ? ((peakEquity - markEquity) / peakEquity) * 100 : 0;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      equityCurve.push({
        time: closeTime,
        equity: markEquity,
        benchmarkEquity: cfg.initialCapital * (bar.close / firstPrice),
        drawdownPct: ddPct,
      });
    }

    // 2. 若无持仓且过了冷却期，且还有下一根 K 线可执行（杜绝未来函数）
    if (!pos && i >= cooldownUntilIdx && i < candles.length - 1 && equity > 0) {
      const curAtr = atr[i];
      const curRsi = rsi14[i];
      const curEma20 = ema20[i];
      const curEma50 = ema50[i];
      const curEma200 = ema200[i];
      const curVolSma = volSma20[i] || 1;
      const volRatio = bar.volume / Math.max(curVolSma, 1e-6);
      const funding = findLatestFunding(fundingRates, closeTime * 1000 - 1);

      if (Number.isFinite(curAtr) && curAtr > 0 && Number.isFinite(curRsi)) {
        let signalSide: 'LONG' | 'SHORT' | null = null;
        let signalNote = '';

        if (cfg.strategyId === 'trend_trailing') {
          // 顺大势回踩 EMA20 企稳 + ATR 移动追踪止盈（避免追突破假针）
          const uptrend = curEma20 > curEma50 && curEma50 > curEma200;
          const downtrend = curEma20 < curEma50 && curEma50 < curEma200;
          if (
            uptrend &&
            bar.low <= curEma20 * 1.004 &&
            bar.close > curEma20 &&
            bar.close > bar.open &&
            curRsi >= 44 &&
            curRsi <= 66
          ) {
            signalSide = 'LONG';
            signalNote = `顺大势回踩 EMA20 企稳 · 追踪止盈`;
          } else if (
            downtrend &&
            bar.high >= curEma20 * 0.996 &&
            bar.close < curEma20 &&
            bar.close < bar.open &&
            curRsi >= 34 &&
            curRsi <= 56
          ) {
            signalSide = 'SHORT';
            signalNote = `顺大势反抽 EMA20 承压 · 追踪止盈`;
          }
        } else if (cfg.strategyId === 'multi_factor_consensus') {
          // 4 因子严选共振：趋势 + 回踩/动量 + 放量 + 资金费率不拥挤
          const bullTrend = bar.close > curEma200 && curEma20 > curEma50;
          const bearTrend = bar.close < curEma200 && curEma20 < curEma50;
          if (
            bullTrend &&
            curRsi >= 46 &&
            curRsi <= 64 &&
            volRatio >= 1.35 &&
            bar.close > bar.open &&
            funding <= 0.00035
          ) {
            signalSide = 'LONG';
            signalNote = `4因子多头共振 · RSI ${curRsi.toFixed(0)} · 量比 ${volRatio.toFixed(1)}x`;
          } else if (
            bearTrend &&
            curRsi >= 36 &&
            curRsi <= 54 &&
            volRatio >= 1.35 &&
            bar.close < bar.open &&
            funding >= -0.00035
          ) {
            signalSide = 'SHORT';
            signalNote = `4因子空头共振 · RSI ${curRsi.toFixed(0)} · 量比 ${volRatio.toFixed(1)}x`;
          }
        } else if (cfg.strategyId === 'funding_squeeze') {
          // 极端资金费率 + RSI 极值反转
          if ((funding <= -0.0001 || curRsi <= 29) && bar.close > bar.open && curRsi < 38) {
            signalSide = 'LONG';
            signalNote = `费率 ${(funding * 100).toFixed(3)}% + RSI ${curRsi.toFixed(0)} 轧空回归`;
          } else if ((funding >= 0.00025 || curRsi >= 71) && bar.close < bar.open && curRsi > 62) {
            signalSide = 'SHORT';
            signalNote = `费率 ${(funding * 100).toFixed(3)}% + RSI ${curRsi.toFixed(0)} 拥挤回落`;
          }
        } else if (cfg.strategyId === 'trend_breakout') {
          let hh20 = -Infinity;
          let ll20 = Infinity;
          for (let j = i - 20; j < i; j++) {
            if (candles[j].high > hh20) hh20 = candles[j].high;
            if (candles[j].low < ll20) ll20 = candles[j].low;
          }
          if (bar.close > curEma200 && bar.close > hh20 && volRatio >= 1.25) {
            signalSide = 'LONG';
            signalNote = `EMA200 上方放量突破 20 期高点 (${volRatio.toFixed(1)}x)`;
          } else if (bar.close < curEma200 && bar.close < ll20 && volRatio >= 1.25) {
            signalSide = 'SHORT';
            signalNote = `EMA200 下方放量跌破 20 期低点 (${volRatio.toFixed(1)}x)`;
          }
        } else if (cfg.strategyId === 'bollinger_reversion') {
          if (Number.isFinite(bb.lower[i]) && bar.low < bb.lower[i] && curRsi < 32 && bar.close > bar.open) {
            signalSide = 'LONG';
            signalNote = `击穿 2.2σ 布林下轨企稳 · RSI ${curRsi.toFixed(0)}`;
          } else if (
            Number.isFinite(bb.upper[i]) &&
            bar.high > bb.upper[i] &&
            curRsi > 68 &&
            bar.close < bar.open
          ) {
            signalSide = 'SHORT';
            signalNote = `冲破 2.2σ 布林上轨回落 · RSI ${curRsi.toFixed(0)}`;
          }
        }

        if (signalSide) {
          const nextBar = candles[i + 1];
          const entryPrice =
            signalSide === 'LONG' ? nextBar.open * (1 + slipRate) : nextBar.open * (1 - slipRate);
          const stopDist = Math.max(curAtr * cfg.atrStopMult, entryPrice * 0.0035);
          const riskUsd = equity * (cfg.riskPerTradePct / 100);
          const rawSize = riskUsd / stopDist;
          const maxNotional = equity * cfg.maxLeverage * 0.9;
          const size = Math.min(rawSize, maxNotional / entryPrice);

          if (size > 0) {
            const entryFee = size * entryPrice * feeRate;
            totalFeesUsd += entryFee;
            equity -= entryFee;

            const isTrail = cfg.strategyId === 'trend_trailing';
            pos = {
              side: signalSide,
              entryTime: nextBar.time,
              entryPrice,
              initialSize: size,
              remainSize: size,
              riskUsd: size * stopDist,
              stopLoss: signalSide === 'LONG' ? entryPrice - stopDist : entryPrice + stopDist,
              partialTpPrice: signalSide === 'LONG' ? entryPrice + stopDist : entryPrice - stopDist,
              takeProfit:
                signalSide === 'LONG'
                  ? entryPrice + stopDist * cfg.tpRewardRatio
                  : entryPrice - stopDist * cfg.tpRewardRatio,
              useTrailing: isTrail,
              trailDist: stopDist * Math.max(1.15, cfg.tpRewardRatio * 0.55),
              peakPrice: entryPrice,
              partialTriggered: false,
              realizedPartialPnl: 0,
              entryFee,
              partialFee: 0,
              fundingPaid: 0,
              signalNote,
            };
          }
        }
      }
    }
  }

  // ─── 汇总量化核心统计 ──────────────────────────────────────────────
  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl <= 0);
  const grossWin = wins.reduce((a, t) => a + t.netPnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.netPnl, 0));

  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const avgWinUsd = wins.length > 0 ? grossWin / wins.length : 0;
  const avgLossUsd = losses.length > 0 ? grossLoss / losses.length : 0;
  const payoffRatio = avgLossUsd > 0 ? avgWinUsd / avgLossUsd : NaN;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : NaN;
  const expectancyUsd = trades.length > 0 ? trades.reduce((a, t) => a + t.netPnl, 0) / trades.length : 0;
  const expectancyR = trades.length > 0 ? trades.reduce((a, t) => a + t.rMultiple, 0) / trades.length : 0;

  // 等间隔权益收益，按全年连续交易折算，零无风险利率。
  const returns = equityCurve.slice(1).map((p, i) => p.equity / equityCurve[i].equity - 1);
  const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  const variance = returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (returns.length - 1);
  const sharpeRatio = variance > 0 ? (mean / Math.sqrt(variance)) * Math.sqrt((365 * 86400) / step) : NaN;

  const longs = trades.filter((t) => t.side === 'LONG');
  const shorts = trades.filter((t) => t.side === 'SHORT');
  const lastClose = candles[candles.length - 1]?.close || firstPrice;

  return {
    symbol,
    strategyId: cfg.strategyId,
    barsCount: candles.length - startIdx,
    startTime: candles[startIdx]?.time ?? candles[0]?.time ?? 0,
    endTime: candles[candles.length - 1].time + step,
    initialCapital: cfg.initialCapital,
    finalEquity: equity,
    netReturnPct: ((equity - cfg.initialCapital) / cfg.initialCapital) * 100,
    benchmarkReturnPct: ((lastClose - firstPrice) / firstPrice) * 100,
    totalTrades: trades.length,
    winTrades: wins.length,
    lossTrades: losses.length,
    winRatePct,
    avgWinUsd,
    avgLossUsd,
    payoffRatio,
    profitFactor,
    expectancyUsd,
    expectancyR,
    maxDrawdownPct,
    sharpeRatio,
    totalFeesUsd,
    totalFundingUsd,
    longCount: longs.length,
    longWinRatePct: longs.length > 0 ? (longs.filter((t) => t.netPnl > 0).length / longs.length) * 100 : 0,
    shortCount: shorts.length,
    shortWinRatePct:
      shorts.length > 0 ? (shorts.filter((t) => t.netPnl > 0).length / shorts.length) * 100 : 0,
    equityCurve,
    trades,
  };
}

export interface OptimizerCandidate {
  rank: number;
  config: BacktestConfig;
  strategyName: string;
  inSampleReturnPct: number;
  inSampleWinRatePct: number;
  inSamplePF: number;
  inSampleTrades: number;
  oosReturnPct: number;
  oosWinRatePct: number;
  oosPF: number;
  oosTrades: number;
  fullReturnPct: number;
  fullMaxDdPct: number;
  passedOos: boolean;
}

/**
 * 样本内(前70%)自动寻优 + 样本外(后30%)盲测防过拟合验证
 */
export function runWalkForwardOptimizer(
  symbol: SymbolCode,
  candles: CandleBar[],
  fundingRates: HistoricalFundingPoint[],
  baseConfig: BacktestConfig
): OptimizerCandidate[] {
  if (candles.length <= WARMUP + 1) return [];
  const splitIdx = WARMUP + Math.floor(((candles.length - WARMUP) * 7) / 10);
  const trainCandles = candles.slice(0, splitIdx);
  const strategyIds: StrategyId[] = [
    'trend_trailing',
    'multi_factor_consensus',
    'funding_squeeze',
    'trend_breakout',
    'bollinger_reversion',
  ];
  const atrMults = [1.5, 2.2, 3.0];
  const tpRatios = [1.8, 2.8, 4.0];
  const partialOpts = [false, true];

  const trainResults: Array<{
    cfg: BacktestConfig;
    train: Pick<BacktestSummary, 'netReturnPct' | 'winRatePct' | 'profitFactor' | 'totalTrades'>;
    score: number;
  }> = [];

  for (const strategyId of strategyIds) {
    if (needsFunding(strategyId) && !fundingRates.length) continue;
    for (const atrStopMult of atrMults) {
      for (const tpRewardRatio of tpRatios) {
        const partials = strategyId === 'trend_trailing' ? [false] : partialOpts;
        for (const enablePartialTp of partials) {
          const cfg: BacktestConfig = {
            ...baseConfig,
            strategyId,
            atrStopMult,
            tpRewardRatio,
            enablePartialTp,
          };
          const train = runBacktest(symbol, trainCandles, fundingRates, cfg);
          if (train.totalTrades < 3) continue;
          const score =
            train.netReturnPct * 0.55 +
            (Math.min(train.profitFactor, 4) - 1) * 12 -
            train.maxDrawdownPct * 0.35;
          const { netReturnPct, winRatePct, profitFactor, totalTrades } = train;
          trainResults.push({ cfg, train: { netReturnPct, winRatePct, profitFactor, totalTrades }, score });
        }
      }
    }
  }

  // 取训练集前 6 名进入样本外盲测
  trainResults.sort((a, b) => b.score - a.score);
  const finalists = trainResults.slice(0, 6);

  const evaluated: OptimizerCandidate[] = finalists.map((f) => {
    const oos = runBacktest(symbol, candles, fundingRates, f.cfg, splitIdx);
    const full = runBacktest(symbol, candles, fundingRates, f.cfg);
    const strat = BACKTEST_STRATEGIES.find((s) => s.id === f.cfg.strategyId);
    const passedOos = oos.totalTrades >= 3 && oos.netReturnPct > 0 && oos.profitFactor > 1.05;
    return {
      rank: 0,
      config: f.cfg,
      strategyName: strat?.name ?? f.cfg.strategyId,
      inSampleReturnPct: f.train.netReturnPct,
      inSampleWinRatePct: f.train.winRatePct,
      inSamplePF: f.train.profitFactor,
      inSampleTrades: f.train.totalTrades,
      oosReturnPct: oos.netReturnPct,
      oosWinRatePct: oos.winRatePct,
      oosPF: oos.profitFactor,
      oosTrades: oos.totalTrades,
      fullReturnPct: full.netReturnPct,
      fullMaxDdPct: full.maxDrawdownPct,
      passedOos,
    };
  });

  // 样本外结果只用于展示，避免用验证集重新挑选参数。
  return evaluated.map((item, idx) => ({ ...item, rank: idx + 1 }));
}
