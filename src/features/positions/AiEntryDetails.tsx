import { useDialogDrag } from '@/shared/ui/useDialogDrag';
import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { formatPrice } from '@/shared/lib/cn';
import type { TradeRecord } from '@/shared/paper-engine/paperStore';

export function AiEntryDetails({
  record,
  onClose,
}: {
  record: TradeRecord;
  onClose: () => void;
}) {
  const dragHandle = useDialogDrag();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const decision = record.aiDecision;
  const isLong = record.action === 'OPEN_LONG';
  const quantity = record.size.toLocaleString('en-US', { maximumFractionDigits: 8 });
  const asset = record.symbol.replace(/USDT$/, '');
  const price = (value: number) => formatPrice(value, record.symbol);
  const stopDistance = record.stopLoss === undefined
    ? undefined
    : (record.price - record.stopLoss) * (isLong ? 1 : -1);
  const projectedLoss = stopDistance !== undefined && stopDistance > 0
    ? (record.size * stopDistance).toFixed(2)
    : undefined;

  return (
    <dialog
      data-draggable-dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={headingId}
      className="fixed inset-0 m-auto max-h-[min(85dvh,42rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-border bg-popover p-0 text-foreground backdrop:bg-background/75"
    >
      <header {...dragHandle} className="sticky top-0 flex items-start justify-between gap-4 border-b border-border bg-popover px-5 py-4">
        <div>
          <h2 id={headingId} className="text-sm font-semibold">AI 开仓依据</h2>
          <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground font-tabular">
            <span>{record.symbol}</span>
            <span>{isLong ? '开多' : '开空'}</span>
            <span>{quantity} {asset}</span>
            {record.leverage !== undefined && <span>{record.leverage}×</span>}
            <span>@ {price(record.price)} USDT</span>
          </p>
        </div>
        <button
          type="button"
          aria-label="关闭"
          onClick={() => dialog.current?.close()}
          className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </header>

      <div className="space-y-4 px-5 py-4 text-xs leading-relaxed">
        <section>
          <h3 className="mb-1 font-semibold">{isLong ? '为什么开多' : '为什么开空'}</h3>
          {decision ? (
            <>
              <p className="mb-1 flex flex-wrap gap-x-2 text-muted-foreground font-tabular">
                <span>{decision.planLabel}</span>
                <span>{`信号置信度 ${decision.confidence}%`}</span>
              </p>
              <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                {decision.directionEvidence.map((evidence, index) => <li key={index}>{evidence}</li>)}
              </ul>
            </>
          ) : (
            <div className="space-y-1 text-muted-foreground">
              {(record.note || record.triggerTitle) && <p>{record.note || record.triggerTitle}</p>}
              <p>这笔历史成交未保存完整的开仓依据。</p>
            </div>
          )}
        </section>

        <section className="border-t border-border pt-3">
          <h3 className="mb-1 font-semibold">数量怎么定</h3>
          <div className="space-y-1 text-muted-foreground font-tabular">
            {decision?.sizing.method === 'risk' && (
              <>
                <p>{`计划风险预算 ${decision.sizing.riskBudgetUsd} USDT，根据止损距离计算数量，并按币种精度取整。`}</p>
                {decision.sizing.marginCapped && <p>数量受到单笔保证金不超过可用余额 30% 的限制。</p>}
              </>
            )}
            {decision?.sizing.method === 'hedge' && <p>根据原持仓数量确定反向对冲规模。</p>}
            {projectedLoss !== undefined && <p>{`按实际成交价与初始止损价估算，价格亏损约 ${projectedLoss} USDT，未计手续费和滑点。`}</p>}
            {!decision && projectedLoss === undefined && <p>历史记录仅保存实际成交数量。</p>}
          </div>
        </section>

        <section className="border-t border-border pt-3">
          <h3 className="mb-1 font-semibold">{record.leverage === undefined ? '杠杆依据' : `为什么用 ${record.leverage} 倍杠杆`}</h3>
          <div className="space-y-1 text-muted-foreground font-tabular">
            {decision?.sizing.method === 'risk' && (
              <>
                <p>{decision.sizing.baseFromModel
                  ? `以 DeepSeek 建议的 ${decision.sizing.baseLeverage} 倍作为基准。`
                  : `根据止损距离和信号置信度得到 ${decision.sizing.baseLeverage} 倍基准。`}</p>
                <p>{`风险档调整至 ${decision.sizing.tierLeverage} 倍，再比较档位上限 ${decision.sizing.tierCap} 倍、止损安全上限 ${decision.sizing.stopCap} 倍和用户上限 ${decision.sizing.userCap} 倍，方案为 ${decision.plannedLeverage} 倍。`}</p>
              </>
            )}
            {decision?.sizing.method === 'hedge' && <p>{`对冲方案沿用原持仓的 ${decision.sizing.matchedLeverage} 倍杠杆。`}</p>}
            {decision && record.leverage !== undefined && decision.plannedLeverage !== record.leverage && (
              <p>{`执行时按自动交易杠杆上限调整为 ${record.leverage} 倍。`}</p>
            )}
            {!decision && <p>这笔历史成交未保存杠杆选择依据。</p>}
          </div>
        </section>

        <section className="border-t border-border pt-3">
          <h3 className="mb-2 font-semibold">止盈止损怎么设</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-tabular">
            <dt className="text-muted-foreground">初始止损</dt>
            <dd>{record.stopLoss !== undefined ? `${price(record.stopLoss)} USDT` : '未记录'}</dd>
            <dt className="text-muted-foreground">最终止盈</dt>
            <dd>{record.takeProfit !== undefined ? `${price(record.takeProfit)} USDT` : '未记录'}</dd>
            {record.partialTpPrice !== undefined && (
              <>
                <dt className="text-muted-foreground">分批止盈</dt>
                <dd>{`到 ${price(record.partialTpPrice)} USDT 先平 50%，剩余仓位止损移至保本价。`}</dd>
              </>
            )}
          </dl>
          {decision && (
            <div className="mt-2 space-y-1 text-muted-foreground font-tabular">
              <p>{`方案以 ${price(decision.plannedEntry)} USDT 为入场参考，按 ATR 波动基准 ${decision.atrSwingPct}% 的 ${decision.stopAtrMultiple} 倍设止损距离。最终止盈设在盈利方向的 ${decision.targetR} 倍止损距离。`}</p>
              <p>{decision.invalidation}</p>
            </div>
          )}
        </section>
      </div>
    </dialog>
  );
}
