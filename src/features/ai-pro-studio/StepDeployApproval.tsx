import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  Play,
  Plus,
  Rocket,
  Wallet,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { paperRuleFor } from '@/shared/ai-pro/paperSignal';
import type { AiStrategy, DeployMode } from '@/shared/ai-pro/types';
import { openDesk } from '@/shared/layout/deskNavigation';
import { cn, formatUsd } from '@/shared/lib/cn';
import type { StrategyExecutionType } from './StepCreateStrategy';
import {
  btnGhost,
  btnPrimary,
  btnSecondary,
  choiceClass,
  Field,
  fieldClass,
  Rows,
  Section,
  Segmented,
  splitAsideClass,
  splitClass,
  splitMainClass,
  StepBar,
} from './studioUi';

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

  // budgetUsd 是名义仓位，与执行引擎一致；保证金 = 名义仓位 / 杠杆
  const estMargin = isFutures && maxLeverage > 0 ? budgetUsd / maxLeverage : budgetUsd;
  const estMaxSingleLossUsd = (budgetUsd * stopLossPct) / 100;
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
      maxEntries: executionType === 'ONE_SHOT' ? 1 : undefined,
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
    <div className="flex min-h-0 flex-1 flex-col">
      <StepBar
        actions={
          <button type="button" onClick={onBackToBacktest} className={btnGhost}>
            <ArrowLeft className="h-3.5 w-3.5" />
            上一步
          </button>
        }
      />

      <div className={splitClass}>
        <div className={splitMainClass}>
          <Section title="运行模式" extra="建议先运行模拟盘观察 24–72 小时">
            <div className="grid gap-2 @xl/studio:grid-cols-2">
              {(
                [
                  {
                    id: 'PAPER',
                    title: '模拟盘',
                    badge: '推荐',
                    desc: '接入实时行情与本地虚拟撮合，零真实资金风险，随时暂停或停用。',
                    Icon: Play,
                  },
                  {
                    id: 'LIVE',
                    title: '实盘账户',
                    badge: '预览未接入',
                    desc: '真实资金在独立隔离子账户中执行；当前演示版未连接真钱撮合通道。',
                    Icon: Rocket,
                  },
                ] as const
              ).map(({ id, title, badge, desc, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  onClick={() => {
                    setMode(id);
                    setError(null);
                  }}
                  className={cn(choiceClass(mode === id), 'px-3 py-2.5')}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Icon className={cn('h-3.5 w-3.5', mode === id ? 'text-ai' : 'text-muted-foreground')} />
                      {title}
                    </span>
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[10px] font-medium',
                        id === 'PAPER' ? 'bg-ai/15 text-ai' : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {badge}
                    </span>
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{desc}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section
            title="执行账户"
            extra={
              <span className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => openDesk('riskCenter')}
                  className="inline-flex items-center gap-1 transition-colors hover:text-foreground cursor-pointer"
                >
                  <Wallet className="h-3 w-3" />
                  管理账户与划转
                </button>
                <button
                  type="button"
                  onClick={() => setCreatingSub((v) => !v)}
                  className="inline-flex items-center gap-1 text-ai hover:underline cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  新建子账户
                </button>
              </span>
            }
          >
            {creatingSub && (
              <div className="mb-2 flex gap-2">
                <input
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  aria-label="子账户名称"
                  placeholder="输入子账户名称，如 AI 趋势子账户 #03"
                  className={fieldClass}
                />
                <button type="button" onClick={handleQuickCreateSub} className={cn(btnSecondary, 'h-8')}>
                  创建
                </button>
              </div>
            )}

            <select
              aria-label="执行账户"
              value={subAccountId}
              onChange={(e) => {
                setSubAccountId(e.target.value);
                setExplicitApproved(false);
              }}
              className={fieldClass}
            >
              {subAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} · 可用余额 {formatUsd(acc.balanceUsd)} USDT
                </option>
              ))}
            </select>

            {selectedSub && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Lock className="h-3 w-3 shrink-0 text-buy" />
                独立资金隔离 · 禁止外部提现 · 当前运行 {subRunningCount} 个策略
              </p>
            )}
          </Section>

          <Section
            title="资金与执行参数"
            extra={
              <span className="font-tabular">
                全局上限：单笔 ≤ {guardrails.maxSingleOrderUsd} U / 杠杆 ≤ {guardrails.maxLeverage}x
              </span>
            }
          >
            <div className="grid gap-x-4 gap-y-3 @md/studio:grid-cols-2">
              <Field
                label="每次开仓金额 (USDT，含杠杆)"
                extra={
                  <span className="flex gap-0.5 font-tabular">
                    {[0.1, 0.25, 0.5].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => applyBalanceRatio(r)}
                        className="rounded px-1.5 py-0.5 text-[10px] transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        {r * 100}%
                      </button>
                    ))}
                  </span>
                }
              >
                <input
                  type="number"
                  aria-label="每次开仓金额"
                  min={10}
                  step={50}
                  value={budgetUsd}
                  onChange={(e) => {
                    setBudgetUsd(Number(e.target.value));
                    setExplicitApproved(false);
                  }}
                  className={fieldClass}
                />
              </Field>

              <Field
                label="杠杆倍数"
                extra={
                  <span className="flex gap-0.5">
                    {(['ISOLATED', 'CROSS'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={marginMode === m}
                        onClick={() => setMarginMode(m)}
                        className="rounded px-1.5 py-0.5 text-[10px] transition-colors hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground cursor-pointer"
                      >
                        {m === 'ISOLATED' ? '逐仓' : '全仓'}
                      </button>
                    ))}
                  </span>
                }
              >
                <input
                  type="number"
                  aria-label="杠杆倍数"
                  min={1}
                  max={guardrails.maxLeverage}
                  disabled={!isFutures}
                  value={isFutures ? maxLeverage : 1}
                  onChange={(e) => {
                    setMaxLeverage(Number(e.target.value));
                    setExplicitApproved(false);
                  }}
                  className={fieldClass}
                />
              </Field>

              <Field label="单笔硬止损 (%)">
                <input
                  type="number"
                  aria-label="单笔硬止损"
                  min={0.1}
                  step={0.1}
                  value={stopLossPct}
                  onChange={(e) => {
                    setStopLossPct(Number(e.target.value));
                    setExplicitApproved(false);
                  }}
                  className={fieldClass}
                />
              </Field>

              {executionType === 'CONTINUOUS' ? (
                <>
                  <Field label="单日最大亏损熔断 (USDT)">
                    <input
                      type="number"
                      aria-label="单日最大亏损熔断"
                      min={50}
                      step={50}
                      value={maxDailyLossUsd}
                      onChange={(e) => {
                        setMaxDailyLossUsd(Number(e.target.value));
                        setExplicitApproved(false);
                      }}
                      className={fieldClass}
                    />
                  </Field>
                  <div className="col-span-full">
                    <Field label="连续运行授权周期（到期自动暂停并保留当前持仓）">
                      <Segmented
                        label="连续运行授权周期"
                        className="flex w-full"
                        value={durationHours}
                        onChange={(h) => {
                          setDurationHours(h);
                          setExplicitApproved(false);
                        }}
                        options={[
                          { id: 1, label: '1 小时' },
                          { id: 8, label: '8 小时' },
                          { id: 24, label: '24 小时' },
                        ]}
                      />
                    </Field>
                  </div>
                </>
              ) : (
                <Field label="单笔信号有效期">
                  <select
                    aria-label="单笔信号有效期"
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                    className={fieldClass}
                  >
                    <option value={1}>1 小时内触发有效</option>
                    <option value={8}>8 小时内触发有效</option>
                    <option value={24}>24 小时内触发有效</option>
                  </select>
                </Field>
              )}
            </div>
          </Section>
        </div>

        {/* 核对与批准 */}
        <aside className={splitAsideClass}>
          <Section title="运行前核对">
            <Rows
              items={[
                { label: '执行类型', value: executionType === 'ONE_SHOT' ? '单笔交易' : '连续交易' },
                { label: '标的与周期', value: `${strategy.symbol} · ${strategy.interval}` },
                {
                  label: '运行模式',
                  value: mode === 'PAPER' ? '模拟盘' : '实盘',
                  tone: mode === 'LIVE' ? 'text-warning' : undefined,
                },
                { label: '每次开仓金额', value: `${formatUsd(budgetUsd)} U` },
                { label: '占用保证金约', value: `${formatUsd(estMargin)} U` },
                { label: '止损预估亏损', value: `-${formatUsd(estMaxSingleLossUsd)} U`, tone: 'text-sell' },
              ]}
            />
          </Section>

          <Section title="历史回测">
            {metrics ? (
              <Rows
                items={[
                  {
                    label: '净收益',
                    value: `${metrics.netReturnPct >= 0 ? '+' : ''}${metrics.netReturnPct.toFixed(1)}%`,
                    tone: metrics.netReturnPct >= 0 ? 'text-buy' : 'text-sell',
                  },
                  { label: '胜率', value: `${metrics.winRatePct.toFixed(0)}%` },
                  { label: '最大回撤', value: `-${metrics.maxDrawdownPct.toFixed(1)}%`, tone: 'text-sell' },
                ]}
              />
            ) : (
              <p className="flex items-start gap-1.5 text-[11px] text-warning">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                当前版本尚未运行历史回测，建议先返回第 3 步评估最大回撤与胜率。
              </p>
            )}
          </Section>

          <Section title="人工批准">
            <div className="space-y-2.5 text-[11px]">
              {isFutures && (
                <label className="flex cursor-pointer items-start gap-2 text-warning">
                  <input
                    type="checkbox"
                    checked={futuresSecondConfirm}
                    onChange={(e) => setFuturesSecondConfirm(e.target.checked)}
                    className="mt-0.5 accent-warning"
                  />
                  我已知晓合约与杠杆强平风险，仅在所选子账户预算内执行。
                </label>
              )}
              <label className="flex cursor-pointer items-start gap-2 text-muted-foreground">
                <input
                  type="checkbox"
                  checked={explicitApproved}
                  onChange={(e) => setExplicitApproved(e.target.checked)}
                  className="mt-0.5 accent-buy"
                />
                我已核对策略参数、账户与资金配置，确认启动运行（暂停保留持仓，停用自动平仓撤单）。
              </label>
            </div>

            {error && (
              <div role="alert" className="mt-3 flex items-start gap-1.5 rounded-md bg-sell/10 p-2.5 text-[11px] text-sell">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!rule || mode === 'LIVE'}
              onClick={handleSubmit}
              className={cn(btnPrimary, 'mt-4 h-8 w-full')}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {mode === 'LIVE' ? '实盘通道未接入' : '批准并启动模拟盘'}
            </button>
            {!rule && mode === 'PAPER' && (
              <p className="mt-2 text-[11px] text-warning">当前策略不符合支持的合约模拟规则，请返回画布调整。</p>
            )}
          </Section>
        </aside>
      </div>
    </div>
  );
}
