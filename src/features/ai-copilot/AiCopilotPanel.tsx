import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  type AiTradePreference,
  useAiExecPrefsStore,
} from '@/shared/ai-copilot/aiExecPrefsStore';
import { useMarketStore } from '@/shared/binance/marketStore';
import { cn, formatPrice } from '@/shared/lib/cn';
import {
  analyzeWithDeepSeek,
  isDeepSeekReady,
  useDeepSeekStore,
} from '@/shared/llm/deepseekStore';
import { springGentle, springSnappy } from '@/shared/motion/presets';
import { getDisplayTitle, useNewsStore } from '@/shared/news-feed/newsStore';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { useSmartMoneyStore } from '@/shared/smart-money/smartMoneyStore';
import { useWatchlistStore } from '@/shared/watchlist/watchlistStore';
import { type AiStrategySuite, generateStrategySuite } from './aiSignalEngine';
import { AutoTraderCard } from './AutoTraderCard';
import { useAutoTraderStore } from './autoTraderStore';
import { DeepSeekConfigModal } from './DeepSeekConfigModal';

export function AiCopilotPanel() {
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const ticker = useMarketStore((s) => s.tickers[s.activeSymbol]);
  const bids = useMarketStore((s) => s.bids);
  const asks = useMarketStore((s) => s.asks);

  const newsItems = useNewsStore((s) => s.items);
  const selectedNewsId = useNewsStore((s) => s.selectedNewsId);
  const newsLanguage = useNewsStore((s) => s.language);
  const activeNews = newsItems.find((n) => n.id === selectedNewsId) ?? null;

  const positions = usePaperStore((s) => s.positions);
  const placeOrder = usePaperStore((s) => s.placeOrder);
  const closePosition = usePaperStore((s) => s.closePosition);

  const autoRunning = useAutoTraderStore((s) => s.running);
  const autoConfig = useAutoTraderStore((s) => s.config);
  const startAuto = useAutoTraderStore((s) => s.start);
  const stopAuto = useAutoTraderStore((s) => s.stop);
  const deepSeekEnabled = useDeepSeekStore((s) => s.enabled && s.apiKey.trim().length > 0);
  const deepSeekModel = useDeepSeekStore((s) => s.model);
  const execPrefs = useAiExecPrefsStore((s) => s.prefs);
  const updateExecPrefs = useAiExecPrefsStore((s) => s.updatePrefs);
  const watchRecords = useWatchlistStore((s) => s.records);
  const activeFollowSignalId = useWatchlistStore((s) => s.activeFollowSignalId);
  const setActiveFollowSignal = useWatchlistStore((s) => s.setActiveFollowSignal);

  const [showExecConfig, setShowExecConfig] = useState(false);
  const scanSeqRef = useRef(0);
  const [scanning, setScanning] = useState(false);
  const [suite, setSuite] = useState<AiStrategySuite | null>(null);
  const [selectedPlanIdx, setSelectedPlanIdx] = useState(0);

  const linkedFollowSignal =
    watchRecords.find((r) => r.id === activeFollowSignalId) ??
    (execPrefs.followWatchlist
      ? watchRecords.find((r) => r.symbol === activeSymbol) ?? null
      : null);

  const runScan = (forceLlm = false) => {
    const mState = useMarketStore.getState();
    const sym = mState.activeSymbol;
    const lp = mState.tickers[sym].lastPrice;
    if (!Number.isFinite(lp) || lp <= 0) return;

    const seq = ++scanSeqRef.current;
    setScanning(true);

    const nState = useNewsStore.getState();
    const pState = usePaperStore.getState();
    const cfg = useAutoTraderStore.getState().config;
    const pickedNews = nState.items.find((n) => n.id === nState.selectedNewsId) ?? null;

    const baseSuite = generateStrategySuite({
      symbol: sym,
      lastPrice: lp,
      candles: mState.candles,
      bids: mState.bids,
      asks: mState.asks,
      activeNews: pickedNews,
      positions: pState.positions,
      riskPerTradeUsd: cfg.riskPerTradeUsd,
      maxLeverage: cfg.maxLeverage,
      availableBalance: pState.availableBalance,
      enablePartialTp: cfg.enablePartialTp,
      rescueMinImpact: cfg.rescueMinImpact,
    });
    setSuite(baseSuite);
    setSelectedPlanIdx(0);

    if (!isDeepSeekReady()) {
      setTimeout(() => {
        if (scanSeqRef.current === seq) setScanning(false);
      }, 180);
      return;
    }

    // 异步调用真实 DeepSeek 大模型做语义研判，完成后无缝融合进当前 3 套方案卡
    const recent = mState.candles.slice(-20);
    const shortSlice = recent.slice(-5);
    const avg20 =
      recent.length > 0 ? recent.reduce((s, c) => s + c.close, 0) / recent.length : lp;
    const avg5 =
      shortSlice.length > 0 ? shortSlice.reduce((s, c) => s + c.close, 0) / shortSlice.length : lp;
    const bidVol = mState.bids.reduce((s, b) => s + b.qty, 0);
    const askVol = mState.asks.reduce((s, a) => s + a.qty, 0);
    const bidImbalancePct = Math.round((bidVol / Math.max(bidVol + askVol, 0.0001)) * 100);
    const curTicker = mState.tickers[sym];

    void analyzeWithDeepSeek(
      {
        symbol: sym,
        lastPrice: lp,
        priceChange24hPct: curTicker.priceChangePercent,
        fundingRate: curTicker.fundingRate,
        atrSwingPct: baseSuite.atrSwingPct,
        bidImbalancePct,
        avg5,
        avg20,
        activeNews: pickedNews,
        smartMoney: useSmartMoneyStore.getState().consensus[sym] ?? null,
        symbolPositions: pState.positions.filter((p) => p.symbol === sym),
      },
      forceLlm
    ).then((decision) => {
      if (scanSeqRef.current !== seq) return;
      if (decision) {
        const latestMarket = useMarketStore.getState();
        const latestPaper = usePaperStore.getState();
        const latestCfg = useAutoTraderStore.getState().config;
        const latestPrice = latestMarket.tickers[sym].lastPrice;
        if (Number.isFinite(latestPrice) && latestPrice > 0) {
          const llmSuite = generateStrategySuite({
            symbol: sym,
            lastPrice: latestPrice,
            candles: latestMarket.candles,
            bids: latestMarket.bids,
            asks: latestMarket.asks,
            activeNews: pickedNews,
            positions: latestPaper.positions,
            riskPerTradeUsd: latestCfg.riskPerTradeUsd,
            maxLeverage: latestCfg.maxLeverage,
            availableBalance: latestPaper.availableBalance,
            enablePartialTp: latestCfg.enablePartialTp,
            rescueMinImpact: latestCfg.rescueMinImpact,
            llmDecision: decision,
          });
          setSuite(llmSuite);
          setSelectedPlanIdx(0);
        }
      }
      setScanning(false);
    });
  };

  const hasValidPrice = Number.isFinite(ticker.lastPrice) && ticker.lastPrice > 0;

  // 当切换交易对、币安首帧价格到达、左侧选中新快讯、风控参数、DeepSeek 状态或持仓变化时，自动重算多套 AI 方案
  useEffect(() => {
    if (hasValidPrice) runScan(false);
  }, [
    activeSymbol,
    hasValidPrice,
    selectedNewsId,
    positions.length,
    autoConfig.riskPerTradeUsd,
    autoConfig.enablePartialTp,
    autoConfig.maxLeverage,
    deepSeekEnabled,
    deepSeekModel,
  ]);

  const activePlan = suite?.plans[selectedPlanIdx] ?? suite?.plans[0] ?? null;

  const handleExecutePlan = () => {
    if (!suite || !activePlan) return;

    if (activePlan.actionType === 'CLOSE_POSITION' && activePlan.targetPositionId) {
      closePosition(
        activePlan.targetPositionId,
        ticker.markPrice,
        `🤖 AI 方案执行：${activePlan.label}`
      );
      return;
    }

    const useFollow = Boolean(execPrefs.followWatchlist && linkedFollowSignal);
    const targetSymbol = useFollow && linkedFollowSignal ? linkedFollowSignal.symbol : suite.symbol;
    const targetSide = useFollow && linkedFollowSignal ? linkedFollowSignal.side : activePlan.side;
    const targetTicker = useMarketStore.getState().tickers[targetSymbol];

    const execPrice =
      !useFollow && activePlan.orderType === 'LIMIT'
        ? activePlan.entryPrice
        : targetSide === 'LONG'
          ? (asks[0]?.price ?? targetTicker?.lastPrice ?? ticker.lastPrice)
          : (bids[0]?.price ?? targetTicker?.lastPrice ?? ticker.lastPrice);

    const customLev = Math.max(1, Math.min(20, Math.round(execPrefs.leverage)));
    const notionalUsd =
      execPrefs.sizingMode === 'MARGIN'
        ? Math.max(10, execPrefs.marginUsd) * customLev
        : Math.max(10, execPrefs.notionalUsd);
    const customSize =
      execPrice > 0
        ? Math.max(0.001, Number((notionalUsd / execPrice).toFixed(4)))
        : activePlan.size;

    const prefLabel =
      execPrefs.preference === 'CONSERVATIVE'
        ? '稳健'
        : execPrefs.preference === 'AGGRESSIVE'
          ? '激进'
          : '均衡';

    placeOrder({
      symbol: targetSymbol,
      side: targetSide,
      type: useFollow ? 'MARKET' : activePlan.orderType,
      size: customSize,
      leverage: customLev,
      executionPrice: execPrice,
      takeProfit: activePlan.takeProfit,
      partialTpPrice: autoConfig.enablePartialTp ? activePlan.partialTpPrice : undefined,
      stopLoss: activePlan.stopLoss,
      source: 'AI_AGENT',
      aiReason:
        useFollow && linkedFollowSignal
          ? `[AI 跟进 · ${linkedFollowSignal.targetName} · ${prefLabel}] ${linkedFollowSignal.thesis}`
          : `[${activePlan.label} · ${prefLabel}] ${suite.newsUsed ? (suite.newsUsed.titleZh ?? suite.newsUsed.title) : suite.headline}`,
      triggerTitle:
        useFollow && linkedFollowSignal
          ? `AI 跟进 ${linkedFollowSignal.targetName} ${targetSide === 'LONG' ? '做多' : '做空'} ${targetSymbol}`
          : suite.newsUsed
            ? (suite.newsUsed.titleZh ?? suite.newsUsed.title)
            : suite.headline,
    });
  };

  const isCrisis = suite?.mode === 'CRISIS_RESCUE';

  return (
    <section
      className={cn(
        'flex min-h-0 flex-1 flex-col rounded-xl border p-3.5 transition-colors',
        isCrisis
          ? 'border-sell/50 bg-gradient-to-b from-sell/10 via-card to-card'
          : 'border-ai/35 bg-gradient-to-b from-ai/10 via-card to-card'
      )}
    >
      {/* 顶部栏：标题 + DeepSeek 接入按钮 + 执行配置 + 自动托管开关 */}
      <div className="mb-2.5 flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <div
            className={cn(
              'relative flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
              isCrisis ? 'bg-sell/20 text-sell' : 'bg-ai/20 text-ai'
            )}
          >
            {isCrisis ? <ShieldAlert className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-buy animate-pulse" />
          </div>
          <h2 className="flex items-center gap-1 truncate text-xs font-semibold text-foreground">
            {isCrisis ? 'AI 持仓救援' : 'AI 决策引擎'}
            <Sparkles className="h-3 w-3 shrink-0 text-ai" />
          </h2>
          <DeepSeekConfigModal onSaved={() => runScan(true)} />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowExecConfig((v) => !v)}
            title="自定义 AI 一键执行的交易偏好、保证金与杠杆"
            className={cn(
              'flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-medium ring-1 transition-all cursor-pointer font-tabular',
              showExecConfig
                ? 'bg-ai/20 text-ai ring-ai/50'
                : 'bg-secondary/80 text-foreground ring-border hover:bg-secondary'
            )}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>
              {execPrefs.sizingMode === 'MARGIN'
                ? `${execPrefs.marginUsd}U`
                : `${execPrefs.notionalUsd}U`}
              ·{execPrefs.leverage}x
            </span>
          </button>

          <button
            type="button"
            onClick={() => (autoRunning ? stopAuto() : startAuto())}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 transition-all cursor-pointer',
              autoRunning
                ? 'bg-buy/20 text-buy ring-buy/40'
                : 'bg-muted text-muted-foreground ring-input hover:text-foreground'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                autoRunning ? 'bg-buy animate-ping' : 'bg-muted-foreground'
              )}
            />
            {autoRunning ? '自动交易运行中' : '开启自动交易'}
          </button>
        </div>
      </div>

      {/* AI 一键执行个性化配置面板 */}
      {showExecConfig && (
        <div className="mb-2.5 space-y-2 rounded-lg border border-ai/35 bg-background/80 p-2.5 text-[11px] font-tabular">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">AI 一键执行配置（个人偏好）</span>
            <button
              type="button"
              onClick={() => setShowExecConfig(false)}
              className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 交易偏好 */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-muted-foreground">交易偏好</span>
            <div className="flex gap-1">
              {(
                [
                  { id: 'CONSERVATIVE', label: '稳健', idx: 1 },
                  { id: 'BALANCED', label: '均衡', idx: 0 },
                  { id: 'AGGRESSIVE', label: '激进', idx: 2 },
                ] as Array<{ id: AiTradePreference; label: string; idx: number }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    updateExecPrefs({ preference: item.id });
                    if (suite && suite.plans[item.idx]) setSelectedPlanIdx(item.idx);
                  }}
                  className={cn(
                    'rounded px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                    execPrefs.preference === item.id
                      ? 'bg-ai text-primary-foreground'
                      : 'bg-secondary text-muted-foreground hover:text-foreground'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 保证金 / 开仓金额 */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => updateExecPrefs({ sizingMode: 'MARGIN' })}
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] cursor-pointer',
                    execPrefs.sizingMode === 'MARGIN'
                      ? 'bg-secondary text-foreground font-medium'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  按保证金 (U)
                </button>
                <button
                  type="button"
                  onClick={() => updateExecPrefs({ sizingMode: 'NOTIONAL' })}
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px] cursor-pointer',
                    execPrefs.sizingMode === 'NOTIONAL'
                      ? 'bg-secondary text-foreground font-medium'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  按开仓金额 (U)
                </button>
              </div>
              <input
                type="number"
                min={10}
                step={50}
                value={execPrefs.sizingMode === 'MARGIN' ? execPrefs.marginUsd : execPrefs.notionalUsd}
                onChange={(e) => {
                  const val = Math.max(10, Number(e.target.value) || 10);
                  if (execPrefs.sizingMode === 'MARGIN') updateExecPrefs({ marginUsd: val });
                  else updateExecPrefs({ notionalUsd: val });
                }}
                className="w-20 rounded border border-border bg-card px-2 py-0.5 text-right text-[11px] text-foreground outline-none focus:border-ai"
              />
            </div>
            <div className="flex gap-1">
              {(execPrefs.sizingMode === 'MARGIN' ? [100, 300, 500, 1000] : [500, 1500, 3000, 5000]).map(
                (amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() =>
                      execPrefs.sizingMode === 'MARGIN'
                        ? updateExecPrefs({ marginUsd: amt })
                        : updateExecPrefs({ notionalUsd: amt })
                    }
                    className="flex-1 rounded bg-secondary/70 py-0.5 text-[10px] text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                  >
                    {amt}U
                  </button>
                )
              )}
            </div>
          </div>

          {/* 杠杆 */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-muted-foreground">杠杆倍数</span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={1}
                max={20}
                value={execPrefs.leverage}
                onChange={(e) => updateExecPrefs({ leverage: Number(e.target.value) })}
                className="w-24 accent-ai"
              />
              <span className="w-8 text-right font-semibold text-foreground">
                {execPrefs.leverage}x
              </span>
            </div>
          </div>

          {/* 跟进我的关注 */}
          <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
            <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
              <Star className="h-3 w-3 text-warning" />
              一键执行跟进「我的关注」开仓
            </span>
            <input
              type="checkbox"
              checked={execPrefs.followWatchlist}
              onChange={(e) => updateExecPrefs({ followWatchlist: e.target.checked })}
              className="accent-ai"
            />
          </label>
        </div>
      )}

      {/* 我的关注跟进联动提示条 */}
      {execPrefs.followWatchlist && linkedFollowSignal && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-[10.5px]">
          <div className="flex min-w-0 items-center gap-1.5">
            <Star className="h-3 w-3 shrink-0 text-warning" />
            <span className="truncate text-foreground">
              已联动关注：<strong>{linkedFollowSignal.targetName}</strong>{' '}
              <span className={linkedFollowSignal.side === 'LONG' ? 'text-buy' : 'text-sell'}>
                {linkedFollowSignal.side === 'LONG' ? '开多' : '开空'} {linkedFollowSignal.symbol.replace('USDT', '')}
              </span>
            </span>
          </div>
          {activeFollowSignalId && (
            <button
              type="button"
              onClick={() => setActiveFollowSignal(null)}
              title="取消联动该条关注信号"
              className="shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* 左侧情报联动锚点提示条 */}
      {activeNews && (
        <div
          className={cn(
            'mb-2.5 flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-[11px] ring-1',
            activeNews.sentiment === 'BEARISH'
              ? 'bg-sell/10 text-sell ring-sell/25'
              : activeNews.sentiment === 'BULLISH'
                ? 'bg-buy/10 text-buy ring-buy/25'
                : 'bg-muted/80 text-foreground/80 ring-border'
          )}
        >
          <Newspaper className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-80" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1 text-[10px] opacity-80">
              <span>当前融合情报 · {activeNews.tag}</span>
              <span className="font-tabular font-semibold">冲击度 {activeNews.impactScore}/10</span>
            </div>
            <p className="truncate font-medium">{getDisplayTitle(activeNews, newsLanguage)}</p>
          </div>
        </div>
      )}

      {/* 3 套应对方案切换胶囊 */}
      {suite && (
        <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-lg bg-muted/90 p-1 ring-1 ring-border">
          {suite.plans.map((p, idx) => {
            const active = idx === selectedPlanIdx;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPlanIdx(idx)}
                className={cn(
                  'relative rounded-md py-1 text-[11px] font-medium transition-colors cursor-pointer truncate px-1',
                  active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {active && (
                  <motion.span
                    layoutId="ai-plan-tab"
                    transition={springSnappy}
                    className={cn(
                      'absolute inset-0 rounded-md ring-1',
                      isCrisis
                        ? 'bg-sell/25 ring-sell/40'
                        : 'bg-ai/25 ring-ai/40'
                    )}
                  />
                )}
                <span className="relative z-10">{p.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 当前选中的方案详情卡 */}
      <AnimatePresence mode="wait">
        {suite && activePlan && (
          <motion.div
            key={`${suite.id}-${activePlan.id}`}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            transition={springGentle}
            className="rounded-lg border border-border bg-muted/75 p-3"
          >
            {/* DeepSeek 建议观望 (HOLD) 克制提示条 */}
            {suite.llmHoldAdvice && (
              <div className="mb-2 flex items-start gap-1.5 rounded-md bg-warning/15 px-2 py-1.5 text-[11px] text-warning ring-1 ring-warning/30">
                <BrainCircuit className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <strong>DeepSeek 建议观望：</strong>
                  {suite.llmHoldAdvice}
                </span>
              </div>
            )}

            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    'rounded px-2 py-0.5 text-[11px] font-semibold',
                    activePlan.actionType === 'CLOSE_POSITION'
                      ? 'bg-warning/20 text-warning ring-1 ring-warning/40'
                      : activePlan.side === 'LONG'
                        ? 'bg-buy/15 text-buy ring-1 ring-buy/30'
                        : 'bg-sell/15 text-sell ring-1 ring-sell/30'
                  )}
                >
                  {activePlan.actionType === 'CLOSE_POSITION'
                    ? '紧急平仓避险'
                    : `${activePlan.orderType === 'LIMIT' ? '限价' : '市价'}${
                        activePlan.side === 'LONG' ? '做多' : '做空'
                      } · ${activePlan.leverage}x`}
                </span>
                {suite.poweredBy === 'DEEPSEEK' && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-ai/15 px-1.5 py-0.5 text-[10px] font-medium text-ai">
                    <BrainCircuit className="h-2.5 w-2.5" />
                    DeepSeek{suite.llmLatencyMs ? ` ${(suite.llmLatencyMs / 1000).toFixed(1)}s` : ''}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium text-ai font-tabular">
                置信度 {suite.confidence}%
              </span>
            </div>

            <p className="mb-2 text-xs leading-relaxed text-foreground">{activePlan.summary}</p>

            <ul className="mb-2.5 space-y-1 text-[11px] text-muted-foreground">
              {activePlan.reasons.map((r, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-ai" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>

            {/* 方案核心参数（含 1R 落袋保本位与 ATR 动态止损） */}
            <div className="mb-2 grid grid-cols-4 gap-1.5 rounded-md bg-background/75 p-2 text-[11px] font-tabular">
              <div>
                <div className="text-[10px] text-muted-foreground/80">
                  {activePlan.orderType === 'LIMIT' ? '挂单价' : '参考价'}
                </div>
                <div className="font-medium text-foreground">
                  {formatPrice(activePlan.entryPrice, activeSymbol)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground/80">落袋50%</div>
                <div className="font-medium text-buy/90">
                  {activePlan.partialTpPrice
                    ? formatPrice(activePlan.partialTpPrice, activeSymbol)
                    : '--'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground/80">止盈 (TP)</div>
                <div className="font-medium text-buy">
                  {activePlan.takeProfit ? formatPrice(activePlan.takeProfit, activeSymbol) : '--'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-muted-foreground/80">
                  止损{activePlan.stopLossPct ? ` (${activePlan.stopLossPct}%)` : ''}
                </div>
                <div className="font-medium text-sell">
                  {activePlan.stopLoss ? formatPrice(activePlan.stopLoss, activeSymbol) : '--'}
                </div>
              </div>
            </div>

            {/* 逻辑证伪条件 */}
            <div className="mb-3 flex items-start gap-1.5 rounded bg-background/50 px-2 py-1.5 text-[10px] text-muted-foreground">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-warning/90" />
              <span>
                <strong className="text-foreground/80">失效条件：</strong>
                {activePlan.invalidation}
              </span>
            </div>

            {/* 执行与刷新按钮 */}
            <div className="flex gap-2">
              <motion.button
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={handleExecutePlan}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold text-foreground shadow-sm transition-colors cursor-pointer',
                  activePlan.actionType === 'CLOSE_POSITION'
                    ? 'bg-warning text-background hover:bg-warning'
                    : isCrisis
                      ? 'bg-sell hover:bg-sell'
                      : 'bg-ai hover:bg-ai'
                )}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>
                  {execPrefs.followWatchlist && linkedFollowSignal
                    ? `一键跟进「${linkedFollowSignal.targetName}」(${execPrefs.sizingMode === 'MARGIN' ? `${execPrefs.marginUsd}U` : `${execPrefs.notionalUsd}U`}·${execPrefs.leverage}x)`
                    : `一键执行「${activePlan.label}」(${execPrefs.sizingMode === 'MARGIN' ? `${execPrefs.marginUsd}U` : `${execPrefs.notionalUsd}U`}·${execPrefs.leverage}x)`}
                </span>
              </motion.button>

              <button
                type="button"
                onClick={() => runScan(true)}
                disabled={scanning}
                title="结合最新盘口与左侧情报重新推演方案（已接入 DeepSeek 时将重新请求模型）"
                className="flex items-center justify-center rounded-lg bg-secondary px-2.5 text-foreground/80 hover:bg-accent transition-colors cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', scanning && 'animate-spin')} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 快讯驱动自动交易控制台 */}
      <AutoTraderCard />
    </section>
  );
}
