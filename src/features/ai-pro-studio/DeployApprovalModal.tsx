import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
  Rocket,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import type { AiStrategy, DeployMode } from '@/shared/ai-pro/types';
import { useLayoutStore } from '@/shared/layout/layoutStore';
import { cn, formatUsd } from '@/shared/lib/cn';

interface DeployApprovalModalProps {
  strategy: AiStrategy;
  initialMode: DeployMode;
  onClose: () => void;
  onDeployed: () => void;
}

export function DeployApprovalModal({
  strategy,
  initialMode,
  onClose,
  onDeployed,
}: DeployApprovalModalProps) {
  const subAccounts = useAiProStore((s) => s.subAccounts);
  const guardrails = useAiProStore((s) => s.guardrails);
  const deployStrategy = useAiProStore((s) => s.deployStrategy);
  const createSubAccount = useAiProStore((s) => s.createSubAccount);
  const setActivePage = useLayoutStore((s) => s.setActivePage);

  const execNode = strategy.nodes.find((n) => n.id === 'node-exec');
  const exitNode = strategy.nodes.find((n) => n.id === 'node-exit');
  const filterNode = strategy.nodes.find((n) => n.id === 'node-ai-filter');

  const [mode, setMode] = useState<DeployMode>(initialMode);
  const [subAccountId, setSubAccountId] = useState(subAccounts[0]?.id ?? '');
  const [budgetUsd, setBudgetUsd] = useState(
    Number(execNode?.params.find((p) => p.key === 'budgetUsd')?.value ?? 2000)
  );
  const [maxLeverage, setMaxLeverage] = useState(
    Number(execNode?.params.find((p) => p.key === 'leverage')?.value ?? 10)
  );
  const [stopLossPct, setStopLossPct] = useState(
    Number(exitNode?.params.find((p) => p.key === 'stopLossPct')?.value ?? 2.0)
  );
  const [maxDailyLossUsd, setMaxDailyLossUsd] = useState(
    Number(filterNode?.params.find((p) => p.key === 'maxDailyLossUsd')?.value ?? 600)
  );

  const [futuresSecondConfirm, setFuturesSecondConfirm] = useState(
    strategy.marketType !== 'USDS_M_FUTURES'
  );
  const [explicitApproved, setExplicitApproved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [creatingSub, setCreatingSub] = useState(false);

  const selectedSub = subAccounts.find((a) => a.id === subAccountId);
  const isFutures = strategy.marketType === 'USDS_M_FUTURES';

  function handleQuickCreateSub() {
    const res = createSubAccount(
      newSubName.trim() || `AI 策略子账户 #0${subAccounts.length + 1}`,
      isFutures
    );
    if (res.ok && res.id) {
      setSubAccountId(res.id);
      setNewSubName('');
      setCreatingSub(false);
    } else if (res.error) {
      setError(res.error);
    }
  }

  function handleSubmit() {
    setError(null);
    if (isFutures && !futuresSecondConfirm) {
      setError('合约交易属于高风险操作，请先勾选合约权限二次确认');
      return;
    }
    if (!explicitApproved) {
      setError('请先勾选显式风险告知与人工审批确认');
      return;
    }
    const res = deployStrategy({
      strategyId: strategy.id,
      mode,
      subAccountId,
      budgetUsd,
      maxLeverage,
      stopLossPct,
      maxDailyLossUsd,
    });
    if (!res.ok) {
      setError(res.error ?? '部署失败');
      return;
    }
    onDeployed();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Rocket className="h-4 w-4 text-ai" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                策略部署人工审批 · {strategy.name} ({strategy.version})
              </h3>
              <p className="text-[11px] text-muted-foreground">
                安全规则：模拟盘与实盘独立运行，实盘需单独显式审批与子账户隔离
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* 1. 模式切换 */}
          <div>
            <div className="mb-1.5 font-medium text-foreground">1. 选择运行模式</div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMode('PAPER')}
                className={cn(
                  'rounded-lg border p-3 text-left transition-colors cursor-pointer',
                  mode === 'PAPER'
                    ? 'border-ai bg-ai/10 text-foreground'
                    : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                )}
              >
                <div className="font-semibold">模拟交易 (Paper Trading)</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  使用虚拟资金验证实时行情表现，零本金风险
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode('LIVE')}
                className={cn(
                  'rounded-lg border p-3 text-left transition-colors cursor-pointer',
                  mode === 'LIVE'
                    ? 'border-warning bg-warning/10 text-foreground'
                    : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                )}
              >
                <div className="font-semibold text-warning">实盘交易 (Live Sub-Account)</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  在专属 AI 策略子账户独立运行，与主账户完全物理隔离
                </div>
              </button>
            </div>
          </div>

          {/* 2. 专属 AI 策略子账户 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-medium text-foreground">2. 绑定专属 AI 策略子账户</span>
              <button
                type="button"
                onClick={() => setCreatingSub((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-ai hover:underline cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                新建独立子账户
              </button>
            </div>

            {creatingSub && (
              <div className="mb-2 flex gap-2">
                <input
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  placeholder="输入子账户名称，如 AI 子账户 #03"
                  className="flex-1 rounded-lg border border-input bg-muted px-2.5 py-1.5 text-xs text-foreground"
                />
                <button
                  type="button"
                  onClick={handleQuickCreateSub}
                  className="rounded-lg bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent cursor-pointer"
                >
                  创建
                </button>
              </div>
            )}

            <select
              value={subAccountId}
              onChange={(e) => setSubAccountId(e.target.value)}
              className="w-full rounded-lg border border-input bg-muted px-3 py-2 text-xs text-foreground"
            >
              {subAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} · 余额 {formatUsd(acc.balanceUsd)} USDT
                </option>
              ))}
            </select>

            {selectedSub && (
              <div className="mt-1.5 flex items-center justify-between rounded-md bg-muted/60 px-2.5 py-1.5 text-[11px]">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <Lock className="h-3 w-3 text-buy" />
                  主账户隔离 · AI 禁止外部提现 · 仅支持手动划转
                </span>
                {mode === 'LIVE' && selectedSub.balanceUsd < budgetUsd && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      setActivePage('accounts');
                    }}
                    className="inline-flex items-center gap-1 font-medium text-warning hover:underline cursor-pointer"
                  >
                    <Wallet className="h-3 w-3" />
                    余额不足，去划转
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 3. 预算与硬风控边界 */}
          <div>
            <div className="mb-1.5 font-medium text-foreground">
              3. 审阅预算与硬风控护栏（全局上限：单笔 ≤ {guardrails.maxSingleOrderUsd} U / 杠杆 ≤ {guardrails.maxLeverage}x）
            </div>
            <div className="grid grid-cols-2 gap-2.5 font-tabular">
              <label className="rounded-lg border border-border bg-muted/40 p-2.5">
                <span className="text-[11px] text-muted-foreground">策略预算 (USDT)</span>
                <input
                  type="number"
                  value={budgetUsd}
                  onChange={(e) => setBudgetUsd(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
                />
              </label>
              <label className="rounded-lg border border-border bg-muted/40 p-2.5">
                <span className="text-[11px] text-muted-foreground">最大杠杆 (x)</span>
                <input
                  type="number"
                  min={1}
                  max={guardrails.maxLeverage}
                  disabled={!isFutures}
                  value={isFutures ? maxLeverage : 1}
                  onChange={(e) => setMaxLeverage(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground disabled:opacity-50"
                />
              </label>
              <label className="rounded-lg border border-border bg-muted/40 p-2.5">
                <span className="text-[11px] text-muted-foreground">单笔硬止损 (%)</span>
                <input
                  type="number"
                  step={0.1}
                  value={stopLossPct}
                  onChange={(e) => setStopLossPct(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
                />
              </label>
              <label className="rounded-lg border border-border bg-muted/40 p-2.5">
                <span className="text-[11px] text-muted-foreground">单日亏损熔断 (USDT)</span>
                <input
                  type="number"
                  step={50}
                  value={maxDailyLossUsd}
                  onChange={(e) => setMaxDailyLossUsd(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
                />
              </label>
            </div>
          </div>

          {/* 4. 二次确认与风险告知 */}
          <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
            {isFutures && (
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={futuresSecondConfirm}
                  onChange={(e) => setFuturesSecondConfirm(e.target.checked)}
                  className="mt-0.5 accent-warning"
                />
                <span className="text-[11px] text-warning">
                  【合约高风险二次确认】我已知晓 USDS-M 永续合约及杠杆交易存在强制平仓风险，授权该策略仅在所选子账户预算内执行。
                </span>
              </label>
            )}
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={explicitApproved}
                onChange={(e) => setExplicitApproved(e.target.checked)}
                className="mt-0.5 accent-buy"
              />
              <span className="text-[11px] text-muted-foreground">
                我已审阅策略画布逻辑、Python 代码与风控上限。我理解自动化测试不保证盈利，且实盘部署后与模拟盘独立运行；随时可暂停（保留仓位）或停用（自动平仓撤单）。
              </span>
            </label>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-sell/40 bg-sell/10 px-3 py-2 text-xs text-sell">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* 底部按钮 */}
        <div className="flex items-center justify-between border-t border-border bg-muted/30 px-5 py-3">
          <div className="flex items-center gap-1.5 text-[11px] text-buy">
            <ShieldCheck className="h-3.5 w-3.5" />
            代码检查：{strategy.codeCheckStatus === 'PASSED' ? '已通过' : '未通过'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border bg-card px-3.5 py-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer',
                mode === 'LIVE'
                  ? 'bg-warning text-warning-foreground'
                  : 'bg-buy text-buy-foreground'
              )}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {mode === 'LIVE' ? '确认批准并部署实盘' : '批准并启动模拟盘'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
