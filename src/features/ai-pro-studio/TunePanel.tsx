import { useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import type { AiStrategy } from '@/shared/ai-pro/types';
import { cn } from '@/shared/lib/cn';
import { fetchCustomBars } from './strategyBacktest';
import { toPatches, tuneStrategy, type TuneParams, type TuneResult, type TuneScore } from './strategyOptimizer';
import { btnSecondary, Section } from './studioUi';

const pct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
const describe = (p: TuneParams) => `EMA ${p.fast}/${p.slow} · 止损 ${p.stopLoss}% · 止盈 ${p.takeProfit}%`;

export function TunePanel({
  strategy,
  days,
  capital,
  feePct,
  onApplied,
}: {
  strategy: AiStrategy;
  days: number;
  capital: number;
  feePct: number;
  onApplied: () => void;
}) {
  const applyNodeParams = useAiProStore((s) => s.applyNodeParams);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TuneResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [strategy.id, strategy.version, days, capital, feePct]);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const { bars, real } = await fetchCustomBars(strategy.symbol, strategy.interval, days);
      if (!real) setError('没有取到币安真实历史，暂不给出建议，请稍后重试。');
      else if (bars.length < 600) setError('样本太少，结论不可靠。请选择更长的回测范围后重试。');
      else setResult(tuneStrategy(strategy, bars, capital, feePct));
    } finally {
      setBusy(false);
    }
  }

  function apply(params: TuneParams) {
    applyNodeParams(strategy.id, toPatches(params));
    onApplied();
  }

  return (
    <Section
      title="参数调优建议"
      extra={result && `已比较 ${result.tried} 组 · 以下为最近 ${result.checkBars} 根 K 线的验证结果`}
    >
      {!result ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
            用前 70% 历史挑选参数，再用后 30% 验证。只给建议，由你决定是否采用。
          </p>
          <button type="button" onClick={() => void run()} disabled={busy} className={cn(btnSecondary, 'border-ai/40 text-ai')}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {busy ? '比较中...' : '生成调优建议'}
          </button>
          {error && <p role="alert" className="w-full text-xs text-warning">{error}</p>}
        </div>
      ) : (
        <>
          <div className="grid gap-3 @2xl/studio:grid-cols-3">
            <Option title="当前参数" params={result.current.params} score={result.current.check} />
            {result.options.map((o) => (
              <Option
                key={o.id}
                title={o.id === 'STEADY' ? '回撤更小' : '收益优先'}
                params={o.params}
                score={o.check}
                base={result.current.check}
                onApply={() => apply(o.params)}
              />
            ))}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            {result.options.length === 0
              ? '没有找到优于当前参数的组合，建议保持不变。'
              : '采用后会生成新版本并重新回测，正在运行的实例不受影响。历史表现不代表未来收益。'}
          </p>
        </>
      )}
    </Section>
  );
}

function Option({
  title,
  params,
  score,
  base,
  onApply,
}: {
  title: string;
  params: TuneParams;
  score: TuneScore;
  base?: TuneScore;
  onApply?: () => void;
}) {
  const worse = base && score.returnPct <= base.returnPct && score.drawdownPct >= base.drawdownPct;
  const fewTrades = score.trades < 10;
  return (
    <div className={cn('flex min-w-0 flex-col rounded-xl border p-4 font-tabular', onApply && !worse && !fewTrades ? 'border-ai/40 bg-ai/5' : 'border-border')}>
      <p className="text-xs font-semibold text-foreground">{title}</p>
      <p className={cn('mt-2 text-xl font-semibold tracking-tight', score.returnPct >= 0 ? 'text-buy' : 'text-sell')}>
        {pct(score.returnPct)}
      </p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        最大回撤 {score.drawdownPct.toFixed(2)}% · {score.trades} 笔
      </p>
      <p className="mb-3 mt-3 text-[11px] text-foreground">{describe(params)}</p>
      {onApply && (
        <div className="mt-auto">
          {!worse && fewTrades && (
            <p className="mb-2 text-[11px] text-warning">验证段仅 {score.trades} 笔，样本少，建议拉长范围再看</p>
          )}
          {worse && <p className="mb-2 text-[11px] text-warning">验证段不如当前参数，不建议采用</p>}
          <button type="button" onClick={onApply} className={cn(btnSecondary, 'w-full')}>
            采用并重新回测
          </button>
        </div>
      )}
    </div>
  );
}
