import { Info } from 'lucide-react';
import type { HubTemplate } from '@/shared/ai-pro/types';
import { cn } from '@/shared/lib/cn';
import { templateRule, useTemplateBacktest } from './useTemplateBacktest';

const signed = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

/** 策略广场卡片：近 90 日真实历史回测，以及模拟盘实际执行的规则 */
export function TemplateStats({ template }: { template: HubTemplate }) {
  const rule = templateRule(template);
  const { metrics, loading } = useTemplateBacktest(template, rule !== null);
  if (!rule) {
    return (
      <p className="flex items-start gap-1.5 px-4 py-3.5 text-[11px] text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        仅供参考和编辑，模拟盘暂不能运行这类策略。
      </p>
    );
  }
  const pending = loading ? '计算中' : '--';
  const items = [
    ['近 90 日收益', metrics ? signed(metrics.netReturnPct) : pending, metrics ? (metrics.netReturnPct >= 0 ? 'text-buy' : 'text-sell') : 'text-muted-foreground'],
    ['胜率', metrics ? `${metrics.winRatePct.toFixed(1)}%` : pending, metrics ? 'text-foreground' : 'text-muted-foreground'],
    ['最大回撤', metrics ? `-${metrics.maxDrawdownPct.toFixed(1)}%` : pending, metrics ? 'text-sell' : 'text-muted-foreground'],
  ];
  return (
    <div className="px-4 py-3.5 font-tabular">
      <dl className="grid grid-cols-3 gap-2">
        {items.map(([label, value, tone]) => (
          <div key={label} className="min-w-0">
            <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
            <dd className={cn('mt-0.5 text-lg font-semibold tracking-tight', tone)}>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2.5 text-[11px] text-muted-foreground">
        实际执行：{rule.interval} 收盘 EMA{rule.fast}/{rule.slow} 交叉，其他条件暂不参与
      </p>
    </div>
  );
}

/** 创建页模板列表右侧的精简版 */
export function TemplateReturn({ template }: { template: HubTemplate }) {
  const runnable = templateRule(template) !== null;
  const { metrics, loading } = useTemplateBacktest(template, runnable);
  if (!runnable) return <span className="shrink-0 text-[11px] text-muted-foreground">暂不能运行</span>;
  return (
    <span className="shrink-0 text-right font-tabular">
      <span
        className={cn(
          'block text-lg font-semibold tracking-tight',
          !metrics ? 'text-muted-foreground' : metrics.netReturnPct >= 0 ? 'text-buy' : 'text-sell'
        )}
      >
        {metrics ? signed(metrics.netReturnPct) : loading ? '计算中' : '--'}
      </span>
      <span className="block text-[11px] text-muted-foreground">
        近 90 日回测{metrics && ` · 胜率 ${metrics.winRatePct.toFixed(0)}%`}
      </span>
    </span>
  );
}
