import { useState } from 'react';
import {
  AlertOctagon,
  ArrowUpRight,
  Pause,
  Play,
  PowerOff,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Workflow,
  XCircle,
} from 'lucide-react';
import {
  closeDeploymentPositions,
  executeDeploymentSignal,
} from '@/shared/ai-pro/aiProExecution';
import { currentLossBlock, entriesExhausted, MAX_CONCURRENT_STRATEGIES, useAiProStore } from '@/shared/ai-pro/aiProStore';
import type { AiStrategy, DeployMode, DeploymentStatus, StrategyDeployment } from '@/shared/ai-pro/types';
import { useMarketStore } from '@/shared/binance/marketStore';
import { openDesk } from '@/shared/layout/deskNavigation';
import { cn, formatPrice, formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import { calcPositionMetrics, usePaperStore } from '@/shared/paper-engine/paperStore';
import { useDailyRisk } from '@/shared/ai-pro/useDailyRisk';
import { DeployApprovalModal } from './DeployApprovalModal';
import { DecisionLog, TriggerMeter } from './TriggerMeter';
import {
  btnBuy,
  btnGhost,
  btnSecondary,
  btnSell,
  EmptyState,
  MetricStrip,
  Segmented,
  StepBar,
} from './studioUi';

interface MyStrategiesViewProps {
  marked: boolean;
  onEditStrategy: (strategyId: string) => void;
}

export function MyStrategiesView({ marked, onEditStrategy }: MyStrategiesViewProps) {
  const strategies = useAiProStore((s) => s.strategies);
  const deployments = useAiProStore((s) => s.deployments);
  const subAccounts = useAiProStore((s) => s.subAccounts);
  const killSwitchActive = useAiProStore((s) => s.killSwitchActive);
  const pauseDeployment = useAiProStore((s) => s.pauseDeployment);
  const resumeDeployment = useAiProStore((s) => s.resumeDeployment);
  const deactivateDeployment = useAiProStore((s) => s.deactivateDeployment);
  const runAutomatedCodeCheck = useAiProStore((s) => s.runAutomatedCodeCheck);

  const positions = usePaperStore((s) => s.positions);
  const tickers = useMarketStore((s) => s.tickers);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);


  const [activeTab, setActiveTab] = useState<'DEPLOYED' | 'DRAFTS'>('DEPLOYED');
  const [statusFilter, setStatusFilter] = useState<'ALL' | DeploymentStatus>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | DeployMode>('ALL');
  const [actionError, setActionError] = useState<string | null>(null);
  const [promoteStrategy, setPromoteStrategy] = useState<AiStrategy | null>(null);

  const guardrails = useAiProStore((s) => s.guardrails);
  const risk = useDailyRisk();
  const lossHalted = (dep: StrategyDeployment) =>
    dep.status === 'PAUSED' && Boolean(dep.paperRule) && Boolean(currentLossBlock(dep));
  const blockedToday = risk.events.filter((e) => e.kind === 'BLOCK').length;

  const activeDeployments = deployments.filter((d) => d.status !== 'DEACTIVATED');
  const draftStrategies = strategies
    .filter((s) => !deployments.some((d) => d.strategyId === s.id && d.status !== 'DEACTIVATED'))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const runningCount = deployments.filter((d) => d.status === 'RUNNING').length;
  const liveCount = activeDeployments.filter((d) => d.mode === 'LIVE').length;
  const paperCount = activeDeployments.filter((d) => d.mode === 'PAPER').length;
  const totalBudget = activeDeployments.reduce((acc, d) => acc + d.budgetUsd, 0);
  const totalRealizedPnl = deployments.reduce((acc, d) => acc + d.pnlUsd, 0);

  const totalUnrealizedPnl = positions
    .filter((p) => Boolean(p.deploymentId))
    .reduce((acc, pos) => {
      const px = tickers[pos.symbol]?.lastPrice || pos.entryPrice;
      return acc + calcPositionMetrics(pos, px).unrealizedPnl;
    }, 0);

  const filteredDeployments = deployments.filter((d) => {
    if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
    if (modeFilter !== 'ALL' && d.mode !== modeFilter) return false;
    return true;
  });

  function handleManualOpen(depId: string, side: 'LONG' | 'SHORT') {
    setActionError(null);
    const res = executeDeploymentSignal(depId, side);
    if (!res.ok && res.error) {
      setActionError(res.error);
    }
  }

  async function handlePromoteToLive(strategyId: string) {
    setActionError(null);
    const strat = strategies.find((s) => s.id === strategyId);
    if (!strat) return;
    if (strat.codeCheckStatus !== 'PASSED') {
      const ok = await runAutomatedCodeCheck(strat.id);
      if (!ok) {
        setActionError('该策略代码检查未通过，请先点击「编辑画布」修复风控冲突后再转实盘');
        return;
      }
    }
    const latest = useAiProStore.getState().strategies.find((s) => s.id === strategyId);
    if (latest) setPromoteStrategy(latest);
  }

  function handlePauseAllRunning() {
    deployments.filter((d) => d.status === 'RUNNING').forEach((d) => pauseDeployment(d.id));
  }

  function handleCloseAllStrategyPositions() {
    deployments.forEach((d) => closeDeploymentPositions(d.id, '策略管理中心批量平仓'));
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <MetricStrip
        className="@4xl/studio:grid-cols-6"
        items={[
          {
            label: '运行配额',
            value: `${activeDeployments.length} / ${MAX_CONCURRENT_STRATEGIES}`,
            tone: activeDeployments.length >= MAX_CONCURRENT_STRATEGIES ? 'text-warning' : undefined,
            sub: `${runningCount} 个运行中`,
          },
          { label: '模拟盘 / 实盘', value: `${paperCount} / ${liveCount}`, sub: '双轨独立运行' },
          { label: '活跃策略总预算', value: `${formatUsd(totalBudget)} U`, sub: '按子账户隔离管控' },
          {
            label: '实时总浮盈',
            value: `${formatSignedUsd(totalUnrealizedPnl)} U`,
            tone: totalUnrealizedPnl >= 0 ? 'text-buy' : 'text-sell',
            sub: '与交易台同步',
          },
          {
            label: '累计已结算盈亏',
            value: `${formatSignedUsd(totalRealizedPnl)} U`,
            tone: totalRealizedPnl >= 0 ? 'text-buy' : 'text-sell',
            sub: '含已停用策略',
          },
          {
            label: '今日风控拦截',
            value: `${blockedToday} 次`,
            tone: blockedToday > 0 ? 'text-warning' : undefined,
            sub: (
              <button type="button" onClick={() => openDesk('riskCenter')} className="cursor-pointer text-ai hover:underline">
                查看原因与限额
              </button>
            ),
          },
        ]}
      />

      <StepBar
        actions={
          <>
            {runningCount > 0 && (
              <button type="button" onClick={handlePauseAllRunning} className={btnSecondary}>
                <Pause className="h-3 w-3" />
                全部暂停 ({runningCount})
              </button>
            )}
            {positions.some((p) => Boolean(p.deploymentId)) && (
              <button type="button" onClick={handleCloseAllStrategyPositions} className={btnSell}>
                <XCircle className="h-3 w-3" />
                批量平仓所有策略持仓
              </button>
            )}
          </>
        }
      >
        <Segmented
          label="策略列表"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { id: 'DEPLOYED', label: `已部署策略 (${deployments.length})` },
            { id: 'DRAFTS', label: `策略草稿 (${draftStrategies.length})` },
          ]}
        />
        {activeTab === 'DEPLOYED' && (
          <>
            <select
              aria-label="按状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="h-7 rounded-md border border-input bg-card px-2 text-[11px] text-foreground"
            >
              <option value="ALL">全部状态</option>
              <option value="RUNNING">运行中</option>
              <option value="PAUSED">已暂停</option>
              <option value="DEACTIVATED">已停用</option>
            </select>
            <select
              aria-label="按模式筛选"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as typeof modeFilter)}
              className="h-7 rounded-md border border-input bg-card px-2 text-[11px] text-foreground"
            >
              <option value="ALL">全部模式</option>
              <option value="PAPER">模拟盘</option>
              <option value="LIVE">实盘</option>
            </select>
          </>
        )}
      </StepBar>

      {actionError && (
        <div role="alert" className="shrink-0 border-b border-border bg-sell/10 px-4 py-2 text-xs text-sell">
          {actionError}
        </div>
      )}

      {killSwitchActive && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-sell/10 px-4 py-2 text-xs text-sell">
          <span className="flex items-center gap-2 font-medium">
            <AlertOctagon className="h-4 w-4 shrink-0" />
            紧急熔断已激活：所有 AI 策略均已强制暂停，需前往「账户风控」手动解除。
          </span>
          <button type="button" onClick={() => openDesk('riskCenter')} className={btnSell}>
            前往风控中心
          </button>
        </div>
      )}

      {activeTab === 'DRAFTS' ? (
        draftStrategies.length === 0 ? (
          <EmptyState
            icon={<Workflow className="h-8 w-8" />}
            title="暂无未部署的策略草稿"
            hint="可在「我的交易策略」新建策略并保存草稿。"
          />
        ) : (
          <div className="divide-y divide-border/60">
            {draftStrategies.map((draft) => (
              <div
                key={draft.id}
                className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-foreground">{draft.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground font-tabular">{draft.version}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground font-tabular">
                    {draft.symbol} · {draft.interval} · 保存于 {new Date(draft.updatedAt).toLocaleTimeString()}
                  </div>
                </div>
                <button type="button" onClick={() => onEditStrategy(draft.id)} className={btnSecondary}>
                  <Workflow className="h-3.5 w-3.5" />
                  继续编辑
                </button>
              </div>
            ))}
          </div>
        )
      ) : filteredDeployments.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="h-8 w-8" />}
          title={deployments.length === 0 ? '暂无已部署的 AI 策略' : '当前筛选条件下没有策略'}
          hint="请在「我的交易策略」批准模拟盘部署。"
        />
      ) : (
        <div className="grid gap-3 p-4 @4xl/studio:grid-cols-2">
          {filteredDeployments.map((dep) => {
            const sub = subAccounts.find((a) => a.id === dep.subAccountId);
            const livePositions = positions.filter((p) => p.deploymentId === dep.id);
            const liveUnrealizedPnl = livePositions.reduce((sum, pos) => {
              const px = tickers[pos.symbol]?.lastPrice || pos.entryPrice;
              return sum + calcPositionMetrics(pos, px).unrealizedPnl;
            }, 0);

            return (
              <article
                key={dep.id}
                className={cn(
                  'flex min-w-0 flex-col rounded-xl border border-border',
                  dep.status === 'DEACTIVATED' && 'opacity-55'
                )}
              >
                <div className="flex items-start justify-between gap-3 px-4 pt-3.5">
                  <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="truncate text-sm font-semibold text-foreground">{dep.strategyName}</h3>
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px] font-medium',
                          dep.status === 'RUNNING' && 'bg-buy/15 text-buy',
                          dep.status === 'PAUSED' && (lossHalted(dep) ? 'bg-sell/15 text-sell' : 'bg-warning/15 text-warning'),
                          dep.status === 'DEACTIVATED' && 'bg-muted text-muted-foreground'
                        )}
                      >
                        {dep.status === 'RUNNING'
                          ? '运行中'
                          : dep.status === 'PAUSED'
                            ? lossHalted(dep)
                              ? '日亏损熔断 · 08:00 重置'
                              : '已暂停（保留仓位和委托）'
                            : '已停用（已平仓撤单）'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground font-tabular">
                      {dep.mode === 'LIVE' ? '历史演示 LIVE · 未接实盘' : '模拟盘'} · {dep.strategyVersion} ·{' '}
                      {sub?.name ?? dep.subAccountId}
                    </div>
                    <div
                      className={cn(
                        'mt-0.5 text-[11px] text-muted-foreground font-tabular',
                        marked && 'border border-dashed border-sell'
                      )}
                      data-review="deployment-status"
                    >
                      {dep.paperRule
                        ? `EMA${dep.paperRule.fast}/${dep.paperRule.slow} · ${dep.paperRule.interval} 收盘 · 授权至 ${new Date(dep.authorizedUntil ?? 0).toLocaleString()}`
                        : '旧版实例无新授权；可停用，不会自动开仓。'}
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-tabular">
                    <div className="text-[11px] text-muted-foreground">已结算盈亏</div>
                    <div className={cn('text-sm font-semibold', dep.pnlUsd >= 0 ? 'text-buy' : 'text-sell')}>
                      {formatSignedUsd(dep.pnlUsd)} U
                    </div>
                    {livePositions.length > 0 && (
                      <div className={cn('text-[11px]', liveUnrealizedPnl >= 0 ? 'text-buy' : 'text-sell')}>
                        浮盈 {formatSignedUsd(liveUnrealizedPnl)} U
                      </div>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 px-4 py-3.5 text-[11px] font-tabular @lg/studio:grid-cols-3">
                  {[
                    ['标的 / 杠杆', `${dep.symbol} · ${dep.maxLeverage}x`],
                    ['每次开仓金额', `${formatUsd(dep.budgetUsd)} U`],
                    ['硬止损', `-${dep.stopLossPct}%`],
                    ['已执行开仓', dep.maxEntries ? `${dep.tradesCount} / ${dep.maxEntries} 笔` : `${dep.tradesCount} 笔`],
                    ['今日亏损 / 上限', `${formatUsd(Math.max(0, -(risk.byDeployment.get(dep.id)?.total ?? 0)))} / ${risk.byDeployment.get(dep.id)?.limit ?? dep.maxDailyLossUsd} U`],
                    ['今日开仓', `${risk.byDeployment.get(dep.id)?.entriesToday ?? 0}${guardrails.maxDailyEntries > 0 ? ` / ${guardrails.maxDailyEntries}` : ''} 次`],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="truncate text-muted-foreground">{label}</dt>
                      <dd className="mt-0.5 truncate font-medium text-foreground">{value}</dd>
                    </div>
                  ))}
                </dl>

                {dep.paperRule && dep.status === 'RUNNING' && (
                  <div className="border-t border-border/60 px-4 py-3.5">
                    {dep.maxEntries && dep.tradesCount >= dep.maxEntries ? (
                      <p className="text-xs text-muted-foreground">单笔策略已开仓，了结后自动暂停。</p>
                    ) : (
                      <TriggerMeter symbol={dep.symbol} rule={dep.paperRule} holding={livePositions[0]?.side} />
                    )}
                  </div>
                )}

                {livePositions.length > 0 && (
                  <div className="border-t border-border/60 px-4 py-2.5 text-[11px] font-tabular">
                    <div className="mb-1.5 flex items-center justify-between text-muted-foreground">
                      <span>实时持仓</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSymbol(dep.symbol);
                          openDesk('chart');
                        }}
                        className="inline-flex items-center gap-0.5 transition-colors hover:text-foreground cursor-pointer"
                      >
                        前往交易台查看
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                    {livePositions.map((pos) => {
                      const markPx = tickers[pos.symbol]?.lastPrice || pos.entryPrice;
                      const { unrealizedPnl, roePercent } = calcPositionMetrics(pos, markPx);
                      return (
                        <div key={pos.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                          <span className="flex items-center gap-1.5">
                            <span className={cn('font-semibold', pos.side === 'LONG' ? 'text-buy' : 'text-sell')}>
                              {pos.side === 'LONG' ? '多' : '空'} {pos.leverage}x
                            </span>
                            <span className="font-medium text-foreground">
                              {pos.size} {pos.symbol.replace('USDT', '')}
                            </span>
                            <span className="text-muted-foreground">@ {formatPrice(pos.entryPrice, pos.symbol)}</span>
                          </span>
                          <span className={cn('font-semibold', unrealizedPnl >= 0 ? 'text-buy' : 'text-sell')}>
                            {formatSignedUsd(unrealizedPnl)} U ({roePercent >= 0 ? '+' : ''}
                            {roePercent.toFixed(1)}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {dep.paperRule && dep.status !== 'DEACTIVATED' && (
                  <DecisionLog decisions={dep.decisions ?? []} symbol={dep.symbol} />
                )}

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dep.status === 'RUNNING' && (
                      <>
                        <button type="button" onClick={() => handleManualOpen(dep.id, 'LONG')} className={btnBuy}>
                          <TrendingUp className="h-3.5 w-3.5" />
                          开多
                        </button>
                        <button type="button" onClick={() => handleManualOpen(dep.id, 'SHORT')} className={btnSell}>
                          <TrendingDown className="h-3.5 w-3.5" />
                          开空
                        </button>
                      </>
                    )}
                    {livePositions.length > 0 && (
                      <button type="button" onClick={() => closeDeploymentPositions(dep.id)} className={btnSecondary}>
                        <XCircle className="h-3.5 w-3.5" />
                        平仓
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditStrategy(dep.strategyId)}
                      className={btnSecondary}
                      title="在可视化策略画布中编辑并迭代此策略"
                    >
                      <Workflow className="h-3.5 w-3.5" />
                      编辑画布
                    </button>
                  </div>

                  {dep.status !== 'DEACTIVATED' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dep.mode === 'PAPER' && (
                        <button
                          type="button"
                          disabled
                          onClick={() => void handlePromoteToLive(dep.strategyId)}
                          className={btnGhost}
                          title="本预览未连接真实交易"
                        >
                          实盘未接入
                        </button>
                      )}

                      {dep.status === 'RUNNING' ? (
                        <button type="button" onClick={() => pauseDeployment(dep.id)} className={btnSecondary}>
                          <Pause className="h-3.5 w-3.5" />
                          暂停
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={killSwitchActive || !dep.paperRule || entriesExhausted(dep) || Boolean(currentLossBlock(dep)) || (dep.authorizedUntil ?? 0) <= Date.now()}
                          onClick={() => resumeDeployment(dep.id)}
                          className={btnSecondary}
                        >
                          <Play className="h-3.5 w-3.5" />
                          恢复
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => deactivateDeployment(dep.id)}
                        className={cn(btnGhost, 'text-sell hover:bg-sell/15 hover:text-sell')}
                      >
                        <PowerOff className="h-3.5 w-3.5" />
                        停用
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {promoteStrategy && (
        <DeployApprovalModal
          strategy={promoteStrategy}
          initialMode="LIVE"
          onClose={() => setPromoteStrategy(null)}
          onDeployed={() => setPromoteStrategy(null)}
        />
      )}
    </div>
  );
}
