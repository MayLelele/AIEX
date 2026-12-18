import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Play,
  Plus,
  Rocket,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { paperRuleFor } from '@/shared/ai-pro/paperSignal';
import type { AiStrategy, DeployMode } from '@/shared/ai-pro/types';
import { useLayoutStore } from '@/shared/layout/layoutStore';
import { cn, formatUsd } from '@/shared/lib/cn';
import type { StrategyExecutionType } from './StepCreateStrategy';

interface StepDeployApprovalProps {
  strategy: AiStrategy;
  executionType: StrategyExecutionType;
  onBackToBacktest: () => void;
  onDeployed: () => void;
}

export function StepDeployApproval({
  strategy,
  executionType,
  onBackToBacktest,
  onDeployed,
}: StepDeployApprovalProps) {
  const subAccounts = useAiProStore((s) => s.subAccounts);
  const guardrails = useAiProStore((s) => s.guardrails);
  const deployments = useAiProStore((s) => s.deployments);
  const deployStrategy = useAiProStore((s) => s.deployStrategy);
  const createSubAccount = useAiProStore((s) => s.createSubAccount);
  const setActivePage = useLayoutStore((s) => s.setActivePage);

  const execNode = strategy.nodes.find((n) => n.id === 'node-exec');
  const exitNode = strategy.nodes.find((n) => n.id === 'node-exit');
  const filterNode = strategy.nodes.find((n) => n.id === 'node-ai-filter');

  const [mode, setMode] = useState<DeployMode>('PAPER');
  const [marginMode, setMarginMode] = useState<'ISOLATED' | 'CROSS'>('ISOLATED');
  const [durationHours, setDurationHours] = useState(executionType === 'ONE_SHOT' ? 24 : 8);
  const [subAccountId, setSubAccountId] = useState(subAccounts[0]?.id ?? '');
  const [budgetUsd, setBudgetUsd] = useState(
    Number(execNode?.params.find((p) => p.key === 'budgetUsd')?.value ?? 1500)
  );
  const [maxLeverage, setMaxLeverage] = useState(
    Number(execNode?.params.find((p) => p.key === 'leverage')?.value ?? 5)
  );
  const [stopLossPct, setStopLossPct] = useState(
    Number(exitNode?.params.find((p) => p.key === 'stopLossPct')?.value ?? 2.0)
  );
  const [maxDailyLossUsd, setMaxDailyLossUsd] = useState(
    Number(filterNode?.params.find((p) => p.key === 'maxDailyLossUsd')?.value ?? 600)
  );

  const isFutures = strategy.marketType === 'USDS_M_FUTURES';
  const [futuresSecondConfirm, setFuturesSecondConfirm] = useState(!isFutures);
  const [explicitApproved, setExplicitApproved] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [creatingSub, setCreatingSub] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitted = useRef(false);

  const selectedSub = subAccounts.find((a) => a.id === subAccountId);
  const rule = paperRuleFor(strategy);
  const metrics = strategy.backtestMetrics;

  const estNotional = budgetUsd * (isFutures ? maxLeverage : 1);
  const estMaxSingleLossUsd = (estNotional * stopLossPct) / 100;
  const subRunningCount = deployments.filter(
    (d) => d.subAccountId === subAccountId && d.status !== 'DEACTIVATED'
  ).length;

  function handleQuickCreateSub() {
    const res = createSubAccount(
      newSubName.trim() || `AI 策略子账户 #0${subAccounts.length + 1}`,
      isFutures
    );
    if (res.ok && res.id) {
      setSubAccountId(res.id);
      setExplicitApproved(false);
      setNewSubName('');
      setCreatingSub(false);
    } else if (res.error) {
      setError(res.error);
    }
  }

  function applyBalanceRatio(ratio: number) {
    if (!selectedSub) return;
    const val = Math.max(50, Math.floor((selectedSub.balanceUsd * ratio) / 10) * 10);
    setBudgetUsd(Math.min(val, guardrails.maxSingleOrderUsd));
    setExplicitApproved(false);
  }

  function handleSubmit() {
    if (submitted.current) return;
    setError(null);
    if (mode === 'LIVE') {
      setError('当前预览环境未连接真实交易所实盘通道，请先选择「模拟盘」启动验证。');
      return;
    }
    if (isFutures && !futuresSecondConfirm) {
      setError('合约交易属于高风险操作，请先勾选合约权限二次确认');
      return;
    }
    if (!explicitApproved) {
      setError('请先勾选显式风险告知与人工审批确认');
      return;
    }
    submitted.current = true;
    const res = deployStrategy({
      strategyId: strategy.id,
      approvedVersion: strategy.version,
      durationHours,
      mode,
      subAccountId,
      budgetUsd,
      maxLeverage,
      stopLossPct,
      maxDailyLossUsd,
    });
    if (!res.ok) {
      submitted.current = false;
      setError(res.error ?? '部署失败');
      return;
    }
    onDeployed();
  }

  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-border bg-card">
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* 左侧：配置表单 */}
        <div className="space-y-5 overflow-y-auto p-5 text-xs">
          {/* 1. 运行模式 */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                1. 选择运行模式（模拟盘 / 实盘）
              </span>
              <span className="text-[11px] text-muted-foreground">
                建议先运行模拟盘观察 24–72 小时
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setMode('PAPER');
                  setError(null);
                }}
                className={cn(
                  'rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                  mode === 'PAPER'
                    ? 'border-buy bg-buy/10 ring-1 ring-buy/40'
                    : 'border-border bg-muted/30 hover:border-ring'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                    <Play className="h-3.5 w-3.5 text-buy" />
                    模拟盘 (Paper Trading)
                  </span>
                  <span className="rounded bg-buy/15 px-1.5 py-0.5 text-[10px] font-medium text-buy">
                    推荐
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  接入实时行情与本地虚拟撮合，零真实资金风险，随时暂停或停用。
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('LIVE');
                  setError(null);
                }}
                className={cn(
                  'rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                  mode === 'LIVE'
                    ? 'border-warning bg-warning/10 ring-1 ring-warning/40'
                    : 'border-border bg-muted/30 hover:border-ring'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-warning">
                    <Rocket className="h-3.5 w-3.5" />
                    实盘账户 (Live)
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    预览未接入
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  真实资金在独立隔离子账户中执行；当前演示版未连接真钱撮合通道。
                </p>
              </button>
            </div>
          </section>

          {/* 2. 选择执行账户 */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                2. 选择执行账户（物理隔离 AI 子账户）
              </span>
              <button
                type="button"
                onClick={() => setCreatingSub((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-ai hover:underline cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                新建子账户
              </button>
            </div>

            {creatingSub && (
              <div className="mb-2.5 flex gap-2">
                <input
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  placeholder="输入子账户名称，如 AI 趋势子账户 #03"
                  className="flex-1 rounded-lg border border-input bg-muted px-3 py-1.5 text-xs text-foreground"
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
              onChange={(e) => {
                setSubAccountId(e.target.value);
                setExplicitApproved(false);
              }}
              className="w-full rounded-lg border border-input bg-muted px-3 py-2 text-xs text-foreground font-tabular"
            >
              {subAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} · 可用余额 {formatUsd(acc.balanceUsd)} USDT
                </option>
              ))}
            </select>

            {selectedSub && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Lock className="h-3.5 w-3.5 text-buy" />
                  独立资金隔离 · 禁止外部提现 · 当前运行 {subRunningCount} 个策略
                </span>
                <button
                  type="button"
                  onClick={() => setActivePage('accounts')}
                  className="inline-flex items-center gap-1 font-medium text-ai hover:underline cursor-pointer"
                >
                  <Wallet className="h-3 w-3" />
                  管理账户与划转
                </button>
              </div>
            )}
          </section>

          {/* 3. 资金、杠杆与运行时长 */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                3. 配置资金与执行参数
              </span>
              <span className="text-[11px] text-muted-foreground font-tabular">
                全局上限：单笔 ≤ {guardrails.maxSingleOrderUsd} U / 杠杆 ≤ {guardrails.maxLeverage}x
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 font-tabular">
              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-muted-foreground">
                    {executionType === 'ONE_SHOT' ? '单笔投入资金 (USDT)' : '策略分配资金 (USDT)'}
                  </span>
                  <div className="flex gap-1">
                    {[0.1, 0.25, 0.5].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => applyBalanceRatio(r)}
                        className="rounded bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground ring-1 ring-border hover:text-foreground cursor-pointer"
                      >
                        {r * 100}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min={10}
                  step={50}
                  value={budgetUsd}
                  onChange={(e) => {
                    setBudgetUsd(Number(e.target.value));
                    setExplicitApproved(false);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
              </div>

              <div className="rounded-xl border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-muted-foreground">杠杆倍数 & 保证金模式</span>
                  <div className="flex rounded bg-card p-0.5 text-[10px] ring-1 ring-border">
                    {(['ISOLATED', 'CROSS'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMarginMode(m)}
                        className={cn(
                          'rounded px-1.5 py-0.5 cursor-pointer',
                          marginMode === m
                            ? 'bg-ai/15 font-medium text-ai'
                            : 'text-muted-foreground'
                        )}
                      >
                        {m === 'ISOLATED' ? '逐仓' : '全仓'}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={guardrails.maxLeverage}
                  disabled={!isFutures}
                  value={isFutures ? maxLeverage : 1}
                  onChange={(e) => {
                    setMaxLeverage(Number(e.target.value));
                    setExplicitApproved(false);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground disabled:opacity-50"
                />
              </div>

              <label className="rounded-xl border border-border bg-muted/30 p-3">
                <span className="text-[11px] text-muted-foreground">单笔硬止损 (%)</span>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={stopLossPct}
                  onChange={(e) => {
                    setStopLossPct(Number(e.target.value));
                    setExplicitApproved(false);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
                />
              </label>

              {executionType === 'CONTINUOUS' ? (
                <label className="rounded-xl border border-border bg-muted/30 p-3">
                  <span className="text-[11px] text-muted-foreground">单日最大亏损熔断 (USDT)</span>
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={maxDailyLossUsd}
                    onChange={(e) => {
                      setMaxDailyLossUsd(Number(e.target.value));
                      setExplicitApproved(false);
                    }}
                    className="mt-1.5 w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
                  />
                </label>
              ) : (
                <label className="rounded-xl border border-border bg-muted/30 p-3">
                  <span className="text-[11px] text-muted-foreground">单笔信号有效期</span>
                  <select
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-lg border border-input bg-card px-2.5 py-1.5 text-xs text-foreground"
                  >
                    <option value={1}>1 小时内触发有效</option>
                    <option value={8}>8 小时内触发有效</option>
                    <option value={24}>24 小时内触发有效</option>
                  </select>
                </label>
              )}
            </div>

            {executionType === 'CONTINUOUS' && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-muted/20 px-3.5 py-2.5">
                <span className="text-[11px] text-muted-foreground">
                  连续运行授权周期（到期自动暂停并保留当前持仓）
                </span>
                <select
                  value={durationHours}
                  onChange={(e) => {
                    setDurationHours(Number(e.target.value));
                    setExplicitApproved(false);
                  }}
                  className="rounded-lg border border-input bg-card px-2.5 py-1 text-xs text-foreground"
                >
                  <option value={1}>1 小时</option>
                  <option value={8}>8 小时</option>
                  <option value={24}>24 小时</option>
                  <option value={168}>7 天</option>
                </select>
              </div>
            )}
          </section>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-sell/40 bg-sell/10 px-3 py-2 text-xs text-sell">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* 右侧：Sticky 审批核对摘要卡 */}
        <aside className="flex flex-col justify-between border-t border-border bg-muted/20 p-4 text-xs lg:border-t-0 lg:border-l">
          <div className="space-y-3.5 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <span className="font-semibold text-foreground">运行前核对摘要</span>
              <span className="rounded bg-ai/15 px-1.5 py-0.5 text-[10px] font-medium text-ai font-tabular">
                {strategy.version}
              </span>
            </div>

            <div className="space-y-1.5 rounded-lg border border-border bg-card p-3 font-tabular">
              <div className="flex justify-between">
                <span className="text-muted-foreground">策略名称</span>
                <span className="max-w-[170px] truncate font-medium text-foreground">
                  {strategy.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">执行类型</span>
                <span className="font-medium text-foreground">
                  {executionType === 'ONE_SHOT' ? '单笔交易' : '连续交易'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">标的与周期</span>
                <span className="font-medium text-foreground">
                  {strategy.symbol} · {strategy.interval}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">运行模式</span>
                <span className={cn('font-semibold', mode === 'PAPER' ? 'text-buy' : 'text-warning')}>
                  {mode === 'PAPER' ? '模拟盘 (Paper)' : '实盘 (Live)'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 rounded-lg border border-border bg-card p-3 font-tabular">
              <div className="text-[11px] font-semibold text-foreground">资金与单笔风险预估</div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">分配保证金</span>
                <span className="font-medium text-foreground">{formatUsd(budgetUsd)} U</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">最大名义仓位</span>
                <span className="font-medium text-foreground">{formatUsd(estNotional)} U</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">触发止损预估最大亏损</span>
                <span className="font-semibold text-sell">
                  -{formatUsd(estMaxSingleLossUsd)} U
                </span>
              </div>
            </div>

            {/* 回测摘要背书 */}
            {metrics ? (
              <div className="rounded-lg border border-buy/30 bg-buy/5 p-3 font-tabular">
                <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-buy">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  已完成历史回测验证
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-[10px] text-muted-foreground">净收益</div>
                    <div className={cn('font-semibold', metrics.netReturnPct >= 0 ? 'text-buy' : 'text-sell')}>
                      {metrics.netReturnPct >= 0 ? '+' : ''}
                      {metrics.netReturnPct.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">胜率</div>
                    <div className="font-semibold text-foreground">
                      {metrics.winRatePct.toFixed(0)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">最大回撤</div>
                    <div className="font-semibold text-sell">
                      -{metrics.maxDrawdownPct.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-[11px] text-warning">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>当前版本尚未运行历史回测，建议先返回第 3 步评估最大回撤与胜率。</span>
              </div>
            )}

            {/* 显式勾选 */}
            <div className="space-y-2 rounded-lg border border-border bg-card p-3">
              {isFutures && (
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={futuresSecondConfirm}
                    onChange={(e) => setFuturesSecondConfirm(e.target.checked)}
                    className="mt-0.5 accent-warning"
                  />
                  <span className="text-[11px] text-warning">
                    我已知晓合约与杠杆强平风险，仅在所选子账户预算内执行。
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
                  我已核对策略参数、账户与资金配置，确认启动运行（暂停保留持仓，停用自动平仓撤单）。
                </span>
              </label>
            </div>
          </div>

          <div className="mt-3 space-y-2 border-t border-border pt-3">
            <button
              type="button"
              disabled={!rule || mode === 'LIVE'}
              onClick={handleSubmit}
              className={cn(
                'inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-45 cursor-pointer',
                mode === 'LIVE'
                  ? 'bg-warning text-warning-foreground'
                  : 'bg-buy text-buy-foreground'
              )}
            >
              <CheckCircle2 className="h-4 w-4" />
              {mode === 'LIVE' ? '实盘通道未接入' : '批准并启动模拟盘运行'}
            </button>
            <button
              type="button"
              onClick={onBackToBacktest}
              className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回第 3 步修改回测
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
