import { useMemo, useState } from 'react';
import { Plus, Star, Trash2, TrendingDown, TrendingUp, Zap } from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { useAiExecPrefsStore } from '@/shared/ai-copilot/aiExecPrefsStore';
import { useMarketStore } from '@/shared/binance/marketStore';
import { cn, formatPrice } from '@/shared/lib/cn';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { useSmartMoneyStore } from '@/shared/smart-money/smartMoneyStore';
import {
  type WatchedTargetKind,
  type WatchedTradeRecord,
  useWatchlistStore,
} from '@/shared/watchlist/watchlistStore';

function formatAgo(ts: number): string {
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 60) return `${diffMin}分钟前`;
  const h = Math.floor(diffMin / 60);
  return `${h}小时前`;
}

function formatCompactUsd(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(abs / 1_000).toFixed(1)}K`;
  return `$${abs.toFixed(0)}`;
}

export function MyWatchlistSection() {
  const targets = useWatchlistStore((s) => s.targets);
  const records = useWatchlistStore((s) => s.records);
  const activeFollowSignalId = useWatchlistStore((s) => s.activeFollowSignalId);
  const followTarget = useWatchlistStore((s) => s.followTarget);
  const unfollowTarget = useWatchlistStore((s) => s.unfollowTarget);
  const [feedback, report] = useState('');
  const setActiveFollowSignal = useWatchlistStore((s) => s.setActiveFollowSignal);

  const smartTraders = useSmartMoneyStore((s) => s.traders);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);
  const placeOrder = usePaperStore((s) => s.placeOrder);
  const prefs = useAiExecPrefsStore((s) => s.prefs);
  const updatePrefs = useAiExecPrefsStore((s) => s.updatePrefs);

  const [selectedTargetId, setSelectedTargetId] = useState<string>('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newHandle, setNewHandle] = useState('');
  const [newKind, setNewKind] = useState<WatchedTargetKind>('KOL');

  // 合并静态/自建记录 + 已关注的 Hyperliquid 链上聪明钱实时持仓
  const mergedRecords = useMemo(() => {
    const followedAddrs = new Map(targets.map(t => [t.addressOrHandle.toLowerCase(), t.id]));
    const liveRecords: WatchedTradeRecord[] = [];
    for (const trader of smartTraders) {
      const targetId = followedAddrs.get(trader.address.toLowerCase());
      if (!targetId) continue;
      for (const pos of trader.positions) {
        liveRecords.push({
          id: `hl-${trader.address}-${pos.symbol}-${pos.side}`,
          targetId,
          targetName: trader.displayName,
          kind: 'SMART_MONEY',
          symbol: pos.symbol,
          side: pos.side,
          leverage: Math.max(1, Math.min(20, Math.round(pos.leverage || 5))),
          entryPrice: pos.entryPrice,
          notionalUsd: pos.notionalUsd,
          action: 'OPEN',
          timestamp: Date.now() - 60_000,
          thesis: `链上实时持仓 · 30d ROI +${trader.monthRoiPct}% · 浮盈 ${formatCompactUsd(pos.unrealizedPnl)}`,
        });
      }
    }
    const all = [...liveRecords, ...records];
    if (selectedTargetId === 'ALL') return all;
    return all.filter((r) => r.targetId === selectedTargetId);
  }, [targets, records, smartTraders, selectedTargetId]);

  const handleAddTarget = () => {
    const name = newName.trim();
    const handle = newHandle.trim();
    if (!name || !handle) return;
    if (useWatchlistStore.getState().isFollowed(handle)) return report('已关注该对象');
    report('');
    const id = `watch-${Date.now()}`;
    followTarget({
      id,
      name,
      addressOrHandle: handle,
      kind: newKind,
      winRatePct: 68,
      monthRoiPct: 35.2,
    });
    setNewName('');
    setNewHandle('');
    setShowAdd(false);
  };

  const handleCopyTrade = (rec: WatchedTradeRecord) => {
    setActiveSymbol(rec.symbol);
    const livePrice = useMarketStore.getState().tickers[rec.symbol]?.lastPrice;
    if (!Number.isFinite(livePrice) || livePrice <= 0) return report('当前报价不可用');

    const lev = Math.max(1, Math.min(20, prefs.leverage));
    const notional =
      prefs.sizingMode === 'MARGIN' ? prefs.marginUsd * lev : prefs.notionalUsd;
    const size = Math.floor(notional / livePrice * 1e6) / 1e6;
    const isLong = rec.side === 'LONG';
    const tp = isLong ? livePrice * 1.03 : livePrice * 0.97;
    const sl = isLong ? livePrice * 0.985 : livePrice * 1.015;

    const { killSwitchActive, permissions, guardrails } = useAiProStore.getState();
    if (killSwitchActive || !permissions.allowFuturesTrading || !permissions.futuresConfirmed ||
        !guardrails.symbolWhitelist.includes(rec.symbol) || lev > guardrails.maxLeverage ||
        notional > guardrails.maxSingleOrderUsd) return report('账户风控未通过，请检查权限及限额');
    const result = placeOrder({
      symbol: rec.symbol,
      side: rec.side,
      type: 'MARKET',
      size,
      leverage: lev,
      executionPrice: livePrice,
      takeProfit: Number(tp.toFixed(2)),
      stopLoss: Number(sl.toFixed(2)),
      source: 'AI_AGENT',
      aiReason: `[跟单 · ${rec.targetName}] ${rec.thesis}`,
      triggerTitle: `跟单 ${rec.targetName} ${isLong ? '做多' : '做空'} ${rec.symbol}`,
    });
    report(result.ok ? '' : result.error ?? '模拟跟单失败');
    if (result.ok) setActiveFollowSignal(rec.id);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden font-tabular">
      {/* 顶部：关注管理栏 */}
      <div className="border-b border-border px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px]">
            <Star className="h-3.5 w-3.5 text-warning" />
            <span className="font-semibold text-foreground">已关注 ({targets.length})</span>
            <span className="text-[10px] text-muted-foreground">模拟跟单</span>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary/70 px-2 py-0.5 text-[10px] font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <Plus className="h-3 w-3" />
            添加关注
          </button>
        </div>

        {/* 新增关注表单 */}
        {showAdd && (
          <div className="mt-2 space-y-1.5 rounded-lg border border-border bg-muted/40 p-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setNewKind('KOL')}
                className={cn(
                  'flex-1 rounded py-1 text-[10px] font-medium cursor-pointer',
                  newKind === 'KOL'
                    ? 'bg-ai/20 text-ai border border-ai/40'
                    : 'bg-card text-muted-foreground border border-border'
                )}
              >
                KOL 交易员
              </button>
              <button
                type="button"
                onClick={() => setNewKind('SMART_MONEY')}
                className={cn(
                  'flex-1 rounded py-1 text-[10px] font-medium cursor-pointer',
                  newKind === 'SMART_MONEY'
                    ? 'bg-buy/20 text-buy border border-buy/40'
                    : 'bg-card text-muted-foreground border border-border'
                )}
              >
                聪明钱地址
              </button>
            </div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="备注名称（如：巨鲸 #02 / 某 KOL）"
              className="w-full rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground outline-none focus:border-ai"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newHandle}
                onChange={(e) => setNewHandle(e.target.value)}
                placeholder="钱包地址 0x... 或 @Twitter"
                className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-[11px] text-foreground outline-none focus:border-ai"
              />
              <button
                type="button"
                onClick={handleAddTarget}
                className="rounded bg-ai px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                关注
              </button>
            </div>
          </div>
        )}

        {/* 关注对象筛选胶囊 */}
        <div className="mt-2 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setSelectedTargetId('ALL')}
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] transition-colors cursor-pointer',
              selectedTargetId === 'ALL'
                ? 'bg-foreground text-background font-medium'
                : 'bg-secondary/60 text-muted-foreground hover:text-foreground'
            )}
          >
            全部动态
          </button>
          {targets.map((t) => (
            <span
              key={t.id}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] transition-colors',
                selectedTargetId === t.id
                  ? 'bg-ai/20 text-ai border border-ai/40 font-medium'
                  : 'bg-secondary/60 text-muted-foreground hover:text-foreground'
              )}
            >
              <button
                type="button"
                onClick={() => setSelectedTargetId(t.id)}
                className="cursor-pointer"
              >
                {t.name}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedTargetId === t.id) setSelectedTargetId('ALL');
                  unfollowTarget(t.id);
                }}
                title="取消关注"
                className="opacity-60 hover:opacity-100 hover:text-sell cursor-pointer"
              >
                <Trash2 className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-3 pt-2 text-[11px]">
        <label>保证金 U <input type="number" min="1" className="w-16 rounded bg-muted p-1" value={prefs.marginUsd}
          onChange={e => updatePrefs({ sizingMode: 'MARGIN', marginUsd: Number(e.target.value) })} /></label>
        <label>杠杆 × <input type="number" min="1" max="20" className="w-12 rounded bg-muted p-1" value={prefs.leverage}
          onChange={e => updatePrefs({ leverage: Math.min(20, Math.max(1, Math.floor(Number(e.target.value)))) })} /></label>
        {feedback && <span role="alert" className="text-warning">{feedback}</span>}
      </div>
      {/* 开单交易记录流 */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {mergedRecords.length === 0 ? (
          <div className="py-10 text-center text-[11px] text-muted-foreground">
            暂无记录。可从「聪明钱」关注榜单地址，KOL 仅支持本地备注和示例。
          </div>
        ) : (
          mergedRecords.map((rec) => {
            const isLong = rec.side === 'LONG';
            const isLinked = activeFollowSignalId === rec.id;
            return (
              <div
                key={rec.id}
                className={cn(
                  'rounded-lg border p-2.5 transition-colors',
                  isLinked
                    ? 'border-ai/60 bg-ai/10'
                    : 'border-border/80 bg-card/80 hover:border-border'
                )}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[9px] font-semibold',
                        rec.kind === 'KOL'
                          ? 'bg-ai/15 text-ai'
                          : 'bg-warning/15 text-warning'
                      )}
                    >
                      {rec.kind === 'KOL' ? 'KOL' : '聪明钱'}
                    </span>
                    <span className="truncate font-semibold text-foreground">
                      {rec.targetName}
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] text-muted-foreground">
                    {rec.id.startsWith('hl-') ? '链上持仓快照' : '示例 · ' + formatAgo(rec.timestamp)}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold',
                        isLong ? 'bg-buy/15 text-buy' : 'bg-sell/15 text-sell'
                      )}
                    >
                      {isLong ? (
                        <TrendingUp className="h-3 w-3" />
                      ) : (
                        <TrendingDown className="h-3 w-3" />
                      )}
                      {isLong ? '开多' : '开空'} {rec.leverage}x
                    </span>
                    <span className="font-semibold text-foreground">
                      {rec.symbol.replace('USDT', '')}/USDT
                    </span>
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    均价 {formatPrice(rec.entryPrice, rec.symbol)} · {formatCompactUsd(rec.notionalUsd)}
                  </span>
                </div>

                <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted-foreground">
                  {rec.thesis}
                </p>

                <div className="mt-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyTrade(rec)}
                    className={cn(
                      'inline-flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[10.5px] font-medium transition-colors cursor-pointer',
                      isLong
                        ? 'bg-buy/20 text-buy hover:bg-buy/30'
                        : 'bg-sell/20 text-sell hover:bg-sell/30'
                    )}
                  >
                    <Zap className="h-3 w-3" />
                    模拟跟单 ({prefs.sizingMode === 'MARGIN' ? `${prefs.marginUsd}U` : `${prefs.notionalUsd}U`})
                  </button>
                  {isLinked && <span className="text-xs text-ai">上次跟单</span>}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
