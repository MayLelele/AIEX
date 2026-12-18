import { Fragment, Suspense, lazy, useEffect } from 'react';
import { Newspaper, PanelRightOpen } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AiCopilotPanel } from '@/features/ai-copilot';
import { useAutoTraderRunner } from '@/features/ai-copilot/autoTraderEngine';
import { useAiProRunner } from '@/shared/ai-pro/aiProExecution';
import { ChartPanel } from '@/features/chart-panel';
import { MarketHeader } from '@/features/market-header';
import { NewsPage, NewsRadarPanel } from '@/features/news-radar';
import { OrderbookPanel } from '@/features/orderbook';
import { PositionsPanel } from '@/features/positions';
import { TradePanel } from '@/features/trade-panel';
import { startMarketFeed, useMarketStore } from '@/shared/binance/marketStore';
import { getPageFromUrl, useLayoutStore } from '@/shared/layout/layoutStore';
import { cn } from '@/shared/lib/cn';
import { springSnappy } from '@/shared/motion/presets';
import { useNewsStore } from '@/shared/news-feed/newsStore';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { applyLchThemeToRoot, useThemeStore } from '@/shared/theme/themeStore';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/shared/ui/resizable';
import { useDefaultLayout } from 'react-resizable-panels';
import { WorkspaceNavigation } from './WorkspaceNavigation';

const HummingbirdLabPage = lazy(() =>
  import('@/features/hummingbird-lab').then((m) => ({ default: m.HummingbirdLabPage }))
);
const NeuralBrainPage = lazy(() =>
  import('@/features/neural-brain').then((m) => ({ default: m.NeuralBrainPage }))
);
const BacktestLabPage = lazy(() =>
  import('@/features/backtest-lab').then((m) => ({ default: m.BacktestLabPage }))
);
const AiProStudioPage = lazy(() =>
  import('@/features/ai-pro-studio').then((m) => ({ default: m.AiProStudioPage }))
);
const AiAccountRiskPage = lazy(() =>
  import('@/features/ai-account-risk').then((m) => ({ default: m.AiAccountRiskPage }))
);

const TOOL_PAGES = {
  aipro: { Component: AiProStudioPage, loadingText: '正在加载 AI 策略工作室...' },
  accounts: { Component: AiAccountRiskPage, loadingText: '正在加载 AI 资金子账户与风控中心...' },
  lab: { Component: HummingbirdLabPage, loadingText: '正在初始化 Three.js 3D 数字蜂鸟场景...' },
  brain: { Component: NeuralBrainPage, loadingText: '正在唤醒 3D AI 神经中枢...' },
  backtest: { Component: BacktestLabPage, loadingText: '正在加载量化策略回测实验室...' },
};

export function App() {
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const reconnectNonce = useMarketStore((s) => s.reconnectNonce);
  const lastToast = usePaperStore((s) => s.lastToast);
  const clearToast = usePaperStore((s) => s.clearToast);

  const activePage = useLayoutStore((s) => s.activePage);
  const modules = useLayoutStore((s) => s.modules);
  const newsCollapsed = useLayoutStore((s) => s.newsCollapsed);
  const setNewsCollapsed = useLayoutStore((s) => s.setNewsCollapsed);
  const isTradingPage = activePage === 'terminal';
  const shouldRefreshNews = modules.news || activePage === 'news';
  const tool = isTradingPage || activePage === 'news' ? null : TOOL_PAGES[activePage];

  // 在应用顶层常驻运行自动交易引擎，切换「交易台 / AI 策略 / AI 大脑 / 3D 蜂鸟」时不中断盯盘
  useAutoTraderRunner();
  useAiProRunner();

  const topPanels = [
    modules.chart
      ? { id: 'chart', weight: 74, minSize: '320px', element: <ChartPanel /> }
      : null,
    modules.orderbook
      ? { id: 'orderbook', weight: 26, minSize: '200px', element: <OrderbookPanel /> }
      : null,
  ].filter((p): p is NonNullable<typeof p> => p !== null);

  const hasNewsSidebar = modules.news && !newsCollapsed;
  const showCollapsedNewsRail = modules.news && newsCollapsed;
  const hasTopRow = topPanels.length > 0;
  const hasPositions = modules.positions;
  const hasMainArea = hasTopRow || hasPositions;
  const hasRightSidebar = modules.aiCopilot || modules.tradePanel;

  // 外层三列通栏权重：左侧行情+持仓主区(50) | 中间快讯通栏(26) | 右侧 AI 决策通栏(24)
  const outerCols = [
    hasMainArea ? { id: 'main-area', weight: 50 } : null,
    hasNewsSidebar ? { id: 'news-sidebar', weight: 26 } : null,
    hasRightSidebar ? { id: 'ai-sidebar', weight: 24 } : null,
  ].filter((c): c is NonNullable<typeof c> => c !== null);

  const totalOuterWeight = outerCols.reduce((acc, c) => acc + c.weight, 0) || 1;
  const outerSizeMap = Object.fromEntries(
    outerCols.map((c, idx) => {
      if (idx === outerCols.length - 1) {
        const prevSum = outerCols
          .slice(0, -1)
          .reduce((acc, item) => acc + Math.round((item.weight / totalOuterWeight) * 100), 0);
        return [c.id, String(100 - prevSum)];
      }
      return [c.id, String(Math.round((c.weight / totalOuterWeight) * 100))];
    })
  );

  const totalTopWeight = topPanels.reduce((acc, p) => acc + p.weight, 0);
  const topSizes = topPanels.map((p, idx) => {
    if (idx === topPanels.length - 1) {
      const prevSum = topPanels
        .slice(0, -1)
        .reduce((acc, item) => acc + Math.round((item.weight / totalTopWeight) * 100), 0);
      return String(100 - prevSum);
    }
    return String(Math.round((p.weight / totalTopWeight) * 100));
  });

  const outerId = `ai-futures-layout-outer-v4:${hasMainArea ? 'm' : ''}${hasNewsSidebar ? 'n' : ''}${hasRightSidebar ? 'r' : ''}`;
  const rowsId = `ai-futures-layout-rows-v3:${hasTopRow ? 't' : ''}${hasPositions ? 'p' : ''}`;
  const colsId = `ai-futures-layout-cols-v3:${topPanels.map((p) => p.id).join('-') || 'none'}`;

  // 各分栏尺寸按当前可见模块组合自动记忆到 localStorage，切换模块不冲突
  const outerLayout = useDefaultLayout({ id: outerId, storage: localStorage });
  const rowsLayout = useDefaultLayout({ id: rowsId, storage: localStorage });
  const colsLayout = useDefaultLayout({ id: colsId, storage: localStorage });

  // 首次挂载同步应用持久化的 LCH 主题色
  useEffect(() => {
    applyLchThemeToRoot(useThemeStore.getState().tokens, false);
  }, []);

  // 始终直连币安实时行情流（断线自动重连）
  useEffect(() => {
    return startMarketFeed(activeSymbol);
  }, [activeSymbol, reconnectNonce]);

  useEffect(() => {
    if (!shouldRefreshNews) return;
    const { fetchRealNews, fetchRealCalendar } = useNewsStore.getState();
    void fetchRealNews();
    void fetchRealCalendar();
    const timer = window.setInterval(() => void fetchRealNews(), 30_000);
    return () => window.clearInterval(timer);
  }, [shouldRefreshNews]);

  useEffect(() => {
    const syncPageFromUrl = () => useLayoutStore.setState({ activePage: getPageFromUrl() });
    window.addEventListener('popstate', syncPageFromUrl);
    return () => window.removeEventListener('popstate', syncPageFromUrl);
  }, []);

  // 自动消散成交通知 Toast
  useEffect(() => {
    if (!lastToast) return;
    const t = setTimeout(() => clearToast(), 3200);
    return () => clearTimeout(t);
  }, [lastToast, clearToast]);

  return (
    <div className="grid h-screen grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background text-foreground">
      <div className="col-span-full min-w-0">
        <MarketHeader />
      </div>

      <WorkspaceNavigation />

      {activePage === 'news' && (
        <div className="col-start-2 row-start-2 min-h-0 min-w-0">
          <NewsPage />
        </div>
      )}

      {tool && (
        <div className="col-start-2 row-start-2 flex min-h-0 min-w-0 flex-col">
          <Suspense
            fallback={
              <main className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                {tool.loadingText}
              </main>
            }
          >
            <tool.Component />
          </Suspense>
        </div>
      )}

      {/* 顶部浮动实时撮合通知 */}
      <div className="pointer-events-none fixed top-16 right-4 z-50">
        <AnimatePresence>
          {lastToast && (
            <motion.div
              key={lastToast.id}
              initial={{ opacity: 0, y: -12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.95 }}
              transition={springSnappy}
              className={cn(
                'pointer-events-auto rounded-lg border px-3.5 py-2 text-xs font-medium shadow-xl backdrop-blur-md',
                lastToast.tone === 'emerald' &&
                  'border-buy/40 bg-popover/95 text-buy',
                lastToast.tone === 'rose' && 'border-sell/40 bg-popover/95 text-sell',
                lastToast.tone === 'indigo' &&
                  'border-ai/40 bg-popover/95 text-ai'
              )}
            >
              {lastToast.message}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/*
        主工作台可拖拽布局：
        - 外层左右分栏：左侧交易主区（行情+持仓）/ 右侧通栏（AI 多方案决策引擎 + 手动下单）
        - 左侧上下分栏：顶部交易区（情报雷达 ➔ K 线主图 ➔ 盘口深度）/ 底部持仓与历史区
        - 双击任意手柄可恢复默认尺寸
      */}
      <main
        inert={!isTradingPage}
        className={cn(
          'col-start-2 row-start-2 mx-auto flex min-h-0 w-full max-w-[1920px] gap-2 p-3',
          !isTradingPage && 'invisible'
        )}
      >
        <div className="min-h-0 min-w-0 flex-1">
          <ResizablePanelGroup
            key={outerId}
            id={outerId}
            orientation="horizontal"
            defaultLayout={outerLayout.defaultLayout}
            onLayoutChanged={outerLayout.onLayoutChanged}
          >
          {/* 左侧主区：上行情区（K 线 + 盘口）+ 下持仓与历史节点区 */}
          {hasMainArea && (
            <ResizablePanel
              id="main-area"
              defaultSize={outerSizeMap['main-area']}
              minSize="36"
            >
              <ResizablePanelGroup
                key={rowsId}
                id={rowsId}
                orientation="vertical"
                defaultLayout={rowsLayout.defaultLayout}
                onLayoutChanged={rowsLayout.onLayoutChanged}
              >
                {hasTopRow && (
                  <ResizablePanel
                    id="workspace"
                    defaultSize={hasPositions ? '64' : '100'}
                    minSize="30"
                  >
                    <ResizablePanelGroup
                      key={colsId}
                      id={colsId}
                      orientation="horizontal"
                      defaultLayout={colsLayout.defaultLayout}
                      onLayoutChanged={colsLayout.onLayoutChanged}
                    >
                      {topPanels.map((panel, idx) => (
                        <Fragment key={panel.id}>
                          {idx > 0 && <ResizableHandle />}
                          <ResizablePanel
                            id={panel.id}
                            defaultSize={topSizes[idx]}
                            minSize={panel.minSize}
                          >
                            {panel.element}
                          </ResizablePanel>
                        </Fragment>
                      ))}
                    </ResizablePanelGroup>
                  </ResizablePanel>
                )}

                {hasTopRow && hasPositions && <ResizableHandle />}

                {/* 底部持仓、挂单与成交历史 */}
                {hasPositions && (
                  <ResizablePanel
                    id="positions"
                    defaultSize={hasTopRow ? '36' : '100'}
                    minSize="140px"
                  >
                    <PositionsPanel />
                  </ResizablePanel>
                )}
              </ResizablePanelGroup>
            </ResizablePanel>
          )}

          {hasMainArea && (hasNewsSidebar || hasRightSidebar) && <ResizableHandle />}

          {/* 中间通栏（紧贴 AI 决策引擎左侧）：实时快讯 / 经济日历 / 聪明钱 */}
          {hasNewsSidebar && (
            <ResizablePanel
              id="news-sidebar"
              defaultSize={outerSizeMap['news-sidebar']}
              minSize="240px"
            >
              <NewsRadarPanel />
            </ResizablePanel>
          )}

          {hasNewsSidebar && hasRightSidebar && <ResizableHandle />}

          {/* 右侧通栏：AI 多方案决策引擎 + 手动合约下单（贯穿全高） */}
          {hasRightSidebar && (
            <ResizablePanel
              id="ai-sidebar"
              defaultSize={outerSizeMap['ai-sidebar']}
              minSize="300px"
            >
              <div className="flex h-full flex-col gap-3 overflow-y-auto pr-0.5">
                {modules.aiCopilot && <AiCopilotPanel />}
                {modules.tradePanel && <TradePanel />}
              </div>
            </ResizablePanel>
          )}
          </ResizablePanelGroup>
        </div>

        {/* 资讯面板折叠态：极窄竖向展开条，不遮挡 K 线与盘口视野 */}
        {showCollapsedNewsRail && (
          <button
            type="button"
            onClick={() => setNewsCollapsed(false)}
            title="展开快讯 / 日历 / 聪明钱面板"
            className="group flex w-9 shrink-0 flex-col items-center justify-between rounded-xl border border-border bg-card py-3 text-muted-foreground transition-colors hover:border-buy/40 hover:bg-secondary/60 hover:text-foreground cursor-pointer"
          >
            <PanelRightOpen className="h-4 w-4 text-buy transition-transform group-hover:scale-110" />
            <div className="flex flex-col items-center gap-2">
              <Newspaper className="h-3.5 w-3.5 text-buy/80" />
              <span
                className="text-[11px] font-medium tracking-widest"
                style={{ writingMode: 'vertical-rl' }}
              >
                快讯 · 资讯
              </span>
            </div>
            <span className="h-1.5 w-1.5 rounded-full bg-buy/80" />
          </button>
        )}
      </main>
    </div>
  );
}
