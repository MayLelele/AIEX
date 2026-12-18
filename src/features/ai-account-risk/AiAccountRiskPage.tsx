import { useState } from 'react';
import {
  AlertOctagon,
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  History,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  MAX_CONCURRENT_STRATEGIES,
  MAX_SUB_ACCOUNTS,
  useAiProStore,
} from '@/shared/ai-pro/aiProStore';
import type { SymbolCode } from '@/shared/binance/types';
import { cn, formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import { TransferModal } from './TransferModal';

const ALL_SYMBOLS: SymbolCode[] = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];

export function AiAccountRiskPage() {
  const mainAccountBalance = useAiProStore((s) => s.mainAccountBalance);
  const subAccounts = useAiProStore((s) => s.subAccounts);
  const deployments = useAiProStore((s) => s.deployments);
  const permissions = useAiProStore((s) => s.permissions);
  const guardrails = useAiProStore((s) => s.guardrails);
  const killSwitchActive = useAiProStore((s) => s.killSwitchActive);
  const auditLogs = useAiProStore((s) => s.auditLogs);

  const createSubAccount = useAiProStore((s) => s.createSubAccount);
  const updatePermissions = useAiProStore((s) => s.updatePermissions);
  const updateGuardrails = useAiProStore((s) => s.updateGuardrails);
  const toggleWhitelistSymbol = useAiProStore((s) => s.toggleWhitelistSymbol);
  const triggerKillSwitch = useAiProStore((s) => s.triggerKillSwitch);
  const resetKillSwitch = useAiProStore((s) => s.resetKillSwitch);

  const [transferSubId, setTransferSubId] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [newSubFutures, setNewSubFutures] = useState(true);
  const [subError, setSubError] = useState<string | null>(null);

  const totalSubBalance = subAccounts.reduce((acc, a) => acc + a.balanceUsd, 0);
  const totalSubPnl = subAccounts.reduce((acc, a) => acc + a.realizedPnlUsd, 0);
  const activeDeployCount = deployments.filter((d) => d.status !== 'DEACTIVATED').length;

  function handleCreateSub() {
    setSubError(null);
    const res = createSubAccount(
      newSubName.trim() || `AI 策略子账户 #0${subAccounts.length + 1}`,
      newSubFutures
    );
    if (!res.ok) {
      setSubError(res.error ?? '创建失败');
      return;
    }
    setNewSubName('');
  }

  return (
    <main className="flex h-full min-h-0 flex-col gap-3.5 overflow-y-auto p-3.5">
      <p className="text-xs text-muted-foreground">策略子账户使用独立演示账本。划转仅改变下方余额，模拟订单由交易台 AI 账户撮合。紧急熔断将停止自动交易并平掉所有 AI 模拟仓位。</p>
      {/* 顶部：资金隔离总览 + 全局紧急熔断 Kill Switch */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-4 font-tabular">
          <div>
            <div className="text-[11px] text-muted-foreground">演示主账户可用余额</div>
            <div className="mt-1 text-lg font-bold text-foreground">
              {formatUsd(mainAccountBalance)} <span className="text-xs font-normal text-muted-foreground">USDT</span>
            </div>
            <div className="mt-0.5 text-[10px] text-buy">🔒 AI 无权直接读取或划拨</div>
          </div>

          <div>
            <div className="text-[11px] text-muted-foreground">AI 策略子账户总资产</div>
            <div className="mt-1 text-lg font-bold text-ai">
              {formatUsd(totalSubBalance)} <span className="text-xs font-normal text-muted-foreground">USDT</span>
            </div>
            <div className="mt-0.5 text-[10px] text-muted-foreground">
              {subAccounts.length} / {MAX_SUB_ACCOUNTS} 个独立子账户
            </div>
          </div>

          <div>
            <div className="text-[11px] text-muted-foreground">AI 子账户累计已实现盈亏</div>
            <div
              className={cn(
                'mt-1 text-lg font-bold',
                totalSubPnl >= 0 ? 'text-buy' : 'text-sell'
              )}
            >
              {formatSignedUsd(totalSubPnl)} <span className="text-xs font-normal">U</span>
            </div>
            <div className="mt-0.5 text-[10px] text-muted-foreground">盈亏独立结算核算</div>
          </div>

          <div>
            <div className="text-[11px] text-muted-foreground">运行中策略配额</div>
            <div className="mt-1 text-lg font-bold text-foreground">
              {activeDeployCount} / {MAX_CONCURRENT_STRATEGIES}
            </div>
            <div className="mt-0.5 text-[10px] text-muted-foreground">包含已暂停的实例</div>
          </div>
        </div>

        {/* 全局紧急熔断卡 */}
        <div
          className={cn(
            'flex flex-col justify-between rounded-xl border p-4',
            killSwitchActive
              ? 'border-sell bg-sell/10'
              : 'border-border bg-card'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <AlertOctagon className={cn('h-4 w-4', killSwitchActive ? 'text-sell' : 'text-warning')} />
                全局紧急熔断 (Kill Switch)
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                绕过 AI 模型直接底层熔断：立即暂停所有策略，市价平掉 AI 持仓并撤销全部 AI 挂单。
              </p>
            </div>
          </div>

          <div className="mt-3">
            {killSwitchActive ? (
              <button
                type="button"
                onClick={resetKillSwitch}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-secondary px-3 py-2 text-xs font-semibold text-foreground ring-1 ring-border hover:bg-accent cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                手动解除熔断保护
              </button>
            ) : (
              <button
                type="button"
                onClick={() => triggerKillSwitch('用户在 AI 账户与风控中心触发紧急熔断')}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sell px-3 py-2 text-xs font-semibold text-sell-foreground hover:opacity-90 cursor-pointer"
              >
                <AlertOctagon className="h-3.5 w-3.5" />
                一键紧急熔断（停止所有 AI 交易）
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 中段：独立 AI 策略子账户管理 */}
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Wallet className="h-4 w-4 text-ai" />
              专属 AI 策略子账户（独立模拟 · 仅限手动划转）
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              子账户仅用于模拟资金分配与权限管理，不支持提现。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newSubName}
              onChange={(e) => setNewSubName(e.target.value)}
              placeholder="新子账户名称..."
              className="w-40 rounded-lg border border-input bg-muted px-2.5 py-1.5 text-xs text-foreground"
            />
            <label className="inline-flex items-center gap-1 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={newSubFutures}
                onChange={(e) => setNewSubFutures(e.target.checked)}
                className="accent-warning"
              />
              允许合约
            </label>
            <button
              type="button"
              onClick={handleCreateSub}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              创建子账户
            </button>
          </div>
        </div>

        {subError && <div className="mb-3 text-xs text-sell">{subError}</div>}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {subAccounts.map((acc) => {
            const free = Math.max(0, acc.balanceUsd - acc.allocatedUsd);
            return (
              <div
                key={acc.id}
                className="flex flex-col justify-between rounded-xl border border-border bg-muted/30 p-3.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-foreground">{acc.name}</div>
                    <span className="inline-flex items-center gap-1 rounded bg-sell/10 px-1.5 py-0.5 text-[10px] font-medium text-sell ring-1 ring-sell/25">
                      <Ban className="h-2.5 w-2.5" />
                      禁止提现
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 font-tabular">
                    <div>
                      <div className="text-[10px] text-muted-foreground">子账户总余额</div>
                      <div className="text-sm font-bold text-foreground">
                        {formatUsd(acc.balanceUsd)} U
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-muted-foreground">已占用 / 可转出</div>
                      <div className="text-xs font-medium text-foreground">
                        {formatUsd(acc.allocatedUsd)} / <span className="text-buy">{formatUsd(free)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px]">
                    <span className="rounded bg-buy/10 px-1.5 py-0.5 text-buy">现货：开启</span>
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5',
                        acc.allowFutures
                          ? 'bg-warning/15 text-warning'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      永续合约：{acc.allowFutures ? '已授权' : '关闭'}
                    </span>
                  </div>
                </div>

                <div className="mt-3 border-t border-border pt-2.5">
                  <button
                    type="button"
                    onClick={() => setTransferSubId(acc.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 text-buy" />
                    手动划转资金（转入 / 转出）
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 下段：五层权限矩阵 + 六道硬风控护栏 */}
      <section className="grid grid-cols-1 gap-3.5 xl:grid-cols-2">
        {/* 权限矩阵 */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-buy" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                AI 权限隔离矩阵（分析建议权与交易执行权严格分离）
              </h2>
              <p className="text-[11px] text-muted-foreground">
                每类权限独立颗粒度授权，高风险合约权限需显式二次确认
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2.5">
              <div>
                <div className="font-medium text-foreground">L1 · 市场行情与研判读取</div>
                <div className="text-[11px] text-muted-foreground">仅用于 K 线、盘口、快讯与机会洞察分析</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  updatePermissions({ allowMarketAnalysis: !permissions.allowMarketAnalysis })
                }
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium ring-1 cursor-pointer',
                  permissions.allowMarketAnalysis
                    ? 'bg-buy/15 text-buy ring-buy/30'
                    : 'bg-muted text-muted-foreground ring-border'
                )}
              >
                {permissions.allowMarketAnalysis ? '已开启' : '已关闭'}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2.5">
              <div>
                <div className="font-medium text-foreground">L2 · 现货交易执行权限</div>
                <div className="text-[11px] text-muted-foreground">无杠杆现货买卖，仅限专属子账户余额内</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  updatePermissions({ allowSpotTrading: !permissions.allowSpotTrading })
                }
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium ring-1 cursor-pointer',
                  permissions.allowSpotTrading
                    ? 'bg-buy/15 text-buy ring-buy/30'
                    : 'bg-muted text-muted-foreground ring-border'
                )}
              >
                {permissions.allowSpotTrading ? '已开启' : '已关闭'}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-warning/30 bg-warning/5 px-3 py-2.5">
              <div>
                <div className="font-medium text-warning">L3 · USDS-M 永续合约交易权限（高风险）</div>
                <div className="text-[11px] text-muted-foreground">支持杠杆开多/开空与止盈止损，部署实盘需二次确认</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  updatePermissions({
                    allowFuturesTrading: !permissions.allowFuturesTrading,
                    futuresConfirmed: !permissions.allowFuturesTrading,
                  })
                }
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium ring-1 cursor-pointer',
                  permissions.allowFuturesTrading
                    ? 'bg-warning/20 text-warning ring-warning/40'
                    : 'bg-muted text-muted-foreground ring-border'
                )}
              >
                {permissions.allowFuturesTrading ? '已授权' : '已关闭'}
              </button>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-sell/30 bg-sell/5 px-3 py-2.5">
              <div>
                <div className="flex items-center gap-1.5 font-medium text-sell">
                  <Lock className="h-3.5 w-3.5" />
                  L4 · 外部地址提现 & 主账户资金划出
                </div>
                <div className="text-[11px] text-muted-foreground">
                  底层代码永久硬锁死（不可开启），彻底杜绝 AI 越权转移资产
                </div>
              </div>
              <span className="rounded-md bg-sell/15 px-2.5 py-1 text-[11px] font-semibold text-sell ring-1 ring-sell/30">
                永久物理禁止
              </span>
            </div>
          </div>
        </div>

        {/* 硬风控护栏 */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-warning" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                策略风控限额
              </h2>
              <p className="text-[11px] text-muted-foreground">
                用于策略工作室的审批和本地模拟执行
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs font-tabular">
            <label className="rounded-lg border border-border bg-muted/30 p-2.5">
              <span className="text-[11px] text-muted-foreground">单笔最大名义金额 (USDT)</span>
              <input
                type="number"
                step={500}
                value={guardrails.maxSingleOrderUsd}
                onChange={(e) =>
                  updateGuardrails({ maxSingleOrderUsd: Math.max(100, Number(e.target.value)) })
                }
                className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
              />
            </label>

            <label className="rounded-lg border border-border bg-muted/30 p-2.5">
              <span className="text-[11px] text-muted-foreground">全局单日最大亏损熔断 (USDT)</span>
              <input
                type="number"
                step={100}
                value={guardrails.maxDailyLossUsd}
                onChange={(e) =>
                  updateGuardrails({ maxDailyLossUsd: Math.max(50, Number(e.target.value)) })
                }
                className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
              />
            </label>

            <label className="rounded-lg border border-border bg-muted/30 p-2.5">
              <span className="text-[11px] text-muted-foreground">全局杠杆上限 (≤ 20x)</span>
              <input
                type="number"
                min={1}
                max={20}
                value={guardrails.maxLeverage}
                onChange={(e) =>
                  updateGuardrails({
                    maxLeverage: Math.min(20, Math.max(1, Number(e.target.value))),
                  })
                }
                className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
              />
            </label>

            <label className="rounded-lg border border-border bg-muted/30 p-2.5">
              <span className="text-[11px] text-muted-foreground">防胖手指最大价格偏离 (%)</span>
              <input
                type="number"
                step={0.1}
                min={0.2}
                max={5}
                value={guardrails.maxPriceDeviationPct}
                onChange={(e) =>
                  updateGuardrails({
                    maxPriceDeviationPct: Math.min(5, Math.max(0.2, Number(e.target.value))),
                  })
                }
                className="mt-1 w-full rounded border border-input bg-card px-2 py-1 text-xs text-foreground"
              />
            </label>
          </div>

          <div className="mt-3 rounded-lg border border-border bg-muted/30 p-2.5">
            <div className="mb-1.5 text-[11px] text-muted-foreground">允许 AI 交易币种白名单</div>
            <div className="flex flex-wrap gap-2">
              {ALL_SYMBOLS.map((sym) => {
                const active = guardrails.symbolWhitelist.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => toggleWhitelistSymbol(sym)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ring-1 transition-colors cursor-pointer',
                      active
                        ? 'bg-buy/15 text-buy ring-buy/30'
                        : 'bg-card text-muted-foreground ring-border'
                    )}
                  >
                    {active && <CheckCircle2 className="h-3 w-3" />}
                    {sym}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 底部：安全与操作审计日志 */}
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="mb-2.5 flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">AI 交易安全审计日志</h2>
        </div>

        <div className="max-h-52 space-y-1.5 overflow-y-auto text-xs">
          {auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                      log.severity === 'CRITICAL' && 'bg-sell/15 text-sell',
                      log.severity === 'WARNING' && 'bg-warning/15 text-warning',
                      log.severity === 'INFO' && 'bg-secondary text-foreground'
                    )}
                  >
                    {log.category}
                  </span>
                  <span className="font-medium text-foreground">{log.summary}</span>
                </div>
                {log.detail && (
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{log.detail}</div>
                )}
              </div>
              <span className="text-[11px] text-muted-foreground font-tabular">
                {new Date(log.timestamp).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </section>

      {transferSubId && (
        <TransferModal subAccountId={transferSubId} onClose={() => setTransferSubId(null)} />
      )}
    </main>
  );
}
