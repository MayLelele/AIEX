import { Pencil } from 'lucide-react';
import type { AiStrategy } from '@/shared/ai-pro/types';
import { useMarketStore } from '@/shared/binance/marketStore';
import { cn, formatPrice, formatUsd } from '@/shared/lib/cn';
import { CoinBadge } from './CoinBadge';
import { RuleSummary } from './RuleSummary';

/** 入场前的示意走势，y 为相对入场价的偏移（正数在下方），仅作图示，不是行情数据。 */
const LEAD_IN: Array<[number, number]> = [
  [0, 0.55], [5, 0.3], [9, 0.5], [14, 0.72], [19, 0.4], [24, 0.55], [29, 0.2], [34, 0.38], [40, 0.08], [45, 0],
];

const TOP = 16;
const BOTTOM = 84;
const ENTRY_X = 45;

export function StrategyPreviewCard({
  strategy,
  name,
  namePlaceholder,
  onNameChange,
  oneShot,
  pending,
}: {
  strategy: AiStrategy;
  name: string;
  namePlaceholder: string;
  onNameChange: (name: string) => void;
  oneShot: boolean;
  pending: boolean;
}) {
  const lastPrice = useMarketStore((s) => s.tickers[strategy.symbol]?.lastPrice);
  const param = (nodeId: string, key: string) =>
    strategy.nodes.find((n) => n.id === nodeId)?.params.find((p) => p.key === key)?.value;

  const takeProfit = Number(param('node-exit', 'takeProfitPct'));
  const stopLoss = Number(param('node-exit', 'stopLossPct'));
  // 引擎把 budgetUsd 当名义仓位，杠杆只影响占用保证金，不放大盈亏金额
  const budget = Number(param('node-exec', 'budgetUsd'));
  const price = Number.isFinite(lastPrice) && lastPrice > 0 ? lastPrice : NaN;

  const entryY = TOP + ((BOTTOM - TOP) * takeProfit) / (takeProfit + stopLoss);
  const amp = Math.min(BOTTOM - entryY, 22);
  const leadIn = LEAD_IN.map(([x, dy]) => `${x},${entryY + dy * amp}`).join(' ');
  const projection = `M${ENTRY_X},${entryY} C58,${entryY - 4} 62,${entryY - (entryY - TOP) * 0.35} 72,${entryY - (entryY - TOP) * 0.5} S90,${TOP + 6} 100,${TOP}`;

  const levels = [
    { key: 'tp', y: TOP, label: `止盈 +${takeProfit}%`, price: price * (1 + takeProfit / 100), tone: 'text-buy' },
    { key: 'entry', y: entryY, label: '入场', price, tone: 'text-foreground' },
    { key: 'sl', y: BOTTOM, label: `止损 -${stopLoss}%`, price: price * (1 - stopLoss / 100), tone: 'text-sell' },
  ];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-ai/25 bg-background/60">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_70%_100%_at_50%_0%,var(--ai),transparent)] opacity-[0.14]" />

      <div className="relative flex items-center gap-3 px-5 pt-5">
        <CoinBadge symbol={strategy.symbol} className="size-9" />
        <div className="min-w-0 flex-1">
          <label className="group flex items-center gap-1.5">
            <input
              aria-label="策略名称"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder={namePlaceholder}
              className="min-w-0 flex-1 truncate border-b border-transparent bg-transparent text-[15px] font-semibold text-foreground placeholder:text-foreground/80 hover:border-input focus:border-ai focus:outline-none"
            />
            <Pencil className="h-3 w-3 shrink-0 text-muted-foreground group-focus-within:text-ai" />
          </label>
          <div className="mt-0.5 truncate text-xs text-muted-foreground font-tabular">
            {strategy.marketType === 'SPOT' ? '现货' : '永续合约'} · {strategy.interval} · {oneShot ? '单笔交易' : '连续交易'}
          </div>
        </div>
      </div>

      {pending ? (
        <p className="relative px-5 pb-10 pt-8 text-center text-xs leading-relaxed text-muted-foreground">
          写下你的交易想法后，
          <br />
          这里会预览识别出的标的、止盈止损与仓位。
        </p>
      ) : (
        <>
          <div
            className="relative mt-4 h-52"
            role="img"
            aria-label={`以做多为例，止盈 ${takeProfit}%，止损 ${stopLoss}%`}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              <defs>
                <linearGradient id="studio-tp" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="var(--buy)" stopOpacity="0.3" />
                  <stop offset="1" stopColor="var(--buy)" stopOpacity="0.04" />
                </linearGradient>
                <linearGradient id="studio-sl" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="var(--sell)" stopOpacity="0.04" />
                  <stop offset="1" stopColor="var(--sell)" stopOpacity="0.3" />
                </linearGradient>
              </defs>
              <rect x={ENTRY_X} y={TOP} width={100 - ENTRY_X} height={entryY - TOP} fill="url(#studio-tp)" />
              <rect x={ENTRY_X} y={entryY} width={100 - ENTRY_X} height={BOTTOM - entryY} fill="url(#studio-sl)" />
              {[
                [TOP, 'var(--buy)'],
                [entryY, 'var(--muted-foreground)'],
                [BOTTOM, 'var(--sell)'],
              ].map(([y, stroke]) => (
                <line
                  key={stroke}
                  x1={stroke === 'var(--muted-foreground)' ? 0 : ENTRY_X}
                  x2="100"
                  y1={y}
                  y2={y}
                  stroke={stroke as string}
                  strokeDasharray="3 3"
                  strokeOpacity="0.7"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <polyline
                points={leadIn}
                fill="none"
                stroke="var(--ai)"
                strokeWidth="2"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={projection}
                fill="none"
                stroke="var(--buy)"
                strokeWidth="2"
                strokeDasharray="4 4"
                className="flow-edge-live motion-reduce:animate-none"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <span
              className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ai ring-4 ring-ai/25"
              style={{ left: `${ENTRY_X}%`, top: `${entryY}%` }}
            />
            {levels.map((l) => (
              <div
                key={l.key}
                className={cn(
                  'absolute right-3 flex items-baseline gap-2 text-[11px] font-medium font-tabular',
                  l.key === 'sl' ? 'translate-y-1' : '-translate-y-[calc(100%+3px)]',
                  l.tone
                )}
                style={{ top: `${l.y}%` }}
              >
                <span>{l.label}</span>
                <span className="font-semibold">{formatPrice(l.price, strategy.symbol)}</span>
              </div>
            ))}
            <span className="absolute left-5 top-2 text-[11px] text-muted-foreground">做多示意</span>
          </div>

          <dl className="relative grid grid-cols-3 px-5 pb-4 pt-3 font-tabular">
            {[
              ['盈亏比', `1 : ${(takeProfit / stopLoss).toFixed(1)}`, 'text-foreground'],
              ['止盈约', `+${formatUsd((budget * takeProfit) / 100).replace('.00', '')} U`, 'text-buy'],
              ['止损约', `-${formatUsd((budget * stopLoss) / 100).replace('.00', '')} U`, 'text-sell'],
            ].map(([label, value, tone]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                <dd className={cn('mt-0.5 truncate text-lg font-semibold tracking-tight', tone)}>{value}</dd>
              </div>
            ))}
          </dl>

          <RuleSummary strategy={strategy} oneShot={oneShot} className="relative border-t border-border bg-card/60 px-5 py-4" />
        </>
      )}
    </div>
  );
}
