import { PanelSkeleton } from '@/shared/ui/PanelSkeleton';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { GlassToaster, toast } from '@/components/liquid-glass';
import { TradeAssistant, useAutoTraderRunner, useAutoTraderStore } from '@/features/ai-copilot';
import { ChartWorkspace } from '@/features/chart-panel';
import { startMarketFeed } from '@/shared/binance/marketStore';
import { getPageFromUrl, useLayoutStore } from '@/shared/layout/layoutStore';
import { useNewsStore } from '@/shared/news-feed/newsStore';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { listenForTradeSounds } from '@/shared/paper-engine/tradeSounds';
import { useSmartMoneyStore } from '@/shared/smart-money/smartMoneyStore';
import { applyLchThemeToRoot, useThemeStore } from '@/shared/theme/themeStore';
import { MarketHeader, WorkspaceSettings } from '@/features/market-header';
import { WorkspaceNavigation } from './WorkspaceNavigation';

import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { useAiProRunner } from '@/shared/ai-pro/aiProExecution';

const StrategyStudio = lazy(() => import('@/features/ai-pro-studio').then(m => ({ default: m.AiProStudioPage })));
const RiskCenter = lazy(() => import('@/features/ai-account-risk').then(m => ({ default: m.AiAccountRiskPage })));
const FollowFeed = lazy(() => import('@/features/news-radar').then(m => ({ default: m.MyWatchlistSection })));
const EtfRadarPanel = lazy(() => import('@/features/etf-radar').then(m => ({ default: m.EtfRadarPanel })));
const AbsorptionTapePanel = lazy(() => import('@/features/liquidity-sniper').then(m => ({ default: m.AbsorptionTapePanel })));
const SniperConsolePanel = lazy(() => import('@/features/liquidity-sniper').then(m => ({ default: m.SniperConsolePanel })));
const NewsRadarPanel = lazy(() => import('@/features/news-radar').then(m => ({ default: m.NewsRadarPanel })));
const OrderbookPanel = lazy(() => import('@/features/orderbook').then(m => ({ default: m.OrderbookPanel })));
const RecentTradesPanel = lazy(() => import('@/features/orderbook').then(m => ({ default: m.RecentTradesPanel })));
const PositionsPanel = lazy(() => import('@/features/positions').then(m => ({ default: m.PositionsPanel })));
const TradingControlPanel = lazy(() => import('./TradingControlPanel').then(m => ({ default: m.TradingControlPanel })));

const HummingbirdLabPage = lazy(() =>
  import('@/features/hummingbird-lab').then((m) => ({ default: m.HummingbirdLabPage }))
);
const NeuralBrainPage = lazy(() =>
  import('@/features/neural-brain').then((m) => ({ default: m.NeuralBrainPage }))
);
const BacktestLabPage = lazy(() =>
  import('@/features/backtest-lab').then((m) => ({ default: m.BacktestLabPage }))
);

const MarketDataPage = lazy(() =>
  import('@/features/market-data').then((m) => ({ default: m.MarketDataPage }))
);

const TOOL_PAGES = {
  lab: { Component: HummingbirdLabPage, loadingText: '正在初始化 Three.js 3D 数字蜂鸟场景...' },
  brain: { Component: NeuralBrainPage, loadingText: '正在唤醒 3D AI 神经中枢...' },
  backtest: { Component: BacktestLabPage, loadingText: '正在加载量化策略回测实验室...' },
};

export function App() {
  useEffect(listenForTradeSounds, []);

  const lastToast = usePaperStore((s) => s.lastToast);
  const clearToast = usePaperStore((s) => s.clearToast);

  const activePage = useLayoutStore((s) => s.activePage);
  const showPointerOutlines = useLayoutStore((s) => s.showPointerOutlines);
  const accountVisible = useLayoutStore(s=>s.workspaceExtras.includes('account'));
  const isTradingPage = activePage === 'terminal';
  const autoNeedsNews = useAutoTraderStore(s => s.running && s.config.enableMacroHunter);
  const autoNeedsConsensus = useAutoTraderStore(s => s.running && s.config.enableSmartMoney);
  const [deskFeeds,setDeskFeeds]=useState({news:false,smart:false});
  const shouldRefreshNews = deskFeeds.news || autoNeedsNews;
  const shouldRefreshSmartMoney = deskFeeds.smart || autoNeedsConsensus;
  const tool = isTradingPage || activePage === 'history'
    ? null
    : TOOL_PAGES[activePage];

  // 在应用顶层常驻运行自动交易引擎，切换「交易台 / AI 大脑 / 3D 蜂鸟」时不中断盯盘
  useEffect(() => {
    function syncHalt() {
      const aiHalted = useAiProStore.getState().killSwitchActive;
      if (usePaperStore.getState().aiHalted !== aiHalted) usePaperStore.setState({ aiHalted });
      const trader = useAutoTraderStore.getState();
      if (aiHalted && trader.running) trader.stop('账户风控已熔断');
    }
    syncHalt();
    const offRisk = useAiProStore.subscribe(syncHalt);
    const offTrader = useAutoTraderStore.subscribe(syncHalt);
    return () => { offRisk(); offTrader(); };
  }, []);
  useAutoTraderRunner();
  useAiProRunner();

  const dockPanels = useMemo(
    () => ({
      orderbook: <OrderbookPanel />,
      recentTrades: <RecentTradesPanel />,
      positions: <PositionsPanel view="positions" />,
      orders: <PositionsPanel view="orders" />,
      history: <PositionsPanel view="history" />,
      news: <NewsRadarPanel view="news" />,
      calendar: <NewsRadarPanel view="calendar" />,
      smartmoney: <NewsRadarPanel view="smartmoney" />,
      etf: <EtfRadarPanel />,
      marketData: <MarketDataPage />,
      absorptionTape: <AbsorptionTapePanel />,
      strategyStudio: <div className="h-full overflow-auto"><StrategyStudio /></div>,
      riskCenter: <RiskCenter />,
      followFeed: <FollowFeed />,
      sniperConsole: <SniperConsolePanel />,
      auto: <TradingControlPanel view="auto" />,
      aiCopilot: <TradingControlPanel view="aiCopilot" />,
      tradePanel: <TradingControlPanel view="tradePanel" />,
    }),
    []
  );

  // 首次挂载同步应用持久化的 LCH 主题色
  useEffect(() => {
    applyLchThemeToRoot(useThemeStore.getState().tokens, false);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.pointerOutlines = showPointerOutlines ? 'on' : 'off';
  }, [showPointerOutlines]);

  useEffect(() => {
    const { dataset } = document.documentElement;
    const markPointerInput = () => { dataset.inputModality = 'pointer'; };
    const markKeyboardInput = (event: KeyboardEvent) => {
      // Shortcuts should not reveal a focus ring on the last pointer target.
      if (event.isComposing || !['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      if (event.key !== 'Tab' && event.target instanceof HTMLElement
        && (event.target.isContentEditable || event.target.matches('input, textarea, select'))) return;
      dataset.inputModality = 'keyboard';
    };
    window.addEventListener('pointerdown', markPointerInput, true);
    window.addEventListener('keydown', markKeyboardInput, true);
    return () => {
      window.removeEventListener('pointerdown', markPointerInput, true);
      window.removeEventListener('keydown', markKeyboardInput, true);
    };
  }, []);

  // 始终直连币安实时行情流（断线自动重连）
  useEffect(startMarketFeed, []);

  useEffect(() => {
    if (!shouldRefreshNews) return;
    const { fetchRealNews, fetchRealCalendar } = useNewsStore.getState();
    void fetchRealNews();
    void fetchRealCalendar();
    const timer = window.setInterval(() => void fetchRealNews(), 10_000);
    return () => window.clearInterval(timer);
  }, [shouldRefreshNews]);

  useEffect(() => {
    if (!shouldRefreshSmartMoney) return;
    const { fetchSmartMoney } = useSmartMoneyStore.getState();
    void fetchSmartMoney();
    const timer = window.setInterval(() => void fetchSmartMoney(), 60_000);
    return () => window.clearInterval(timer);
  }, [shouldRefreshSmartMoney]);

  useEffect(() => {
    const syncPageFromUrl = () => useLayoutStore.setState({ activePage: getPageFromUrl() });
    window.addEventListener('popstate', syncPageFromUrl);
    return () => window.removeEventListener('popstate', syncPageFromUrl);
  }, []);

  // 将模拟撮合引擎通知（开仓、平仓、止盈止损、利润守护者、划转）转发至右上角 Liquid Glass Toast
  const handledToastId = useRef<string | null>(null);
  useEffect(() => {
    if (!lastToast) return;
    if (handledToastId.current !== lastToast.id) {
      handledToastId.current = lastToast.id;
      const sepIdx = lastToast.message.indexOf(' · ');
      const title = sepIdx > 0 ? lastToast.message.slice(0, sepIdx) : lastToast.message;
      const description = sepIdx > 0 ? lastToast.message.slice(sepIdx + 3) : undefined;
      const type =
        lastToast.tone === 'emerald'
          ? 'success'
          : lastToast.tone === 'rose'
            ? 'error'
            : 'info';
      toast(title, {
        id: lastToast.id,
        description,
        type,
        duration: 3800,
      });
    }
    clearToast();
  }, [lastToast, clearToast]);

  return (
    <div className="workspace-shell grid h-dvh grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background text-foreground">
      <ChartWorkspace extras={dockPanels} onFeeds={setDeskFeeds} trade={dockPanels.tradePanel} ai={dockPanels.aiCopilot} auto={dockPanels.auto} positions={dockPanels.positions}
        navigation={<WorkspaceNavigation />} settings={<WorkspaceSettings />}
        account={<MarketHeader compact={!accountVisible} />} />

      {activePage === 'history' && (
        <main aria-label="交易记录" className="col-start-1 row-start-2 min-h-0 min-w-0 p-3">
          <Suspense fallback={<PanelSkeleton shape="dashboard" label="正在加载交易记录" />}>
            <PositionsPanel view="history" fullPage />
          </Suspense>
        </main>
      )}

      {tool && (
        <div className="col-start-1 row-start-2 flex min-h-0 min-w-0 flex-col">
          <Suspense fallback={<PanelSkeleton shape={activePage === 'backtest' ? 'dashboard' : 'nodes'} label={tool.loadingText} />}>
            <tool.Component />
          </Suspense>
        </div>
      )}

      <TradeAssistant />

      {/* 右上角 Liquid Glass 实时撮合与风控通知栈 */}
      <GlassToaster
        side="top"
        align="end"
        title="交易通知"
        labels={{ less: '收起', clear: '清空' }}
        pendingAnnouncement="处理中"
        aria-label="交易与风控通知"
      />
    </div>
  );
}
