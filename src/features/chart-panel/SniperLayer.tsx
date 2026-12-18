import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { IChartApi, ISeriesApi, Logical, UTCTimestamp } from 'lightweight-charts';
import { useMarketStore } from '@/shared/binance/marketStore';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';
import type { CandleBar } from '@/shared/binance/types';
import {
  buildSniperBlueprint,
  computeLiquidityPools,
  detectFvgZones,
  detectSweepEvents,
  useSniperStore,
} from '@/shared/sniper/sniperQuant';
import { quotePrice } from './quotePrice';
import type { SniperId } from './studyCatalog';

interface SniperLayerProps {
  chart: IChartApi;
  series: ISeriesApi<'Candlestick'>;
  symbol: string;
  interval: BinanceChartInterval;
  enabled: readonly SniperId[];
  bars: readonly CandleBar[];
  replay?: boolean;
}

function measurePillWidth(text: string) {
  const cjk = text.match(/[^\x00-\xff]/g)?.length ?? 0;
  return Math.ceil(text.length * 6.4 + cjk * 4.6 + 12);
}

/** 与 drawingGlyph.tsx 完全一致的原生图表标签胶囊 */
function ChartPill({
  x,
  y,
  text,
  tone,
  maxWidth,
  align = 'left',
}: {
  x: number;
  y: number;
  text: string;
  tone: string;
  maxWidth: number;
  align?: 'left' | 'center' | 'right';
}) {
  const w = Math.min(maxWidth, measurePillWidth(text));
  const rawX = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  const clampedX = Math.max(4, Math.min(rawX, maxWidth - w - 4));
  return (
    <g transform={`translate(${clampedX},${y - 9.5})`}>
      <rect
        width={w}
        height="19"
        rx="4"
        fill="var(--card)"
        fillOpacity="0.92"
        stroke={tone}
        strokeOpacity="0.48"
        strokeWidth="0.8"
      />
      <text
        className="font-tabular"
        fill={tone}
        x="6"
        y="13.2"
        fontSize="10.5"
        fontWeight="500"
      >
        {text}
      </text>
    </g>
  );
}

function useMainPaneViewport(
  chart: IChartApi,
  series: ISeriesApi<'Candlestick'>,
  barsLen: number,
  lastClose?: number,
) {
  const [viewport, setViewport] = useState(() => ({ ...chart.paneSize(0), rev: 0 }));

  useLayoutEffect(() => {
    let prevSig = '';
    const pane = chart.panes()[0];
    const scale = chart.timeScale();
    const primitive = {
      updateAllViews() {
        const next = chart.paneSize(0);
        const range = scale.getVisibleLogicalRange();
        const sig = [
          next.width,
          next.height,
          range?.from?.toFixed(2),
          range?.to?.toFixed(2),
          series.coordinateToPrice(0)?.toFixed(4),
          series.coordinateToPrice(next.height)?.toFixed(4),
        ].join('/');
        if (sig === prevSig) return;
        prevSig = sig;
        setViewport((v) => ({ width: next.width, height: next.height, rev: v.rev + 1 }));
      },
    };
    pane.attachPrimitive(primitive);
    primitive.updateAllViews();
    return () => pane.detachPrimitive(primitive);
  }, [chart, series, barsLen, lastClose]);

  return viewport;
}

export function SniperLayer({
  chart,
  series,
  symbol,
  interval,
  enabled,
  bars,
  replay,
}: SniperLayerProps) {
  const latest = bars.at(-1);
  const { width, height } = useMainPaneViewport(chart, series, bars.length, latest?.close);

  const ticker = useMarketStore((s) =>
    symbol === 'BTCUSDT' || symbol === 'ETHUSDT' || symbol === 'SOLUSDT'
      ? s.tickers[symbol]
      : undefined,
  );
  const syncFromChart = useSniperStore((s) => s.syncFromChart);
  const releaseChartControl = useSniperStore((s) => s.releaseChartControl);

  useEffect(() => {
    if (!replay && bars.length > 0) {
      syncFromChart(interval, bars);
    }
  }, [interval, bars, replay, syncFromChart]);

  useEffect(() => {
    return () => releaseChartControl();
  }, [releaseChartControl]);

  const refPrice = !replay && ticker?.lastPrice && Number.isFinite(ticker.lastPrice)
    ? ticker.lastPrice
    : (latest?.close ?? 0);

  const showPools = enabled.includes('sniperPools');
  const showFvg = enabled.includes('fvgZones');
  const showSweeps = enabled.includes('sweepMarks');
  const showOrbit = enabled.includes('sniperOrbit');

  const pools = useMemo(
    () => (showPools || showOrbit ? computeLiquidityPools(bars, refPrice, ticker?.volume24hUsd ?? 0) : []),
    [showPools, showOrbit, bars, refPrice, ticker?.volume24hUsd],
  );
  const fvgZones = useMemo(
    () => (showFvg ? detectFvgZones(bars) : []),
    [showFvg, bars],
  );
  const sweeps = useMemo(
    () => (showSweeps || showOrbit ? detectSweepEvents(bars) : []),
    [showSweeps, showOrbit, bars],
  );
  const blueprint = useMemo(
    () => (showOrbit ? buildSniperBlueprint(symbol, bars, refPrice, pools, sweeps) : null),
    [showOrbit, symbol, bars, refPrice, pools, sweeps],
  );

  if (width <= 40 || height <= 40 || !latest) return null;

  const scale = chart.timeScale();
  const safeTop = 56;
  const usedLeftLabelYs: number[] = [];
  const canPlaceLeftLabel = (y: number, minGap = 21) => {
    if (y < safeTop || y > height - 14) return false;
    if (usedLeftLabelYs.some((py) => Math.abs(py - y) < minGap)) return false;
    usedLeftLabelYs.push(y);
    return true;
  };

  const latestX =
    scale.timeToCoordinate(latest.time as UTCTimestamp) ??
    scale.logicalToCoordinate((bars.length - 1) as Logical);
  const orbitVisible =
    showOrbit && blueprint !== null && latestX !== null && latestX > 36 && latestX < width - 26;
  const orbitLeft = orbitVisible && latestX !== null
    ? Math.max(48, Math.min(latestX + 10, width - 134))
    : width;
  const orbitRight = orbitVisible ? Math.min(width - 6, orbitLeft + 122) : width;

  const sortedPoolsForRender = showPools
    ? [...pools].sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct))
    : [];
  const closestPoolId = sortedPoolsForRender[0]?.id;

  return (
    <svg
      width={width}
      height={height}
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-[1] overflow-hidden select-none"
    >
      <defs>
        <linearGradient id="sniper-short-pool" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--warning)" stopOpacity="0.02" />
          <stop offset="55%" stopColor="var(--warning)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--warning)" stopOpacity="0.34" />
        </linearGradient>
        <linearGradient id="sniper-long-pool" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--ai)" stopOpacity="0.02" />
          <stop offset="55%" stopColor="var(--ai)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--ai)" stopOpacity="0.34" />
        </linearGradient>
        <linearGradient id="sniper-fvg-bull" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--buy)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--buy)" stopOpacity="0.04" />
        </linearGradient>
        <linearGradient id="sniper-fvg-bear" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--sell)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--sell)" stopOpacity="0.04" />
        </linearGradient>
      </defs>

      {/* 1. FVG 失衡真空带（未回补的机构流动性缺口与 50% 均衡轴） */}
      {showFvg &&
        fvgZones.map((zone) => {
          const yTopRaw = series.priceToCoordinate(zone.top);
          const yBotRaw = series.priceToCoordinate(zone.bottom);
          if (yTopRaw === null || yBotRaw === null) return null;
          const yTop = Math.min(yTopRaw, yBotRaw);
          const yBot = Math.max(yTopRaw, yBotRaw);
          if (yBot < 0 || yTop > height) return null;

          const startXRaw = scale.timeToCoordinate(zone.originTime as UTCTimestamp);
          const startX = startXRaw !== null ? Math.max(0, startXRaw) : 0;
          const endX = orbitVisible ? Math.max(startX + 24, orbitLeft - 6) : width;
          if (endX <= startX + 8) return null;

          const isBull = zone.type === 'BULL_FVG';
          const tone = isBull ? 'var(--buy)' : 'var(--sell)';
          const yMid = (yTop + yBot) / 2;
          const zoneH = Math.max(4, yBot - yTop);

          return (
            <g key={zone.id}>
              <rect
                x={startX}
                y={yTop}
                width={endX - startX}
                height={zoneH}
                rx="2"
                fill={isBull ? 'url(#sniper-fvg-bull)' : 'url(#sniper-fvg-bear)'}
                stroke={tone}
                strokeOpacity="0.32"
                strokeWidth="0.7"
              />
              {zoneH >= 12 && (
                <line
                  x1={startX}
                  y1={yMid}
                  x2={endX}
                  y2={yMid}
                  stroke={tone}
                  strokeOpacity="0.45"
                  strokeWidth="0.7"
                  strokeDasharray="3 3"
                />
              )}
              {zoneH >= 14 && yMid >= safeTop && yMid <= height - 14 && (
                <text
                  x={Math.min(endX - 6, startX + 8)}
                  y={yMid + 3.5}
                  fontSize="9.5"
                  fontWeight="500"
                  fill={tone}
                  fillOpacity="0.85"
                  className="font-tabular"
                >
                  {isBull ? 'FVG 买方真空' : 'FVG 卖方真空'}
                </text>
              )}
            </g>
          );
        })}

      {/* 2. 热力止损池（多层热力磁吸带 + 右侧清算能量柱状剖面） */}
      {sortedPoolsForRender.map((pool) => {
        const yCenter = series.priceToCoordinate(pool.price);
        if (yCenter === null || yCenter < -18 || yCenter > height + 18) return null;
        const yTopRaw = series.priceToCoordinate(pool.price + pool.bandHalfWidth) ?? yCenter - 6;
        const yBotRaw = series.priceToCoordinate(pool.price - pool.bandHalfWidth) ?? yCenter + 6;
        const bandTop = Math.min(yTopRaw, yBotRaw);
        const bandHeight = Math.max(4, Math.min(28, Math.abs(yBotRaw - yTopRaw)));
        const isShort = pool.side === 'SHORT_LIQ';
        const tone = isShort ? 'var(--warning)' : 'var(--ai)';
        const isPrimaryMagnet = pool.id === closestPoolId;
        const bandEnd = orbitVisible ? Math.max(80, orbitLeft - 6) : width;

        // 右侧清算能量柱（模拟 Hyblock / Coinglass 清算深度直方图）
        const profileWidth = Math.round(18 + (pool.intensity / 100) * 46);
        const profileX = Math.max(0, bandEnd - profileWidth);

        const distText = `${pool.distancePct >= 0 ? '+' : ''}${pool.distancePct.toFixed(2)}%`;
        const showTag = yCenter >= 12 && yCenter <= height - 12 && canPlaceLeftLabel(yCenter);

        return (
          <g key={pool.id}>
            {/* 外层热力晕染带 */}
            <rect
              x={0}
              y={bandTop}
              width={bandEnd}
              height={bandHeight}
              fill={isShort ? 'url(#sniper-short-pool)' : 'url(#sniper-long-pool)'}
              opacity={0.55 + (pool.intensity / 100) * 0.45}
            />
            {/* 右侧清算能量直方图柱 */}
            <rect
              x={profileX}
              y={yCenter - Math.max(2, bandHeight * 0.28)}
              width={profileWidth}
              height={Math.max(4, bandHeight * 0.56)}
              rx="1.5"
              fill={tone}
              fillOpacity={isPrimaryMagnet ? '0.42' : '0.25'}
            />
            {/* 核心强平触发线 */}
            <line
              x1={0}
              y1={yCenter}
              x2={bandEnd}
              y2={yCenter}
              stroke={tone}
              strokeWidth={isPrimaryMagnet ? '1.2' : '0.85'}
              strokeDasharray={isPrimaryMagnet ? '5 3' : '2.5 3.5'}
              strokeOpacity={isPrimaryMagnet ? '0.85' : '0.48'}
            />
            {showTag && (
              <ChartPill
                x={8}
                y={yCenter}
                maxWidth={width}
                tone={tone}
                text={`${isPrimaryMagnet ? '⚡ ' : ''}${isShort ? '空单池' : '多单池'} ${pool.leverage}x · ${quotePrice(symbol, pool.price)} (${distText})`}
              />
            )}
          </g>
        );
      })}

      {/* 3. 扫损靶心（三层声呐雷达冲击波 + 刺破水平参照线） */}
      {showSweeps && (() => {
        const placedSweepXs: number[] = [];
        return [...sweeps].reverse().map((sw, revIdx) => {
          const x = scale.timeToCoordinate(sw.time as UTCTimestamp);
          const yTip = series.priceToCoordinate(sw.wickExtreme);
          if (x === null || yTip === null || x < 14 || x > width - 14 || yTip < 10 || yTip > height - 10) {
            return null;
          }
          const isBull = sw.type === 'BULL_SWEEP';
          const tone = isBull ? 'var(--buy)' : 'var(--sell)';
          const ySwept = series.priceToCoordinate(sw.sweptLevel);
          const prevBarTime = bars[Math.max(0, sw.barIndex - 10)]?.time;
          const xSweptStart =
            prevBarTime !== undefined
              ? (scale.timeToCoordinate(prevBarTime as UTCTimestamp) ?? Math.max(8, x - 48))
              : Math.max(8, x - 48);

          const noHorizOverlap = placedSweepXs.every((px) => Math.abs(px - x) >= 88);
          const pillY = isBull
            ? Math.min(height - 14, yTip + 20)
            : Math.max(safeTop, yTip - 20);
          const showSweepTag = (revIdx === 0 || noHorizOverlap) && pillY >= safeTop && pillY <= height - 14;
          if (showSweepTag) placedSweepXs.push(x);

          return (
            <g key={`${sw.time}-${sw.type}`}>
              {ySwept !== null && ySwept >= 4 && ySwept <= height - 4 && (
                <line
                  x1={Math.min(xSweptStart, x)}
                  y1={ySwept}
                  x2={x}
                  y2={ySwept}
                  stroke={tone}
                  strokeWidth="0.95"
                  strokeDasharray="2.5 2.5"
                  strokeOpacity="0.68"
                />
              )}
              {/* 外层雷达冲击波环 */}
              {revIdx === 0 && (
                <circle
                  cx={x}
                  cy={yTip}
                  r="11"
                  fill={tone}
                  fillOpacity="0.08"
                  stroke={tone}
                  strokeWidth="0.8"
                  strokeDasharray="2 2"
                  strokeOpacity="0.55"
                />
              )}
              <circle
                cx={x}
                cy={yTip}
                r={revIdx === 0 ? '6.5' : '5'}
                fill={tone}
                fillOpacity="0.16"
                stroke={tone}
                strokeWidth="1.15"
                strokeOpacity="0.9"
              />
              <circle cx={x} cy={yTip} r="2.2" fill={tone} />
              {showSweepTag && (
                <ChartPill
                  x={x}
                  y={pillY}
                  align="center"
                  maxWidth={width}
                  tone={tone}
                  text={`${isBull ? '猎多反转' : '猎空反转'} · ${sw.strength}`}
                />
              )}
            </g>
          );
        });
      })()}

      {/* 4. AI 狙击轨道（与原生盈亏比绘图一致的右侧风控投影框） */}
      {orbitVisible && blueprint && (() => {
        const rawEntryY = series.priceToCoordinate(blueprint.entryPrice);
        const rawSlY = series.priceToCoordinate(blueprint.stopLoss);
        const rawTpY = series.priceToCoordinate(blueprint.takeProfit);
        const rawBeY = series.priceToCoordinate(blueprint.partialTpPrice);
        if (rawEntryY === null || rawSlY === null || rawTpY === null) return null;

        const clampY = (y: number) => Math.max(8, Math.min(height - 8, y));
        const yEntry = clampY(rawEntryY);
        const ySl = clampY(rawSlY);
        const yTp = clampY(rawTpY);
        const yBe = rawBeY !== null ? clampY(rawBeY) : null;
        const boxW = Math.max(48, orbitRight - orbitLeft);

        const tpTop = Math.min(yEntry, yTp);
        const tpH = Math.max(2, Math.abs(yTp - yEntry));
        const slTop = Math.min(yEntry, ySl);
        const slH = Math.max(2, Math.abs(ySl - yEntry));

        const tpClipped = rawTpY < 6 ? ' ↑' : rawTpY > height - 6 ? ' ↓' : '';
        const slClipped = rawSlY < 6 ? ' ↑' : rawSlY > height - 6 ? ' ↓' : '';

        const orbitLabelYs: number[] = [];
        const placeOrbitPill = (targetY: number) => {
          const clamped = Math.max(14, Math.min(height - 14, targetY));
          if (orbitLabelYs.some((py) => Math.abs(py - clamped) < 20)) return null;
          orbitLabelYs.push(clamped);
          return clamped;
        };

        const entryPillY = placeOrbitPill(yEntry);
        const tpPillY = placeOrbitPill(yTp);
        const slPillY = placeOrbitPill(ySl);
        const bePillY = yBe !== null ? placeOrbitPill(yBe) : null;

        return (
          <g>
            <rect
              x={orbitLeft}
              y={tpTop}
              width={boxW}
              height={tpH}
              rx="2"
              fill="var(--buy)"
              fillOpacity="0.1"
              stroke="var(--buy)"
              strokeOpacity="0.45"
              strokeWidth="0.8"
            />
            <rect
              x={orbitLeft}
              y={slTop}
              width={boxW}
              height={slH}
              rx="2"
              fill="var(--sell)"
              fillOpacity="0.1"
              stroke="var(--sell)"
              strokeOpacity="0.45"
              strokeWidth="0.8"
            />
            <line
              x1={Math.max(0, (latestX ?? orbitLeft) - 4)}
              y1={yEntry}
              x2={orbitRight}
              y2={yEntry}
              stroke="var(--foreground)"
              strokeOpacity="0.7"
              strokeWidth="1"
            />
            {yBe !== null && (
              <line
                x1={orbitLeft}
                y1={yBe}
                x2={orbitRight}
                y2={yBe}
                stroke="var(--ai)"
                strokeDasharray="3 2.5"
                strokeOpacity="0.8"
                strokeWidth="0.9"
              />
            )}

            {tpPillY !== null && (
              <ChartPill
                x={orbitRight}
                y={tpPillY}
                align="right"
                maxWidth={width}
                tone="var(--buy)"
                text={`目标 ${quotePrice(symbol, blueprint.takeProfit)} · ${blueprint.rrRatio}R${tpClipped}`}
              />
            )}
            {bePillY !== null && (
              <ChartPill
                x={orbitRight}
                y={bePillY}
                align="right"
                maxWidth={width}
                tone="var(--ai)"
                text={`1R 保本 ${quotePrice(symbol, blueprint.partialTpPrice)}`}
              />
            )}
            {entryPillY !== null && (
              <ChartPill
                x={orbitRight}
                y={entryPillY}
                align="right"
                maxWidth={width}
                tone="var(--foreground)"
                text={`${blueprint.orderType === 'MARKET' ? '狙击' : '接针'} ${quotePrice(symbol, blueprint.entryPrice)}`}
              />
            )}
            {slPillY !== null && (
              <ChartPill
                x={orbitRight}
                y={slPillY}
                align="right"
                maxWidth={width}
                tone="var(--sell)"
                text={`止损 ${quotePrice(symbol, blueprint.stopLoss)}${slClipped}`}
              />
            )}
          </g>
        );
      })()}
    </svg>
  );
}
