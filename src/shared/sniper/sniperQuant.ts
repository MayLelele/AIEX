import { useEffect } from 'react';
import { create } from 'zustand';
import { subscribeCandles } from '@/shared/binance/candleFeed';
import { useMarketStore } from '@/shared/binance/marketStore';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';
import type { CandleBar, MarketTrade, OrderbookLevel, SymbolCode } from '@/shared/binance/types';
import type { OrderSide } from '@/shared/paper-engine/paperStore';

export interface LiquidityPoolBand {
  id: string;
  side: 'SHORT_LIQ' | 'LONG_LIQ';
  leverage: 25 | 50 | 100;
  price: number;
  bandHalfWidth: number;
  intensity: number;
  estimatedUsd: number;
  distancePct: number;
}

export interface SweepEvent {
  barIndex: number;
  time: number;
  type: 'BULL_SWEEP' | 'BEAR_SWEEP';
  sweptLevel: number;
  wickExtreme: number;
  closePrice: number;
  wickRatio: number;
  volumeRatio: number;
  strength: number;
}

export interface FvgZone {
  id: string;
  type: 'BULL_FVG' | 'BEAR_FVG';
  originTime: number;
  top: number;
  bottom: number;
  mid: number;
  mitigatedPct: number;
}

export interface SniperBlueprint {
  mode: 'ARMED' | 'AMBUSH' | 'STALKING';
  modeLabel: string;
  direction: OrderSide;
  orderType: 'MARKET' | 'LIMIT';
  confidence: number;
  atr: number;
  entryPrice: number;
  stopLoss: number;
  partialTpPrice: number;
  takeProfit: number;
  rrRatio: number;
  targetPoolPrice: number;
  defendedPoolPrice: number;
  rationale: string;
  triggerChecklist: { label: string; passed: boolean; detail: string }[];
}

export interface MicroAbsorptionMetrics {
  absorptionScore: number;
  takerBuyUsd: number;
  takerSellUsd: number;
  buyRatioPct: number;
  bookImbalancePct: number;
  cvdDivergence: 'BULL_DIV' | 'BEAR_DIV' | 'NEUTRAL';
  trapWarning: string;
  notableTrades: {
    id: string;
    price: number;
    usd: number;
    isBuy: boolean;
    time: number;
    tag: string;
  }[];
}

interface SniperStoreState {
  interval: BinanceChartInterval;
  bars: CandleBar[];
  chartControlled: boolean;
  riskUsd: number;
  maxLeverage: number;
  setInterval: (interval: BinanceChartInterval) => void;
  setRiskUsd: (usd: number) => void;
  setMaxLeverage: (lev: number) => void;
  setBars: (bars: CandleBar[]) => void;
  syncFromChart: (interval: BinanceChartInterval, bars: readonly CandleBar[]) => void;
  releaseChartControl: () => void;
}

export const useSniperStore = create<SniperStoreState>((set) => ({
  interval: '15m',
  bars: [],
  chartControlled: false,
  riskUsd: 250,
  maxLeverage: 15,
  setInterval: (interval) => set({ interval }),
  setRiskUsd: (riskUsd) => set({ riskUsd }),
  setMaxLeverage: (maxLeverage) => set({ maxLeverage }),
  setBars: (bars) => set({ bars }),
  syncFromChart: (interval, bars) => set({ interval, bars: [...bars], chartControlled: true }),
  releaseChartControl: () => set({ chartControlled: false }),
}));

let subscriberCount = 0;
let unsubscribeFeed: (() => void) | null = null;
let subscribedKey = '';

function resyncSubscription() {
  const state = useSniperStore.getState();
  if (subscriberCount <= 0 || state.chartControlled) {
    unsubscribeFeed?.();
    unsubscribeFeed = null;
    subscribedKey = '';
    return;
  }
  const symbol = useMarketStore.getState().activeSymbol;
  const interval = state.interval;
  const nextKey = `${symbol}:${interval}`;
  if (nextKey === subscribedKey && unsubscribeFeed) return;
  unsubscribeFeed?.();
  subscribedKey = nextKey;
  unsubscribeFeed = subscribeCandles(symbol, interval, (bars) => {
    if (!useSniperStore.getState().chartControlled) {
      useSniperStore.getState().setBars([...bars]);
    }
  });
}

/** 当右侧狙击舱或吸收诊断独立挂载（无主图狙击图层驱动）时自动回退订阅 K 线流 */
export function useSniperCandleSync() {
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const interval = useSniperStore((s) => s.interval);
  const chartControlled = useSniperStore((s) => s.chartControlled);

  useEffect(() => {
    subscriberCount += 1;
    resyncSubscription();
    return () => {
      subscriberCount = Math.max(0, subscriberCount - 1);
      resyncSubscription();
    };
  }, []);

  useEffect(() => {
    resyncSubscription();
  }, [activeSymbol, interval, chartControlled]);
}

export function priceDecimals(symbol: string) {
  if (symbol.startsWith('BTC')) return 1;
  if (symbol.startsWith('ETH')) return 2;
  return 3;
}

export function roundSymbolPrice(symbol: string, price: number) {
  const d = priceDecimals(symbol);
  return +price.toFixed(d);
}

/** 计算 14 周期 ATR */
export function calcAtr(bars: readonly CandleBar[], period = 14): number {
  if (bars.length < 2) return (bars[0]?.close ?? 1000) * 0.006;
  const start = Math.max(1, bars.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < bars.length; i++) {
    const cur = bars[i];
    const prevClose = bars[i - 1].close;
    const tr = Math.max(cur.high - cur.low, Math.abs(cur.high - prevClose), Math.abs(cur.low - prevClose));
    sum += tr;
    count += 1;
  }
  return count > 0 ? sum / count : bars[bars.length - 1].close * 0.006;
}

/** 构建上下双向多层级清算止损池（25x / 50x / 100x 杠杆强平磁吸带） */
export function computeLiquidityPools(
  bars: readonly CandleBar[],
  lastPrice: number,
  volume24hUsd: number,
): LiquidityPoolBand[] {
  if (bars.length < 12 || !Number.isFinite(lastPrice) || lastPrice <= 0) return [];
  const windowBars = bars.slice(-72);
  const atr = calcAtr(windowBars);
  const avgVol =
    windowBars.reduce((acc, b) => acc + (b.volume > 0 ? b.volume : 1), 0) / windowBars.length;

  let recentHigh = -Infinity;
  let recentLow = Infinity;
  let highVolWeight = 1;
  let lowVolWeight = 1;

  for (let i = 1; i < windowBars.length; i++) {
    const b = windowBars[i];
    if (b.high > recentHigh) {
      recentHigh = b.high;
      highVolWeight = Math.min(2.4, Math.max(0.7, b.volume / avgVol));
    }
    if (b.low < recentLow) {
      recentLow = b.low;
      lowVolWeight = Math.min(2.4, Math.max(0.7, b.volume / avgVol));
    }
  }

  const nearBars = windowBars.slice(-24);
  const nearHigh = Math.max(...nearBars.map((b) => b.high));
  const nearLow = Math.min(...nearBars.map((b) => b.low));

  const baseTurnover = volume24hUsd > 0 ? volume24hUsd : lastPrice * avgVol * 96;
  const tiers: { lev: 100 | 50 | 25; mult: number; share: number }[] = [
    { lev: 100, mult: 0.85, share: 0.0042 },
    { lev: 50, mult: 1.75, share: 0.0068 },
    { lev: 25, mult: 3.1, share: 0.0095 },
  ];

  const pools: LiquidityPoolBand[] = [];

  tiers.forEach(({ lev, mult, share }, idx) => {
    const shortAnchor = idx === 0 ? Math.max(lastPrice * 1.0025, nearHigh) : Math.max(nearHigh, recentHigh * 0.998);
    const shortPrice = Math.max(lastPrice + atr * (0.55 + idx * 0.8), shortAnchor + atr * mult * 0.42);
    const shortDistPct = ((shortPrice - lastPrice) / lastPrice) * 100;
    const shortIntensity = Math.round(
      Math.min(98, Math.max(38, 62 + highVolWeight * 15 - idx * 7 + (shortDistPct < 1.5 ? 10 : 0))),
    );

    pools.push({
      id: `short-${lev}`,
      side: 'SHORT_LIQ',
      leverage: lev,
      price: shortPrice,
      bandHalfWidth: atr * (0.16 + idx * 0.05),
      intensity: shortIntensity,
      estimatedUsd: baseTurnover * share * highVolWeight,
      distancePct: shortDistPct,
    });

    const longAnchor = idx === 0 ? Math.min(lastPrice * 0.9975, nearLow) : Math.min(nearLow, recentLow * 1.002);
    const longPrice = Math.max(0.0001, Math.min(lastPrice - atr * (0.55 + idx * 0.8), longAnchor - atr * mult * 0.42));
    const longDistPct = ((longPrice - lastPrice) / lastPrice) * 100;
    const longIntensity = Math.round(
      Math.min(98, Math.max(38, 62 + lowVolWeight * 15 - idx * 7 + (Math.abs(longDistPct) < 1.5 ? 10 : 0))),
    );

    pools.push({
      id: `long-${lev}`,
      side: 'LONG_LIQ',
      leverage: lev,
      price: longPrice,
      bandHalfWidth: atr * (0.16 + idx * 0.05),
      intensity: longIntensity,
      estimatedUsd: baseTurnover * share * lowVolWeight,
      distancePct: longDistPct,
    });
  });

  return pools.sort((a, b) => b.price - a.price);
}

/** 扫描近期 K 线中的「扫损插针（Liquidity Sweep / SFP）」事件 */
export function detectSweepEvents(bars: readonly CandleBar[]): SweepEvent[] {
  if (bars.length < 15) return [];
  const avgVol =
    bars.slice(-50).reduce((acc, b) => acc + (b.volume > 0 ? b.volume : 1), 0) /
    Math.min(50, bars.length);

  const events: SweepEvent[] = [];
  const startIdx = Math.max(8, bars.length - 56);

  for (let i = startIdx; i < bars.length; i++) {
    const bar = bars[i];
    const range = bar.high - bar.low;
    if (range <= 0) continue;

    const lookback = bars.slice(Math.max(0, i - 14), i);
    const priorLow = Math.min(...lookback.map((b) => b.low));
    const priorHigh = Math.max(...lookback.map((b) => b.high));
    const lowerWick = Math.min(bar.open, bar.close) - bar.low;
    const upperWick = bar.high - Math.max(bar.open, bar.close);
    const volRatio = avgVol > 0 ? bar.volume / avgVol : 1;

    if (bar.low < priorLow && (bar.close > priorLow || lowerWick / range >= 0.45) && lowerWick / range >= 0.36) {
      const strength = Math.round(
        Math.min(99, 52 + (lowerWick / range) * 32 + Math.min(20, volRatio * 8)),
      );
      events.push({
        barIndex: i,
        time: bar.time,
        type: 'BULL_SWEEP',
        sweptLevel: priorLow,
        wickExtreme: bar.low,
        closePrice: bar.close,
        wickRatio: lowerWick / range,
        volumeRatio: volRatio,
        strength,
      });
      continue;
    }

    if (bar.high > priorHigh && (bar.close < priorHigh || upperWick / range >= 0.45) && upperWick / range >= 0.36) {
      const strength = Math.round(
        Math.min(99, 52 + (upperWick / range) * 32 + Math.min(20, volRatio * 8)),
      );
      events.push({
        barIndex: i,
        time: bar.time,
        type: 'BEAR_SWEEP',
        sweptLevel: priorHigh,
        wickExtreme: bar.high,
        closePrice: bar.close,
        wickRatio: upperWick / range,
        volumeRatio: volRatio,
        strength,
      });
    }
  }

  return events.slice(-6);
}

/** 扫描尚未完全回补的机构级 3-K 线公允价值缺口（FVG / Fair Value Gap 流动性真空带） */
export function detectFvgZones(bars: readonly CandleBar[]): FvgZone[] {
  if (bars.length < 10) return [];
  const atr = calcAtr(bars);
  const minGap = Math.max(atr * 0.22, (bars.at(-1)?.close ?? 0) * 0.0005);
  const start = Math.max(2, bars.length - 80);
  const bull: FvgZone[] = [];
  const bear: FvgZone[] = [];

  for (let i = start; i < bars.length; i++) {
    const a = bars[i - 2];
    const c = bars[i];

    // 看涨 FVG：第 3 根低点 > 第 1 根高点（机构急速拉升留下的买方真空带）
    if (c.low - a.high >= minGap) {
      let bottom = a.high;
      const top = c.low;
      let fullyFilled = false;
      let deepestTouch = top;
      for (let j = i + 1; j < bars.length; j++) {
        if (bars[j].low <= bottom) {
          fullyFilled = true;
          break;
        }
        if (bars[j].low < deepestTouch) deepestTouch = bars[j].low;
      }
      if (!fullyFilled) {
        const gap = top - bottom;
        const mitigatedPct = Math.round(Math.max(0, Math.min(90, ((top - deepestTouch) / gap) * 100)));
        if (mitigatedPct < 80) {
          bull.push({
            id: `bull-fvg-${bars[i - 1].time}`,
            type: 'BULL_FVG',
            originTime: bars[i - 1].time,
            top,
            bottom,
            mid: (top + bottom) / 2,
            mitigatedPct,
          });
        }
      }
      continue;
    }

    // 看跌 FVG：第 3 根高点 < 第 1 根低点（机构急速砸盘留下的卖方真空带）
    if (a.low - c.high >= minGap) {
      const top = a.low;
      const bottom = c.high;
      let fullyFilled = false;
      let highestTouch = bottom;
      for (let j = i + 1; j < bars.length; j++) {
        if (bars[j].high >= top) {
          fullyFilled = true;
          break;
        }
        if (bars[j].high > highestTouch) highestTouch = bars[j].high;
      }
      if (!fullyFilled) {
        const gap = top - bottom;
        const mitigatedPct = Math.round(Math.max(0, Math.min(90, ((highestTouch - bottom) / gap) * 100)));
        if (mitigatedPct < 80) {
          bear.push({
            id: `bear-fvg-${bars[i - 1].time}`,
            type: 'BEAR_FVG',
            originTime: bars[i - 1].time,
            top,
            bottom,
            mid: (top + bottom) / 2,
            mitigatedPct,
          });
        }
      }
    }
  }

  return [...bull.slice(-2), ...bear.slice(-2)];
}

/** 融合实时盘口深度、逐笔成交与 K 线影线计算订单流异常吸收指标 */
export function computeMicroAbsorption(
  bars: readonly CandleBar[],
  bids: readonly OrderbookLevel[],
  asks: readonly OrderbookLevel[],
  recentTrades: readonly MarketTrade[],
): MicroAbsorptionMetrics {
  let takerBuyUsd = 0;
  let takerSellUsd = 0;
  const notableTrades: MicroAbsorptionMetrics['notableTrades'] = [];

  for (const t of recentTrades.slice(0, 40)) {
    const usd = t.price * t.qty;
    const isAggressiveBuy = !t.isBuyerMaker;
    if (isAggressiveBuy) takerBuyUsd += usd;
    else takerSellUsd += usd;
  }

  const avgTradeUsd = recentTrades.length > 0 ? (takerBuyUsd + takerSellUsd) / Math.min(40, recentTrades.length) : 1000;
  for (const t of recentTrades.slice(0, 24)) {
    const usd = t.price * t.qty;
    const isBuy = !t.isBuyerMaker;
    if (usd >= avgTradeUsd * 1.45 || notableTrades.length < 5) {
      notableTrades.push({
        id: t.id,
        price: t.price,
        usd,
        isBuy,
        time: t.time,
        tag: usd >= avgTradeUsd * 2.4 ? (isBuy ? '巨鲸扫货' : '大单砸盘') : isBuy ? '主动吃买' : '主动吃卖',
      });
    }
    if (notableTrades.length >= 6) break;
  }

  const totalTaker = takerBuyUsd + takerSellUsd;
  const buyRatioPct = totalTaker > 0 ? (takerBuyUsd / totalTaker) * 100 : 50;

  const bidDepth = bids.slice(0, 12).reduce((sum, l) => sum + l.price * l.qty, 0);
  const askDepth = asks.slice(0, 12).reduce((sum, l) => sum + l.price * l.qty, 0);
  const totalDepth = bidDepth + askDepth;
  const bookImbalancePct = totalDepth > 0 ? ((bidDepth - askDepth) / totalDepth) * 100 : 0;

  const recent = bars.slice(-10);
  let wickScoreAcc = 0;
  let cvdDelta = 0;
  for (const b of recent) {
    const rng = Math.max(1e-8, b.high - b.low);
    const body = Math.abs(b.close - b.open);
    wickScoreAcc += (1 - body / rng) * 100;
    cvdDelta += (b.close >= b.open ? 1 : -1) * b.volume * ((b.close - b.low) / rng - (b.high - b.close) / rng);
  }
  const avgWickAbsorption = recent.length ? wickScoreAcc / recent.length : 50;
  const priceChange = recent.length >= 2 ? recent[recent.length - 1].close - recent[0].open : 0;

  let cvdDivergence: MicroAbsorptionMetrics['cvdDivergence'] = 'NEUTRAL';
  if (priceChange < 0 && (buyRatioPct > 55 || cvdDelta > 0)) cvdDivergence = 'BULL_DIV';
  else if (priceChange > 0 && (buyRatioPct < 45 || cvdDelta < 0)) cvdDivergence = 'BEAR_DIV';

  const absorptionScore = Math.round(
    Math.min(
      98,
      Math.max(
        22,
        avgWickAbsorption * 0.55 + Math.abs(buyRatioPct - 50) * 0.65 + Math.abs(bookImbalancePct) * 0.4 + (cvdDivergence !== 'NEUTRAL' ? 16 : 0),
      ),
    ),
  );

  const trapWarning =
    cvdDivergence === 'BULL_DIV'
      ? '价格下探但主动买盘承接走强，警惕诱空扫损后反抽'
      : cvdDivergence === 'BEAR_DIV'
        ? '价格冲高但主动买盘衰减、卖墙堆积，警惕诱多插针回落'
        : bookImbalancePct > 18
          ? '下方买盘挂单墙显著厚于上方，下方止损池具备强承接垫单'
          : bookImbalancePct < -18
            ? '上方卖盘压单墙较厚，短线冲高易触发扫损回落'
            : '盘口与逐笔成交均衡，等待价格刺入高密止损池触发失衡';

  return {
    absorptionScore,
    takerBuyUsd,
    takerSellUsd,
    buyRatioPct,
    bookImbalancePct,
    cvdDivergence,
    trapWarning,
    notableTrades,
  };
}

/** 生成 AI 反转狙击战术蓝图（ATR 防插针止损 + 1R 自动保本 + 对侧止损池目标） */
export function buildSniperBlueprint(
  symbol: SymbolCode | string,
  bars: readonly CandleBar[],
  lastPrice: number,
  pools: readonly LiquidityPoolBand[],
  sweeps: readonly SweepEvent[],
  micro?: MicroAbsorptionMetrics,
): SniperBlueprint | null {
  if (!bars.length || !Number.isFinite(lastPrice) || lastPrice <= 0) return null;
  const atr = calcAtr(bars);
  const shortPools = pools.filter((p) => p.side === 'SHORT_LIQ').sort((a, b) => a.price - b.price);
  const longPools = pools.filter((p) => p.side === 'LONG_LIQ').sort((a, b) => b.price - a.price);
  const nearestShort = shortPools[0];
  const nearestLong = longPools[0];

  const latestSweep = sweeps.at(-1);
  const barsSinceSweep = latestSweep ? bars.length - 1 - latestSweep.barIndex : 999;

  let mode: SniperBlueprint['mode'] = 'STALKING';
  let direction: OrderSide = 'LONG';
  let orderType: 'MARKET' | 'LIMIT' = 'LIMIT';

  if (latestSweep && barsSinceSweep <= 4) {
    mode = 'ARMED';
    direction = latestSweep.type === 'BULL_SWEEP' ? 'LONG' : 'SHORT';
    orderType = 'MARKET';
  } else {
    const shortDist = nearestShort ? Math.abs(nearestShort.distancePct) : 99;
    const longDist = nearestLong ? Math.abs(nearestLong.distancePct) : 99;
    const huntLongPoolFirst = longDist <= shortDist;
    direction = huntLongPoolFirst ? 'LONG' : 'SHORT';
    orderType = 'LIMIT';
    if (Math.min(shortDist, longDist) <= 1.25) {
      mode = 'AMBUSH';
    }
  }

  const defendedPool =
    direction === 'LONG'
      ? (nearestLong?.price ?? lastPrice - atr * 1.2)
      : (nearestShort?.price ?? lastPrice + atr * 1.2);
  const targetPool =
    direction === 'LONG'
      ? (shortPools[1]?.price ?? nearestShort?.price ?? lastPrice + atr * 2.8)
      : (longPools[1]?.price ?? nearestLong?.price ?? lastPrice - atr * 2.8);

  const rawEntry =
    orderType === 'MARKET'
      ? lastPrice
      : direction === 'LONG'
        ? Math.min(lastPrice * 0.9985, defendedPool)
        : Math.max(lastPrice * 1.0015, defendedPool);

  const slBuffer = Math.max(atr * 0.85, rawEntry * 0.0045);
  const rawSl =
    direction === 'LONG'
      ? Math.min(rawEntry - slBuffer, (latestSweep?.type === 'BULL_SWEEP' ? latestSweep.wickExtreme : defendedPool) - atr * 0.45)
      : Math.max(rawEntry + slBuffer, (latestSweep?.type === 'BEAR_SWEEP' ? latestSweep.wickExtreme : defendedPool) + atr * 0.45);

  const riskDist = Math.max(rawEntry * 0.003, Math.abs(rawEntry - rawSl));
  const rawPartialTp = direction === 'LONG' ? rawEntry + riskDist : Math.max(0.0001, rawEntry - riskDist);
  const minTpDist = riskDist * 2.2;
  const rawTp =
    direction === 'LONG'
      ? Math.max(rawEntry + minTpDist, targetPool)
      : Math.max(0.0001, Math.min(rawEntry - minTpDist, targetPool));

  const entryPrice = roundSymbolPrice(symbol, rawEntry);
  const stopLoss = roundSymbolPrice(symbol, rawSl);
  const partialTpPrice = roundSymbolPrice(symbol, rawPartialTp);
  const takeProfit = roundSymbolPrice(symbol, rawTp);

  const actualRisk = Math.max(1e-6, Math.abs(entryPrice - stopLoss));
  const actualReward = Math.abs(takeProfit - entryPrice);
  const rrRatio = +(actualReward / actualRisk).toFixed(2);

  const absScore = micro?.absorptionScore ?? 58;
  const buyRatio = micro?.buyRatioPct ?? 50;
  const cvdDiv = micro?.cvdDivergence ?? 'NEUTRAL';

  const sweepPassed = mode === 'ARMED';
  const absorptionPassed =
    absScore >= 52 ||
    (direction === 'LONG' ? cvdDiv === 'BULL_DIV' || buyRatio >= 52 : cvdDiv === 'BEAR_DIV' || buyRatio <= 48);
  const rrPassed = rrRatio >= 2.0;

  const baseConf = mode === 'ARMED' ? 76 : mode === 'AMBUSH' ? 68 : 61;
  const confidence = Math.min(
    94,
    Math.round(baseConf + (absorptionPassed ? 8 : 0) + (cvdDiv !== 'NEUTRAL' ? 6 : 0) + Math.min(4, (rrRatio - 2) * 3)),
  );

  const modeLabel =
    mode === 'ARMED'
      ? '扫损已确认 · 反手狙击就绪'
      : mode === 'AMBUSH'
        ? '逼近止损池 · 接针限价埋伏'
        : '流动性侦测 · 预设猎杀轨道';

  const rationale =
    mode === 'ARMED' && latestSweep
      ? `近 ${barsSinceSweep === 0 ? '当前' : barsSinceSweep + ' 根前'} K 线刺穿 ${roundSymbolPrice(symbol, latestSweep.sweptLevel)} 扫空止损盘（影线占比 ${Math.round(latestSweep.wickRatio * 100)}%），吸收分 ${absScore}，以极值外侧 ATR 防护反手${direction === 'LONG' ? '做多' : '做空'}，目标直指对侧流动性池 ${roundSymbolPrice(symbol, targetPool)}。`
      : direction === 'LONG'
        ? `下方多单止损池（${roundSymbolPrice(symbol, defendedPool)}）距离现价更近，易触发主力向下扫损诱空；建议在止损池下沿埋伏限价接针多单，止损置于强平带外侧，博弈向 ${roundSymbolPrice(symbol, targetPool)} 空单池的反抽。`
        : `上方空单止损池（${roundSymbolPrice(symbol, defendedPool)}）磁吸强度占优，主力拉升扫空后易冲高回落；建议在止损池上沿埋伏限价接针空单，博弈向 ${roundSymbolPrice(symbol, targetPool)} 多单池的均值回归。`;

  return {
    mode,
    modeLabel,
    direction,
    orderType,
    confidence,
    atr,
    entryPrice,
    stopLoss,
    partialTpPrice,
    takeProfit,
    rrRatio,
    targetPoolPrice: roundSymbolPrice(symbol, targetPool),
    defendedPoolPrice: roundSymbolPrice(symbol, defendedPool),
    rationale,
    triggerChecklist: [
      {
        label: '流动性扫荡插针',
        passed: sweepPassed,
        detail:
          sweepPassed && latestSweep
            ? `已刺穿 ${roundSymbolPrice(symbol, latestSweep.sweptLevel)} 收回`
            : `等待刺入 ${roundSymbolPrice(symbol, defendedPool)} 止损池`,
      },
      {
        label: '微观订单流吸收',
        passed: absorptionPassed,
        detail: `吸收分 ${absScore} · 主动买盘 ${buyRatio.toFixed(0)}%`,
      },
      {
        label: '对侧磁吸盈亏比',
        passed: rrPassed,
        detail: `R:R 1 : ${rrRatio.toFixed(2)} (≥ 2.0)`,
      },
    ],
  };
}
