import { PanelSkeleton } from '@/shared/ui/PanelSkeleton';
import { ChartStudio, type StudioWorkspace } from './ChartStudio';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { usePositionSelection } from '@/shared/paper-engine/positionSelection';
import { useEffect, useState } from 'react';
import { CandlestickChart, TrendingUp } from 'lucide-react';
import { useMarketStore } from '@/shared/binance/marketStore';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';
import { cn } from '@/shared/lib/cn';
import { useLayoutStore } from '@/shared/layout/layoutStore';
import { BinanceChart, type ChartStyle } from './BinanceChart';
import { type ChartAsset, findChartAsset } from './chartAssets';
import { ChartQuote } from './ChartQuote';
import { SymbolSelector } from './SymbolSelector';
import { useTradingViewChart } from './useTradingViewChart';

const CHART_STYLE_STORAGE_KEY = 'ai-futures-chart-style';

export type ChartInterval = '1' | '5' | '15' | '60' | '240' | 'D';

const INTERVAL_OPTIONS: Array<{ value: ChartInterval; label: string }> = [
  { value: '1', label: '1m' },
  { value: '5', label: '5m' },
  { value: '15', label: '15m' },
  { value: '60', label: '1h' },
  { value: '240', label: '4h' },
  { value: 'D', label: '1D' },
];

const BINANCE_INTERVAL: Record<ChartInterval, BinanceChartInterval> = {
  '1': '1m',
  '5': '5m',
  '15': '15m',
  '60': '1h',
  '240': '4h',
  D: '1d',
};

export function ChartPanel({ workspace }: { workspace?: StudioWorkspace }) {
  const activeSymbol = useMarketStore((s) => s.activeSymbol);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);

  const [localPeriod, setLocalPeriod] = useState<ChartInterval>('15');
  const interval = workspace?.period ?? localPeriod;
  const setInterval = workspace?.changePeriod ?? setLocalPeriod;
  const [selectedAssetId, setSelectedAssetId] = useState<string>(activeSymbol);
  const [chartStyle, setChartStyle] = useState<ChartStyle>(() => {
    if (typeof window === 'undefined') return 'candles';
    const saved = localStorage.getItem(CHART_STYLE_STORAGE_KEY);
    return saved === 'area' || (workspace && (saved === 'line' || saved === 'hollow' || saved === 'smooth' || saved === 'step' || saved === 'bars')) ? saved : 'candles';
  });
  // 若外部切换了核心交易币种，同步主图选中项
  useEffect(() => {
    setSelectedAssetId(activeSymbol);
  }, [activeSymbol]);

  const selection = usePositionSelection(s => s.selected);
  useEffect(() => {
    if (selection) setSelectedAssetId(selection.symbol);
  }, [selection]);

  const activeAsset = workspace?.asset ?? findChartAsset(selectedAssetId);
  const external = activeAsset.category !== 'crypto';
  const marketName = activeAsset.category === 'stock' ? '美股' : '现货';

  const handleSelectAsset = (asset: ChartAsset) => {
    if (workspace) return workspace.select(asset);
    setSelectedAssetId(asset.id);
    if (asset.coreSymbol && asset.coreSymbol !== activeSymbol) {
      setActiveSymbol(asset.coreSymbol);
    }
  };

  const selectChartStyle = (next: ChartStyle) => {
    setChartStyle(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(CHART_STYLE_STORAGE_KEY, next);
    }
  };

  const active = useLayoutStore((s) => s.activePage === 'terminal');
  const { hostRef, colors, status } = useTradingViewChart(activeAsset.tvSymbol, interval, external);

  // 数字键 1~6 按位置快捷切换 K 线周期（1→1m, 2→5m, 3→15m, 4→1h, 5→4h, 6→1D）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (!active) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const idx = Number(e.key) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < INTERVAL_OPTIONS.length) {
        setInterval(INTERVAL_OPTIONS[idx].value);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, setInterval]);

  if (workspace && activeAsset.binanceSymbol) {
    return <ChartStudio key={workspace.id} workspace={workspace} style={chartStyle} setStyle={selectChartStyle} colors={colors} active={active}/>;
  }
  return (
    <section className="@container flex h-full flex-col overflow-hidden">
      <div data-chart-drag="" className="flex shrink-0 cursor-grab items-center gap-2 border-b border-border pl-2 pr-2 py-2">
        <div className="flex shrink-0 items-center gap-3">
          <div className="justify-self-start">
            <SymbolSelector value={activeAsset} onChange={handleSelectAsset} />
          </div>
          {activeAsset.binanceSymbol && <div className="hidden @[710px]:block"><ChartQuote key={activeAsset.id} asset={activeAsset} active={active} /></div>}
        </div>
        <div className="flex min-w-0 items-center gap-2 overflow-x-auto [scrollbar-width:none] text-xs">
          <GlassTabs
            aria-label="K 线周期"
            size="sm"
            className="font-tabular [&_[role=radio]]:px-2"
            value={interval}
            options={INTERVAL_OPTIONS.map((option, index) => ({
              value: option.value,
              label: <span title={`切换到 ${option.label} 周期 (快捷键 ${index + 1})`}>{option.label}</span>,
            }))}
            onValueChange={setInterval}
          />
          {!external && <GlassTabs<ChartStyle>
            aria-label="图表类型"
            size="sm"
            className="[&_[role=radio]]:px-2"
            value={chartStyle}
            onValueChange={selectChartStyle}
            options={[
              { value: 'candles', label: <CandlestickChart aria-hidden />, 'aria-label': '切换为蜡烛图' },
              { value: 'area', label: <TrendingUp aria-hidden />, 'aria-label': '切换为曲线图' },
            ]}
          />}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 w-full overflow-hidden bg-card">
        {!external && activeAsset.binanceSymbol && (
          <BinanceChart
            symbol={activeAsset.binanceSymbol}
            interval={BINANCE_INTERVAL[interval]}
            chartStyle={chartStyle}
            active={active}
            colors={colors}
          />
        )}
        {external && (
          <>
            {/* 向外扩 1px，裁掉 TradingView iframe 文档自带的边框 */}
            <div
              ref={hostRef}
              inert={status !== 'ready'}
              className={cn('absolute -inset-px bg-card', status !== 'ready' && 'invisible')}
            />
            {status !== 'ready' && status !== 'fallback' && <PanelSkeleton shape="chart" label="正在加载 K 线" className="absolute inset-0 z-[9] bg-card" />}
            {status !== 'ready' && (
              <div
                role="status"
                className="pointer-events-none absolute z-10 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-muted-foreground"
              >
                {status === 'fallback'
                  ? `${activeAsset.label} ${marketName}行情暂不可用，正在重连`
                  : `正在加载 ${activeAsset.label} ${marketName} K 线…`}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
