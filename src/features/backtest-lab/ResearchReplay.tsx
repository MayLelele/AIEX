import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn, formatPrice, formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import type { HistoricalDataset } from './binanceHistory';
import type { Entry } from './research';
import { date, tone } from './presentation';

export function ResearchReplay({ dataset, focus }: { dataset: HistoricalDataset; focus: Entry }) {
  const [index, select] = useState(0);
  const trades = focus.full.trades;
  const sorted = trades.slice().sort((a, b) => a.netPnl - b.netPnl);
  const t = sorted[index];
  if (!t) return <div className="surface p-8">区间内未触发入场条件。可延长回测区间或更换策略。</div>;
  const entry = dataset.candles.findIndex((c) => c.time === t.entryTime);
  const exit = dataset.candles.findIndex((c) => c.time === t.exitTime);
  const start = Math.max(0, entry - 24);
  const candles = dataset.candles.slice(start, exit < 0 ? undefined : exit + 10);
  const high = Math.max(...candles.map((c) => c.high), t.entryPrice, t.exitPrice);
  const low = Math.min(...candles.map((c) => c.low), t.entryPrice, t.exitPrice);
  const y = (v: number) => 25 + (200 * (high - v)) / (high - low || 1);
  const x = (i: number) => ((i + 0.5) * 800) / candles.length;
  const price = (v: number) => formatPrice(v, dataset.symbol);
  return (
    <section className="surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="section-title">{focus.meta.name} · 交易回放</h2>
          <p className="small-label mt-1">按净盈亏从低到高排列</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="rounded-lg border border-border p-2"
            aria-label="上一笔"
            disabled={!index}
            onClick={() => select(index - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <select
            value={index}
            onChange={(e) => select(Number(e.target.value))}
            aria-label="选择成交"
            className="max-w-48 rounded-lg border border-border bg-card p-2"
          >
            {sorted.map((r, i) => (
              <option key={r.id} value={i}>
                #{r.id}　{date(r.entryTime).slice(5, 10)}　{formatSignedUsd(r.netPnl)}
              </option>
            ))}
          </select>
          <button
            className="rounded-lg border border-border p-2"
            aria-label="下一笔"
            disabled={index + 1 === sorted.length}
            onClick={() => select(index + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-3 font-medium">
            <span className="text-ai">入场 {price(t.entryPrice)}</span>
            <span className="text-accent">最终出场 {price(t.exitPrice)}</span>
          </div>
          <div className="mt-2">
            <svg viewBox="0 0 882 250" className="w-full" role="img" aria-label="持仓区间 K 线">
              {[25, 75, 125, 175, 225].map((h) => (
                <g key={h}>
                  <path d={`M0 ${h}H800`} stroke="var(--border)" strokeDasharray="4 4" />
                  <text x={880} y={h + 4} textAnchor="end" fill="var(--muted-foreground)" fontSize="12">
                    {price(high - ((h - 25) * (high - low)) / 200)}
                  </text>
                </g>
              ))}
              <rect key="period"
                x={x(entry - start - 0.5)}
                y="0"
                width={x((exit < 0 ? dataset.candles.length : exit) - start - 0.5) - x(entry - start - 0.5)}
                height="250"
                fill="var(--ai)"
                opacity=".06"
              />
              {candles.map((c, i) => (
                <g key={c.time} className={c.close >= c.open ? 'text-buy' : 'text-sell'}>
                  <title>
                    {date(c.time)} · O {price(c.open)} H {price(c.high)} L {price(c.low)} C {price(c.close)}
                  </title>
                  <path d={`M${x(i)} ${y(c.high)}V${y(c.low)}`} stroke="currentColor" />
                  <rect
                    x={x(i) - 260 / candles.length}
                    y={y(Math.max(c.open, c.close))}
                    width={520 / candles.length}
                    height={Math.max(1, Math.abs(y(c.close) - y(c.open)))}
                    fill="currentColor"
                  />
                </g>
              ))}
              {[entry - start, (exit < 0 ? dataset.candles.length : exit) - start - 1].map((i, k) => (
                <g key={k} className={k ? 'text-accent' : 'text-ai'}>
                  <circle
                    cx={x(i)}
                    cy={y(k ? t.exitPrice : t.entryPrice)}
                    r="6"
                    stroke="var(--card)"
                    strokeWidth="2"
                    fill="currentColor"
                  />
                  <text
                    x={Math.min(781, x(i))}
                    y={k ? 246 : 13}
                    fontSize="12"
                    textAnchor="middle"
                    fill="currentColor"
                  >
                    {k ? '出场' : '入场'}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <p className="small-label mt-2">
            {date(t.entryTime)} → {date(t.exitTime)} · 离场按 K 线收盘时间标记
          </p>
        </div>
        <div className="rounded-xl bg-muted p-5">
          <div className="small-label">
            #{t.id} · {t.side === 'LONG' ? '做多' : '做空'} ·{' '}
            {
              { SL: '止损', TP: '止盈', BREAKEVEN: '保本止损', TRAIL: '追踪止损', END: '期末结算' }[
                t.exitReason
              ]
            }
          </div>
          <div className={cn('mt-1 text-2xl font-semibold', tone(t.netPnl))}>
            {formatSignedUsd(t.netPnl)} USDT
          </div>
          <p className="my-4 leading-6">{t.signalNote}</p>
          {t.partialTriggered && <p className="mb-2 text-ai">达到 1R 后已减仓 50%</p>}
          {[
            ['毛盈亏', formatSignedUsd(t.grossPnl)],
            ['手续费', formatUsd(t.feePaid)],
            ['资金费支出', dataset.fundingRates.length ? formatSignedUsd(t.fundingPaid) : '—'],
            ['结算权益', formatUsd(t.equityAfter)],
          ].map(([l, v]) => (
            <div key={l} className="flex justify-between py-1">
              <span className="text-muted-foreground">{l}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
