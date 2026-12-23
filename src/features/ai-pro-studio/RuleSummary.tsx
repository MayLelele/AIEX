import { Info } from 'lucide-react';
import { paperRuleFor } from '@/shared/ai-pro/paperSignal';
import type { AiStrategy } from '@/shared/ai-pro/types';
import { cn, formatUsd } from '@/shared/lib/cn';

/** 画布上可调、但模拟引擎目前不读取的参数 */
export const INERT_PARAMS = new Set([
  'includeFunding', 'rsiLow', 'rsiHigh', 'volumeConfirm', 'minConfidence', 'smartMoneyGate', 'orderType', 'partialTp',
]);

/** 把策略还原成引擎真正执行的「当…就…直到…」规则。 */
export function RuleSummary({
  strategy,
  oneShot,
  className,
}: {
  strategy: AiStrategy;
  oneShot: boolean;
  className?: string;
}) {
  const rule = paperRuleFor(strategy);
  if (!rule) {
    return (
      <p className={cn('flex items-start gap-1.5 text-xs text-warning', className)}>
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        模拟盘只能运行合约 EMA 交叉策略，请检查市场类型，以及信号、执行、退出模块是否启用。
      </p>
    );
  }
  const param = (nodeId: string, key: string) =>
    strategy.nodes.find((n) => n.id === nodeId)?.params.find((p) => p.key === key)?.value;
  const budget = Number(param('node-exec', 'budgetUsd'));
  const rows = [
    ['当', <>{strategy.interval} 收盘时 EMA{rule.fast} 与 EMA{rule.slow} 交叉</>],
    [
      '就',
      <>
        <span className="text-buy">上穿做多</span>、<span className="text-sell">下穿做空</span>，仓位{' '}
        {formatUsd(budget).replace('.00', '')} U · {String(param('node-exec', 'leverage'))}x
      </>,
    ],
    [
      '直到',
      <>
        盈利 {rule.takeProfitPct}%、亏损 {String(param('node-exit', 'stopLossPct'))}% 或反向交叉
        {oneShot && '，随后结束'}
      </>,
    ],
  ] as const;

  return (
    <dl className={cn('space-y-2 text-[13px] font-tabular', className)}>
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-2.5">
          <dt className="w-9 shrink-0 rounded bg-ai/10 py-0.5 text-center text-[11px] font-semibold text-ai">{label}</dt>
          <dd className="min-w-0 text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
