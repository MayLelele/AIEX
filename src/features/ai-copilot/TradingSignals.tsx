import { memo } from 'react';
import { ChartCandlestick, Newspaper, Waves } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { useAutoTraderStore } from './autoTraderStore';

const signals = [
  {
    key: 'enableMacroHunter', label: '新闻', Icon: Newspaper,
    hint: '根据快讯和重大数据窗口的价格波动寻找交易信号',
    wire: 'M50 30 V25 Q50 16 60 16 H115 Q125 16 132 9 L141 0',
  },
  {
    key: 'enableTechScanner', label: 'K线巡航', Icon: ChartCandlestick,
    hint: '每 3 分钟扫描 15m K 线与 EMA、RSI、布林带和量比，寻找交易信号',
    wire: 'M150 30 V0',
  },
  {
    key: 'enableSmartMoney', label: '巨鲸门', Icon: Waves,
    hint: 'Hyperliquid 巨鲸反向强共识时否决开单，同向共识时提高置信度',
    wire: 'M250 30 V25 Q250 16 240 16 H185 Q175 16 168 9 L159 0',
  },
] as const;

export const TradingSignals = memo(function TradingSignals() {
  const config = useAutoTraderStore(s => s.config);
  const updateConfig = useAutoTraderStore(s => s.updateConfig);
  const running = useAutoTraderStore(s => s.running);
  const reduced = useReducedMotion();
  const captions = {
    enableMacroHunter: `冲击度 ≥ ${config.minImpact}`,
    enableTechScanner: '15m · 每 3 分钟',
    enableSmartMoney: `共识 ≥ ${config.smartMoneyMinConsensus}%`,
  };
  const shortCaptions = {
    enableMacroHunter: `≥ ${config.minImpact}`,
    enableTechScanner: '15m K 线',
    enableSmartMoney: `≥ ${config.smartMoneyMinConsensus}%`,
  };
  return (
    <div role="group" aria-label="自动交易信号" className="relative mx-2 grid grid-cols-3">
      <svg aria-hidden viewBox="0 0 300 30" preserveAspectRatio="none" className="pointer-events-none absolute bottom-full h-7 w-full overflow-visible fill-none">
        {signals.map(({ key, wire }) => {
          const active = config[key];
          return (
            <g key={key}>
              <path d={wire} vectorEffect="non-scaling-stroke" strokeDasharray={active ? undefined : '2 4'}
                className={active ? 'stroke-ai/60' : 'stroke-muted-foreground/35'} />
              {active && running && !reduced && (
                <motion.path
                  d={wire} className="stroke-foreground" strokeLinecap="round" strokeWidth={1.5}
                  initial={{ pathLength: 0.07, pathOffset: 0, opacity: 0 }}
                  animate={{ pathOffset: 1, opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 0.7, ease: 'easeInOut' }}
                />
              )}
            </g>
          );
        })}
      </svg>
      {signals.map(({ key, label, Icon, hint }) => {
        const active = config[key];
        return (
          <button key={key} type="button" title={hint} aria-label={label} aria-pressed={active}
            onClick={() => updateConfig({ [key]: !active })}
            className={cn(
              'relative mx-1 flex min-w-0 cursor-pointer flex-col items-center gap-0.5 rounded-[10px] border py-2 transition-colors focus-visible:outline-2 focus-visible:outline-ring',
              active
                ? 'border-ai/25 bg-linear-to-b from-ai/13 to-ai/3 text-foreground hover:border-ai/55'
                : 'border-border bg-background/30 text-muted-foreground hover:border-muted-foreground/50'
            )}>
            <span aria-hidden className={cn('absolute -top-px h-0.5 w-6 rounded-full', active && 'bg-ai shadow-[0_1px_9px_var(--ai)]')} />
            <span className="flex items-center gap-1.5 text-xs font-medium @max-[275px]:gap-1 @max-[245px]:flex-col">
              <Icon aria-hidden className={cn('size-3.5', active && 'text-ai')} />{label}
            </span>
            <span className={cn('font-tabular text-[10px] leading-4 text-muted-foreground', active && 'text-foreground/65')}>
              {active ? <>
                <span className="@max-[278px]:hidden">{captions[key]}</span>
                <span className="@min-[278px]:hidden">{shortCaptions[key]}</span>
              </> : '已关闭'}
            </span>
          </button>
        );
      })}
    </div>
  );
});
