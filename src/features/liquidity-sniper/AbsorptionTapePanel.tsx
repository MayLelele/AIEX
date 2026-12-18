import { PanelSkeleton } from '@/shared/ui/PanelSkeleton';
import { useMemo } from 'react';
import { Activity, AlertTriangle, Magnet, ShieldAlert } from 'lucide-react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { cn, formatPrice } from '@/shared/lib/cn';
import {
  computeLiquidityPools,
  computeMicroAbsorption,
  useSniperCandleSync,
  useSniperStore,
} from '@/shared/sniper/sniperQuant';

function formatCompactUsd(usd: number) {
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(2)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(2)}M`;
  if (usd >= 1e3) return `$${(usd / 1e3).toFixed(1)}K`;
  return `$${usd.toFixed(0)}`;
}

function formatClock(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export function AbsorptionTapePanel() {
  useSniperCandleSync();
  const connecting = useMarketStore((s) => s.status === 'connecting');

  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const ticker = useMarketStore((s) => s.tickers[s.activeSymbol]);
  const bids = useMarketStore((s) => s.bids);
  const asks = useMarketStore((s) => s.asks);
  const recentTrades = useMarketStore((s) => s.recentTrades);
  const bars = useSniperStore((s) => s.bars);
  const interval = useSniperStore((s) => s.interval);

  const livePrice = Number.isFinite(ticker?.lastPrice) ? ticker.lastPrice : (bars.at(-1)?.close ?? 0);

  const pools = useMemo(
    () => computeLiquidityPools(bars, livePrice, ticker?.volume24hUsd ?? 0),
    [bars, livePrice, ticker?.volume24hUsd],
  );
  const micro = useMemo(
    () => computeMicroAbsorption(bars, bids, asks, recentTrades),
    [bars, bids, asks, recentTrades],
  );

  const shortPools = pools.filter((p) => p.side === 'SHORT_LIQ').sort((a, b) => a.price - b.price);
  const longPools = pools.filter((p) => p.side === 'LONG_LIQ').sort((a, b) => b.price - a.price);
  const nearestShort = shortPools[0];
  const nearestLong = longPools[0];

  const shortTotalUsd = shortPools.reduce((s, p) => s + p.estimatedUsd, 0);
  const longTotalUsd = longPools.reduce((s, p) => s + p.estimatedUsd, 0);
  const totalPoolUsd = Math.max(1, shortTotalUsd + longTotalUsd);
  const shortMagnetPct = (shortTotalUsd / totalPoolUsd) * 100;

  if (!bars.length && connecting) return <PanelSkeleton shape="metrics" label="正在加载吸收诊断" />;

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3 text-xs text-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {/* 1. 多空止损池磁吸天平 */}
      <div className="rounded-lg border border-border bg-muted/75 p-3 font-tabular">
        <div className="mb-2 flex items-center justify-between gap-1.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Magnet className="size-3.5 text-warning" />
            多空止损池磁吸
          </span>
          <span className="text-[11px] text-muted-foreground">
            {nearestLong && nearestShort
              ? Math.abs(nearestLong.distancePct) <= Math.abs(nearestShort.distancePct)
                ? `下方池更近 · ${interval}`
                : `上方池更近 · ${interval}`
              : interval}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="rounded-md bg-background/75 p-2">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground/80">
              <span>空单池 100x</span>
              <span className="text-warning">
                {nearestShort ? `+${nearestShort.distancePct.toFixed(2)}%` : '--'}
              </span>
            </div>
            <div className="mt-0.5 font-medium text-foreground">
              {nearestShort ? formatPrice(nearestShort.price, activeSymbol) : '--'}
            </div>
            <div className="mt-0.5 text-[10px] text-muted-foreground">
              预估 {formatCompactUsd(shortTotalUsd)}
            </div>
          </div>

          <div className="rounded-md bg-background/75 p-2">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground/80">
              <span>多单池 100x</span>
              <span className="text-ai">
                {nearestLong ? `${nearestLong.distancePct.toFixed(2)}%` : '--'}
              </span>
            </div>
            <div className="mt-0.5 font-medium text-foreground">
              {nearestLong ? formatPrice(nearestLong.price, activeSymbol) : '--'}
            </div>
            <div className="mt-0.5 text-[10px] text-muted-foreground">
              预估 {formatCompactUsd(longTotalUsd)}
            </div>
          </div>
        </div>

        <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-background/80">
          <div className="bg-warning transition-[width] duration-300" style={{ width: `${shortMagnetPct}%` }} />
          <div className="bg-ai transition-[width] duration-300" style={{ width: `${100 - shortMagnetPct}%` }} />
        </div>
      </div>

      {/* 2. 三维订单流吸收评分与诱多/诱空预警 */}
      <div className="rounded-lg border border-border bg-muted/75 p-3">
        <div className="grid grid-cols-3 gap-1.5 rounded-md bg-background/75 p-2 text-[11px] font-tabular">
          <div>
            <div className="text-[10px] text-muted-foreground/80">接针吸收分</div>
            <div className={cn('mt-0.5 font-medium', micro.absorptionScore >= 65 ? 'text-buy' : 'text-foreground')}>
              {micro.absorptionScore} / 100
            </div>
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground/80">主动买盘</div>
            <div
              className={cn(
                'mt-0.5 font-medium',
                micro.buyRatioPct >= 53 ? 'text-buy' : micro.buyRatioPct <= 47 ? 'text-sell' : 'text-foreground',
              )}
            >
              {micro.buyRatioPct.toFixed(0)}%
            </div>
          </div>
          <div>
            <div className="text-[10px] text-muted-foreground/80">盘口挂单墙</div>
            <div
              className={cn(
                'mt-0.5 font-medium',
                micro.bookImbalancePct >= 10
                  ? 'text-buy'
                  : micro.bookImbalancePct <= -10
                    ? 'text-sell'
                    : 'text-foreground',
              )}
            >
              {micro.bookImbalancePct >= 0 ? '+' : ''}
              {micro.bookImbalancePct.toFixed(0)}%
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-start gap-1.5 rounded bg-background/50 px-2 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
          {micro.cvdDivergence !== 'NEUTRAL' ? (
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning/90" />
          ) : (
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-ai" />
          )}
          <span className="text-foreground/90">{micro.trapWarning}</span>
        </div>
      </div>

      {/* 3. 实时主力扫单脉冲 */}
      <div className="rounded-lg border border-border bg-muted/75 p-3">
        <div className="mb-2 flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-foreground">
            <Activity className="size-3.5 text-ai" />
            主力扫单脉冲
          </span>
          <span className="text-[10px] text-muted-foreground">{activeSymbol}</span>
        </div>
        {micro.notableTrades.length === 0 ? (
          <p className="py-3 text-center text-[11px] text-muted-foreground">等待逐笔成交脉冲…</p>
        ) : (
          <div className="divide-y divide-border/50 rounded-md bg-background/75 px-2 py-1 text-[11px] font-tabular">
            {micro.notableTrades.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 py-1">
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] font-medium',
                    t.isBuy ? 'bg-buy/15 text-buy' : 'bg-sell/15 text-sell',
                  )}
                >
                  {t.tag}
                </span>
                <span className="font-medium text-foreground">{formatPrice(t.price, activeSymbol)}</span>
                <span className={t.isBuy ? 'text-buy' : 'text-sell'}>{formatCompactUsd(t.usd)}</span>
                <span className="text-[10px] text-muted-foreground">{formatClock(t.time)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
