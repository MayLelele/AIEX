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
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  closeDeploymentPositions,
  executeDeploymentSignal,
} from '@/shared/ai-pro/aiProExecution';
import { MAX_CONCURRENT_STRATEGIES, useAiProStore } from '@/shared/ai-pro/aiProStore';
import { useMarketStore } from '@/shared/binance/marketStore';
import { useLayoutStore } from '@/shared/layout/layoutStore';
import { cn, formatPrice, formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import { calcPositionMetrics, usePaperStore } from '@/shared/paper-engine/paperStore';

export function MyStrategiesView() {
  const deployments = useAiProStore((s) => s.deployments);
  const subAccounts = useAiProStore((s) => s.subAccounts);
  const killSwitchActive = useAiProStore((s) => s.killSwitchActive);
  const pauseDeployment = useAiProStore((s) => s.pauseDeployment);
  const resumeDeployment = useAiProStore((s) => s.resumeDeployment);
  const deactivateDeployment = useAiProStore((s) => s.deactivateDeployment);

  const positions = usePaperStore((s) => s.positions);
  const tickers = useMarketStore((s) => s.tickers);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);
  const setActivePage = useLayoutStore((s) => s.setActivePage);

  const [actionError, setActionError] = useState<string | null>(null);

  const activeCount = deployments.filter((d) => d.status !== 'DEACTIVATED').length;

  function handleManualOpen(depId: string, side: 'LONG' | 'SHORT') {
    setActionError(null);
    const res = executeDeploymentSignal(depId, side);
    if (!res.ok && res.error) {
      setActionError(res.error);
    }
  }

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-y-auto p-1">
      {/* 配额总览栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            我的运行策略（已直连交易台撮合引擎 · Paper & Live 并行）
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            策略开仓/平仓与止盈止损实时同步至「交易」主界面持仓与成交历史；暂停保留仓位，停用自动平仓撤单。
          </p>
        </div>

        <div className="flex items-center gap-3 font-tabular">
          <div className="text-right">
            <div className="text-[11px] text-muted-foreground">同时运行配额</div>
            <div className="text-sm font-bold text-foreground">
              {activeCount} / {MAX_CONCURRENT_STRATEGIES}
            </div>
          </div>
          <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                activeCount >= MAX_CONCURRENT_STRATEGIES ? 'bg-sell' : 'bg-buy'
              )}
              style={{ width: `${Math.min(100, (activeCount / MAX_CONCURRENT_STRATEGIES) * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-sell/40 bg-sell/10 px-3.5 py-2 text-xs text-sell">
          {actionError}
        </div>
      )}

      {killSwitchActive && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-sell/40 bg-sell/10 px-4 py-2.5 text-xs text-sell">
          <span className="flex items-center gap-2 font-medium">
            <AlertOctagon className="h-4 w-4" />
            全局紧急熔断 Kill Switch 已激活：所有 AI 策略均已强制暂停，需前往「账户风控」手动解除。
          </span>
          <button
            type="button"
            onClick={() => setActivePage('accounts')}
            className="rounded-md bg-sell px-2.5 py-1 text-xs font-semibold text-sell-foreground cursor-pointer"
          >
            前往风控中心
          </button>
        </div>
      )}

      {deployments.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-10 text-center">
          <ShieldAlert className="mb-2 h-8 w-8 text-muted-foreground/50" />
          <p className="text-xs font-medium text-foreground">暂无已部署的 AI 策略</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            请在「策略画布 & 对话」完成代码检查后，批准模拟盘或实盘部署。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {deployments.map((dep) => {
            const sub = subAccounts.find((a) => a.id === dep.subAccountId);
            const livePositions = positions.filter((p) => p.deploymentId === dep.id);
            const liveUnrealizedPnl = livePositions.reduce((sum, pos) => {
              const px = tickers[pos.symbol]?.lastPrice || pos.entryPrice;
              return sum + calcPositionMetrics(pos, px).unrealizedPnl;
            }, 0);

            return (
              <div
                key={dep.id}
                className={cn(
                  'rounded-xl border border-border bg-card p-4 transition-opacity',
                  dep.status === 'DEACTIVATED' && 'opacity-55'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                          dep.mode === 'LIVE'
                            ? 'bg-warning/15 text-warning ring-1 ring-warning/30'
                            : 'bg-ai/15 text-ai ring-1 ring-ai/30'
                        )}
                      >
                        {dep.mode === 'LIVE' ? '实盘 LIVE' : '模拟盘 PAPER'}
                      </span>
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px] font-medium',
                          dep.status === 'RUNNING' && 'bg-buy/15 text-buy',
                          dep.status === 'PAUSED' && 'bg-warning/15 text-warning',
                          dep.status === 'DEACTIVATED' && 'bg-muted text-muted-foreground'
                        )}
                      >
                        {dep.status === 'RUNNING'
                          ? '运行中'
                          : dep.status === 'PAUSED'
                            ? '已暂停（保留持仓）'
                            : '已停用（已平仓撤单）'}
                      </span>
                      <span className="text-[11px] text-muted-foreground font-tabular">
                        {dep.strategyVersion}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-foreground">
                      {dep.strategyName}
                    </h3>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Wallet className="h-3 w-3" />
                      <span>{sub?.name ?? dep.subAccountId}</span>
                    </div>
                  </div>

                  <div className="text-right font-tabular">
                    <div className="text-[10px] text-muted-foreground">已结算 / 实时浮盈</div>
                    <div
                      className={cn(
                        'text-sm font-bold',
                        dep.pnlUsd >= 0 ? 'text-buy' : 'text-sell'
                      )}
                    >
                      {formatSignedUsd(dep.pnlUsd)} U
                    </div>
                    {livePositions.length > 0 && (
                      <div
                        className={cn(
                          'text-[11px] font-medium',
                          liveUnrealizedPnl >= 0 ? 'text-buy' : 'text-sell'
                        )}
                      >
                        浮盈 {formatSignedUsd(liveUnrealizedPnl)} U
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-2 rounded-lg bg-muted/50 p-2.5 text-[11px] font-tabular">
                  <div>
                    <div className="text-muted-foreground">标的 / 杠杆</div>
                    <div className="font-medium text-foreground">
                      {dep.symbol} · {dep.maxLeverage}x
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">分配预算</div>
                    <div className="font-medium text-foreground">{formatUsd(dep.budgetUsd)} U</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">硬止损 / 日熔断</div>
                    <div className="font-medium text-foreground">
                      -{dep.stopLossPct}% / {dep.maxDailyLossUsd}U
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">已执行开仓</div>
                    <div className="font-medium text-foreground">{dep.tradesCount} 笔</div>
                  </div>
                </div>

                {/* 交易台实时联动持仓明细 */}
                {livePositions.length > 0 && (
                  <div className="mt-2.5 space-y-1.5 rounded-lg border border-ai/30 bg-ai/5 p-2.5 text-[11px] font-tabular">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-ai">
                      <span>交易台实时持仓（与主界面 Positions 同步）</span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSymbol(dep.symbol);
                          setActivePage('terminal');
                        }}
                        className="inline-flex items-center gap-0.5 hover:underline cursor-pointer"
                      >
                        前往交易台查看
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                    {livePositions.map((pos) => {
                      const markPx = tickers[pos.symbol]?.lastPrice || pos.entryPrice;
                      const { unrealizedPnl, roePercent } = calcPositionMetrics(pos, markPx);
                      return (
                        <div
                          key={pos.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-card/80 px-2 py-1.5"
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'rounded px-1 py-0.5 text-[10px] font-bold',
                                pos.side === 'LONG'
                                  ? 'bg-buy/15 text-buy'
                                  : 'bg-sell/15 text-sell'
                              )}
                            >
                              {pos.side === 'LONG' ? '多' : '空'} {pos.leverage}x
                            </span>
                            <span className="font-medium text-foreground">
                              {pos.size} {pos.symbol.replace('USDT', '')}
                            </span>
                            <span className="text-muted-foreground">
                              @ {formatPrice(pos.entryPrice, pos.symbol)}
                            </span>
                          </div>
                          <div
                            className={cn(
                              'font-semibold',
                              unrealizedPnl >= 0 ? 'text-buy' : 'text-sell'
                            )}
                          >
                            {formatSignedUsd(unrealizedPnl)} U ({roePercent >= 0 ? '+' : ''}
                            {roePercent.toFixed(1)}%)
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {dep.status !== 'DEACTIVATED' && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    {/* 左侧：直接联动交易台的开/平仓执行按钮 */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dep.status === 'RUNNING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleManualOpen(dep.id, 'LONG')}
                            className="inline-flex items-center gap-1 rounded-lg bg-buy/15 px-2.5 py-1.5 text-xs font-medium text-buy ring-1 ring-buy/30 hover:bg-buy/25 cursor-pointer"
                            title="按当前画布预算、杠杆与止盈止损立即开多，同步到交易台持仓"
                          >
                            <TrendingUp className="h-3.5 w-3.5" />
                            信号开多
                          </button>
                          <button
                            type="button"
                            onClick={() => handleManualOpen(dep.id, 'SHORT')}
                            className="inline-flex items-center gap-1 rounded-lg bg-sell/15 px-2.5 py-1.5 text-xs font-medium text-sell ring-1 ring-sell/30 hover:bg-sell/25 cursor-pointer"
                            title="按当前画布预算、杠杆与止盈止损立即开空，同步到交易台持仓"
                          >
                            <TrendingDown className="h-3.5 w-3.5" />
                            信号开空
                          </button>
                        </>
                      )}

                      {livePositions.length > 0 && (
                        <button
                          type="button"
                          onClick={() => closeDeploymentPositions(dep.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs font-medium text-warning hover:bg-warning/20 cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          一键平仓
                        </button>
                      )}
                    </div>

                    {/* 右侧：策略生命周期控制 */}
                    <div className="flex items-center gap-1.5">
                      {dep.status === 'RUNNING' ? (
                        <button
                          type="button"
                          onClick={() => pauseDeployment(dep.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Pause className="h-3.5 w-3.5 text-warning" />
                          暂停
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={killSwitchActive}
                          onClick={() => resumeDeployment(dep.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-buy/15 px-2.5 py-1.5 text-xs font-medium text-buy ring-1 ring-buy/30 hover:bg-buy/25 disabled:opacity-40 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" />
                          恢复
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => deactivateDeployment(dep.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-sell/15 px-2.5 py-1.5 text-xs font-medium text-sell ring-1 ring-sell/30 hover:bg-sell/25 cursor-pointer"
                      >
                        <PowerOff className="h-3.5 w-3.5" />
                        停用
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
