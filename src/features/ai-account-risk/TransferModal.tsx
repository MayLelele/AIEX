import { useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Lock, X } from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { cn, formatUsd } from '@/shared/lib/cn';

interface TransferModalProps {
  subAccountId: string;
  onClose: () => void;
}

export function TransferModal({ subAccountId, onClose }: TransferModalProps) {
  const mainAccountBalance = useAiProStore((s) => s.mainAccountBalance);
  const subAccounts = useAiProStore((s) => s.subAccounts);
  const transferFunds = useAiProStore((s) => s.transferFunds);

  const sub = subAccounts.find((a) => a.id === subAccountId);
  const [direction, setDirection] = useState<'MAIN_TO_SUB' | 'SUB_TO_MAIN'>('MAIN_TO_SUB');
  const [amount, setAmount] = useState('1000');
  const [error, setError] = useState<string | null>(null);

  if (!sub) return null;

  const freeSub = Math.max(0, sub.balanceUsd - sub.allocatedUsd);
  const maxAvailable = direction === 'MAIN_TO_SUB' ? mainAccountBalance : freeSub;

  function handleConfirm() {
    setError(null);
    const res = transferFunds(direction, subAccountId, Number(amount));
    if (!res.ok) {
      setError(res.error ?? '划转失败');
      return;
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-buy" />
            <h3 className="text-sm font-semibold text-foreground">手动资金划转（主账户 ↔ AI 子账户）</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-4 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDirection('MAIN_TO_SUB')}
              className={cn(
                'rounded-lg border px-3 py-2 font-medium transition-colors cursor-pointer',
                direction === 'MAIN_TO_SUB'
                  ? 'border-buy bg-buy/10 text-buy'
                  : 'border-border bg-muted text-muted-foreground'
              )}
            >
              主账户 → AI 子账户
            </button>
            <button
              type="button"
              onClick={() => setDirection('SUB_TO_MAIN')}
              className={cn(
                'rounded-lg border px-3 py-2 font-medium transition-colors cursor-pointer',
                direction === 'SUB_TO_MAIN'
                  ? 'border-ai bg-ai/10 text-ai'
                  : 'border-border bg-muted text-muted-foreground'
              )}
            >
              AI 子账户 → 主账户
            </button>
          </div>

          <div className="rounded-lg bg-muted/60 p-3 font-tabular">
            <div className="flex justify-between">
              <span className="text-muted-foreground">目标子账户</span>
              <span className="font-medium text-foreground">{sub.name}</span>
            </div>
            <div className="mt-1.5 flex justify-between">
              <span className="text-muted-foreground">当前可划转上限</span>
              <span className="font-semibold text-foreground">{formatUsd(maxAvailable)} USDT</span>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-muted-foreground">划转金额 (USDT)</label>
              <button
                type="button"
                onClick={() => setAmount(String(Math.floor(maxAvailable)))}
                className="text-[11px] text-ai hover:underline cursor-pointer"
              >
                全部可划转
              </button>
            </div>
            <input
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-input bg-muted px-3 py-2 text-sm text-foreground font-tabular"
            />
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-[11px] text-muted-foreground">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-buy" />
            <span>
              安全隔离保障：资金划转仅支持用户本人手动操作。AI 策略既无法自行从主账户调拨本金，也永久禁止向任何外部地址提现。
            </span>
          </div>

          {error && (
            <div className="flex items-center gap-1.5 rounded-lg border border-sell/40 bg-sell/10 px-3 py-2 text-xs text-sell">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border bg-card px-3.5 py-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            确认手动划转
          </button>
        </div>
      </div>
    </div>
  );
}
