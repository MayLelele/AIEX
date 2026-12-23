import { useState } from 'react';
import { Copy } from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { HUB_TEMPLATES } from '@/shared/ai-pro/strategyCompiler';
import type { StrategyCategory } from '@/shared/ai-pro/types';
import { cn } from '@/shared/lib/cn';
import { TemplateStats } from './TemplateStats';
import {
  btnGhost,
  btnSecondary,
  Segmented,
  StepBar,
} from './studioUi';

const CATEGORY_TABS: Array<{ id: 'ALL' | StrategyCategory; label: string }> = [
  { id: 'ALL', label: '全部' },
  { id: 'TRADING', label: '交易策略' },
  { id: 'OPPORTUNITY', label: '机会发现' },
  { id: 'INSIGHT', label: '市场洞察' },
];

export function StrategyHubView({ onOpenStudio }: { onOpenStudio: () => void }) {
  const cloneFromHub = useAiProStore((s) => s.cloneFromHub);
  const [cat, setCat] = useState<'ALL' | StrategyCategory>('ALL');

  const items = cat === 'ALL' ? HUB_TEMPLATES : HUB_TEMPLATES.filter((t) => t.category === cat);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StepBar
        actions={<Segmented label="策略分类" value={cat} onChange={setCat} options={CATEGORY_TABS} />}
      >
        <span className="text-[11px] text-muted-foreground">
          复制后即成为你的独立副本，原策略后续更新不影响你的策略。
        </span>
      </StepBar>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid gap-3 @2xl/studio:grid-cols-2 @5xl/studio:grid-cols-3">
          {items.map((tpl) => (
            <article
              key={tpl.id}
              className="flex min-w-0 flex-col rounded-xl border border-border transition-colors hover:border-ring"
            >
              <div className="flex-1 px-4 pt-3.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate">{tpl.tag}</span>
                  <span className="shrink-0 font-tabular">
                    {tpl.symbol.replace('USDT', '')} · {tpl.interval}
                  </span>
                </div>
                <h3 className="mt-1.5 text-sm font-semibold text-foreground">{tpl.name}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{tpl.summary}</p>
              </div>

              <TemplateStats template={tpl} />

              <div className="flex items-center gap-2 border-t border-border/60 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    cloneFromHub(tpl, 'CUSTOMIZE');
                    onOpenStudio();
                  }}
                  className={cn(btnGhost, 'flex-1')}
                >
                  了解 / 调整
                </button>
                <button
                  type="button"
                  onClick={() => {
                    cloneFromHub(tpl, 'COPY');
                    onOpenStudio();
                  }}
                  className={cn(btnSecondary, 'flex-1')}
                >
                  <Copy className="h-3.5 w-3.5" />
                  使用此策略
                </button>
              </div>
            </article>
          ))}
        </div>

        <p className="mt-4 text-[11px] text-muted-foreground">
          收益由币安近 90 日真实 K 线按策略规则计算，单边费率 0.05%，未计滑点与资金费。历史表现不代表未来收益。
        </p>
      </div>
    </div>
  );
}
