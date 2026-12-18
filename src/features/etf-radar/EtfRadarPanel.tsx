import { PanelSkeleton } from '@/shared/ui/PanelSkeleton';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ExternalLink, Landmark, Newspaper, RefreshCw } from 'lucide-react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { cn } from '@/shared/lib/cn';
import { useNewsStore, type NewsItem } from '@/shared/news-feed/newsStore';
import {
  ETF_ISSUERS,
  fetchEtfDataset,
  formatUsdCompact,
  getCachedEtfDataset,
  type EtfDataset,
  type EtfSession,
} from './etfData';

type WindowDays = 7 | 14 | 30 | 60;
type SubTab = 'issuers' | 'news';
type SortMode = 'active' | 'inflow' | 'outflow' | 'cumulative';

const WINDOWS: WindowDays[] = [7, 14, 30, 60];
const ETF_NEWS_RE = /\betf\b|ibit|fbtc|gbtc|bitb|arkb|blackrock|fidelity|grayscale|vaneck|贝莱德|富达|灰度|现货\s*etf|机构资金|资金流入|资金流出|sec/i;

function formatRelativeTime(ts: number) {
  const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}小时前`;
  return `${Math.floor(diffHr / 24)}天前`;
}

function formatPrice(n?: number) {
  if (!n || !Number.isFinite(n)) return '—';
  return '$' + Math.round(n).toLocaleString('en-US');
}

/**
 * 双向镜像资金流向图（零轴上方总流入绿柱 + 零轴下方总流出红柱）叠加 BTC 价格曲线
 */
function DualFlowChart({
  sessions,
  selectedDate,
  onSelectDate,
}: {
  sessions: EtfSession[];
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!sessions.length) return null;

  const W = 360;
  const H = 148;
  const padL = 44;
  const padR = 42;
  const padT = 14;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const midY = padT + plotH * 0.52;

  const maxFlow = Math.max(
    1,
    ...sessions.map((s) => Math.max(s.grossInflow, s.grossOutflow)),
  );
  const halfUp = midY - padT;
  const halfDown = padT + plotH - midY;

  const btcPrices = sessions.map((s) => s.btcCloseUsd).filter((v): v is number => v !== undefined);
  const minBtc = btcPrices.length ? Math.min(...btcPrices) : 0;
  const maxBtc = btcPrices.length ? Math.max(...btcPrices) : 1;
  const btcSpan = Math.max(1, maxBtc - minBtc);

  const step = plotW / sessions.length;
  const barW = Math.max(2.5, Math.min(11, step * 0.62));

  const xAt = (i: number) => padL + step * (i + 0.5);
  const yBtc = (price: number) => padT + plotH - ((price - minBtc) / btcSpan) * (plotH - 8) - 4;

  const btcPath = sessions
    .map((s, i) => (s.btcCloseUsd !== undefined ? `${xAt(i).toFixed(1)} ${yBtc(s.btcCloseUsd).toFixed(1)}` : null))
    .filter(Boolean)
    .reduce((acc, pt) => (acc ? `${acc} L${pt}` : `M${pt}`), '');

  const activeIdx =
    hoverIdx !== null
      ? hoverIdx
      : selectedDate
        ? Math.max(0, sessions.findIndex((s) => s.date === selectedDate))
        : sessions.length - 1;
  const active = sessions[activeIdx] ?? sessions[sessions.length - 1];

  return (
    <div className="rounded-lg border border-border bg-muted/75 p-3">
      {/* 悬停/选中交易日实时摘要条 */}
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-tabular text-[10.5px]">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-foreground">{active.date.slice(5)}</span>
          {active.btcCloseUsd !== undefined && (
            <span className="rounded bg-ai/12 px-1.5 py-[1px] font-medium text-ai">
              BTC {formatPrice(active.btcCloseUsd)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[10px]">
          <span className="text-buy">流入 {formatUsdCompact(active.grossInflow, true)}</span>
          <span className="text-sell">流出 {formatUsdCompact(-active.grossOutflow)}</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[148px] w-full select-none overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* 水平参考线与零轴 */}
        <line x1={padL} y1={padT} x2={W - padR} y2={padT} stroke="var(--border)" strokeOpacity=".45" strokeDasharray="2 3" />
        <line x1={padL} y1={midY} x2={W - padR} y2={midY} stroke="var(--border)" strokeWidth="1" />
        <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="var(--border)" strokeOpacity=".45" strokeDasharray="2 3" />

        {/* 左轴资金流刻度 */}
        <text x={padL - 4} y={padT + 4} textAnchor="end" fontSize="8.5" fill="var(--buy)" className="font-tabular">
          +{formatUsdCompact(maxFlow).replace('$', '')}
        </text>
        <text x={padL - 4} y={midY + 3} textAnchor="end" fontSize="8.5" fill="var(--muted-foreground)" className="font-tabular">
          0
        </text>
        <text x={padL - 4} y={padT + plotH} textAnchor="end" fontSize="8.5" fill="var(--sell)" className="font-tabular">
          -{formatUsdCompact(maxFlow).replace('$', '')}
        </text>

        {/* 右轴 BTC 价格刻度 */}
        {btcPrices.length > 0 && (
          <>
            <text x={W - padR + 4} y={padT + 4} textAnchor="start" fontSize="8.5" fill="var(--ai)" className="font-tabular">
              {(maxBtc / 1000).toFixed(1)}k
            </text>
            <text x={W - padR + 4} y={padT + plotH} textAnchor="start" fontSize="8.5" fill="var(--ai)" opacity=".75" className="font-tabular">
              {(minBtc / 1000).toFixed(1)}k
            </text>
          </>
        )}

        {/* 双向柱状图：上绿总流入，下红总流出 */}
        {sessions.map((s, i) => {
          const cx = xAt(i);
          const inH = (s.grossInflow / maxFlow) * (halfUp - 2);
          const outH = (s.grossOutflow / maxFlow) * (halfDown - 2);
          const isActive = i === activeIdx;
          const isSelected = selectedDate === s.date;
          return (
            <g
              key={s.date}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(i)}
              onClick={() => onSelectDate(isSelected ? null : s.date)}
            >
              {/* 交互热区 */}
              <rect
                x={padL + i * step}
                y={padT}
                width={step}
                height={plotH}
                fill={isActive ? 'var(--foreground)' : 'transparent'}
                fillOpacity={isActive ? 0.05 : 0}
              />
              {inH > 0.5 && (
                <rect
                  x={cx - barW / 2}
                  y={midY - inH}
                  width={barW}
                  height={inH}
                  rx="1.5"
                  fill="var(--buy)"
                  fillOpacity={isActive ? 0.95 : 0.72}
                />
              )}
              {outH > 0.5 && (
                <rect
                  x={cx - barW / 2}
                  y={midY}
                  width={barW}
                  height={outH}
                  rx="1.5"
                  fill="var(--sell)"
                  fillOpacity={isActive ? 0.95 : 0.72}
                />
              )}
            </g>
          );
        })}

        {/* 叠加 BTC 收盘价格折线 */}
        {btcPath && (
          <path
            d={btcPath}
            fill="none"
            stroke="var(--ai)"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pointer-events-none"
          />
        )}
        {active.btcCloseUsd !== undefined && (
          <circle
            cx={xAt(activeIdx)}
            cy={yBtc(active.btcCloseUsd)}
            r="3.2"
            fill="var(--popover)"
            stroke="var(--ai)"
            strokeWidth="1.8"
            className="pointer-events-none"
          />
        )}

        {/* 底部日期刻度（首 / 中 / 尾） */}
        {[0, Math.floor((sessions.length - 1) / 2), sessions.length - 1]
          .filter((v, idx, arr) => arr.indexOf(v) === idx)
          .map((idx) => (
            <text
              key={idx}
              x={xAt(idx)}
              y={H - 4}
              textAnchor="middle"
              fontSize="8.5"
              fill="var(--muted-foreground)"
              className="font-tabular"
            >
              {sessions[idx].date.slice(5)}
            </text>
          ))}
      </svg>

      {/* 图例 */}
      <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-xs bg-buy" />
            总流入
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-xs bg-sell" />
            总流出
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-0.5 w-3 rounded-full bg-ai" />
            BTC 价格
          </span>
        </div>
        <span>{selectedDate ? '点击柱子取消锁定' : '点击柱子看当日机构'}</span>
      </div>
    </div>
  );
}

export function EtfRadarPanel() {
  const [dataset, setDataset] = useState<EtfDataset | null>(() => getCachedEtfDataset());
  const [loading, setLoading] = useState(!dataset);
  const [error, setError] = useState<string | null>(null);
  const [windowDays, setWindowDays] = useState<WindowDays>(14);
  const [subTab, setSubTab] = useState<SubTab>('issuers');
  const [sortMode, setSortMode] = useState<SortMode>('active');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const btcTicker = useMarketStore((s) => s.tickers.BTCUSDT);
  const allNews = useNewsStore((s) => s.items);

  async function load(force = false) {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchEtfDataset(undefined, force);
      setDataset(next);
    } catch {
      setError('暂无法拉取最新 ETF 数据，请检查网络或点击重试');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchEtfDataset(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setDataset(next);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('暂无法拉取最新 ETF 数据，请检查网络或点击重试');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, []);

  const windowSessions = useMemo(
    () => (dataset ? dataset.sessions.slice(-windowDays) : []),
    [dataset, windowDays],
  );

  const focusSession = useMemo(() => {
    if (!dataset?.sessions.length) return null;
    if (selectedDate) {
      return dataset.sessions.find((s) => s.date === selectedDate) ?? dataset.sessions.at(-1)!;
    }
    return dataset.sessions.at(-1)!;
  }, [dataset, selectedDate]);

  // 统计当前窗口内的总流入 / 总流出（用于仪表盘）
  const periodSummary = useMemo(() => {
    if (!windowSessions.length) return null;
    let totalIn = 0;
    let totalOut = 0;
    for (const s of windowSessions) {
      totalIn += s.grossInflow;
      totalOut += s.grossOutflow;
    }
    const turnover = totalIn + totalOut;
    const inRatio = turnover > 0 ? (totalIn / turnover) * 100 : 50;
    return {
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      turnover,
      inRatio,
      outRatio: 100 - inRatio,
    };
  }, [windowSessions]);

  // 当前查看交易日（最新日或图表选中日）的机构明细
  const issuerRows = useMemo(() => {
    if (!dataset || !focusSession) return [];
    const cumMap = new Map(dataset.funds.map((f) => [f.ticker, f.cumulativeFlow]));
    const tickers = new Set([...cumMap.keys(), ...Object.keys(focusSession.perEtfUsd)]);
    const rows = [...tickers].map((ticker) => ({
      ticker,
      issuer: ETF_ISSUERS[ticker] ?? ticker,
      dayFlow: focusSession.perEtfUsd[ticker] ?? 0,
      cumulativeFlow: cumMap.get(ticker) ?? 0,
    }));
    rows.sort((a, b) => {
      if (sortMode === 'inflow') return b.dayFlow - a.dayFlow;
      if (sortMode === 'outflow') return a.dayFlow - b.dayFlow;
      if (sortMode === 'cumulative') return b.cumulativeFlow - a.cumulativeFlow;
      return Math.abs(b.dayFlow) - Math.abs(a.dayFlow) || Math.abs(b.cumulativeFlow) - Math.abs(a.cumulativeFlow);
    });
    return rows;
  }, [dataset, focusSession, sortMode]);

  const maxIssuerAbs = useMemo(
    () => Math.max(1, ...issuerRows.map((r) => Math.abs(r.dayFlow))),
    [issuerRows],
  );

  // 筛选 ETF 专属资讯（命中 ETF/机构关键词优先，否则补足 BTC 重要快讯）
  const etfNews = useMemo(() => {
    const matched = allNews.filter((item) => ETF_NEWS_RE.test(`${item.title} ${item.titleZh ?? ''}`));
    if (matched.length >= 4) return { items: matched.slice(0, 15), exact: true };
    const btcFallback = allNews.filter((item) => item.symbols.includes('BTCUSDT') && !matched.includes(item));
    return { items: [...matched, ...btcFallback].slice(0, 15), exact: matched.length > 0 };
  }, [allNews]);

  const liveBtcPrice = Number.isFinite(btcTicker?.lastPrice) ? btcTicker.lastPrice : focusSession?.btcCloseUsd;
  const liveBtcPct = Number.isFinite(btcTicker?.priceChangePercent) ? btcTicker.priceChangePercent : undefined;

  return (
    <section className="flex h-full min-h-0 flex-col bg-card text-xs text-foreground">
      {/* 顶部栏：连续趋势、时间窗口与刷新 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 pt-2 pb-1">
        <div className="flex items-center gap-1.5">
          <Landmark className="size-3.5 text-ai" />
          <span className="text-xs font-semibold text-foreground">BTC 现货 ETF</span>
          {dataset && dataset.streakDays !== 0 && (
            <span
              className={cn(
                'rounded px-1.5 py-0.5 font-tabular text-[10px] font-medium',
                dataset.streakDays > 0 ? 'bg-buy/15 text-buy' : 'bg-sell/15 text-sell',
              )}
            >
              连{dataset.streakDays > 0 ? '流入' : '流出'} {Math.abs(dataset.streakDays)} 日
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <div className="flex rounded-lg bg-muted p-0.5 text-[10.5px]">
            {WINDOWS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setWindowDays(d);
                  setSelectedDate(null);
                }}
                className={cn(
                  'cursor-pointer rounded-md px-1.5 py-0.5 font-tabular font-medium transition-colors',
                  windowDays === d ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {d}D
              </button>
            ))}
          </div>
          <button
            type="button"
            title="刷新 ETF 数据"
            aria-label="刷新 ETF 数据"
            onClick={() => void load(true)}
            className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* 主体滚动区 */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {error && !dataset ? (
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-center">
            <p className="text-muted-foreground">{error}</p>
            <button
              type="button"
              onClick={() => void load(true)}
              className="mt-2.5 rounded-lg bg-ai/15 px-3 py-1.5 font-medium text-ai hover:bg-ai/25"
            >
              重新加载
            </button>
          </div>
        ) : !dataset || !focusSession || !periodSummary ? (
          loading ? <PanelSkeleton shape="dashboard" label="正在加载 ETF 资金" className="h-96" />
            : <p className="p-4 text-muted-foreground">暂无 ETF 资金数据</p>
        ) : (
          <>
            {/* 1. 双向总流入 vs 总流出对抗仪表盘 */}
            <div className="rounded-lg border border-border bg-muted/75 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-muted-foreground">
                <span>近 {windowDays} 个交易日资金双向博弈</span>
                <span className="font-tabular">最新 {dataset.latestDate}</span>
              </div>
              <div className="flex items-end justify-between gap-2 font-tabular">
                <div>
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground/80">
                    <ArrowUpRight className="size-3 text-buy" />
                    总流入 ({periodSummary.inRatio.toFixed(0)}%)
                  </div>
                  <div className="text-sm font-semibold text-buy">{formatUsdCompact(periodSummary.totalIn, true)}</div>
                </div>
                <div className="text-right">
                  <div className="flex items-center justify-end gap-1 text-[10px] text-muted-foreground/80">
                    总流出 ({periodSummary.outRatio.toFixed(0)}%)
                    <ArrowDownRight className="size-3 text-sell" />
                  </div>
                  <div className="text-sm font-semibold text-sell">{formatUsdCompact(-periodSummary.totalOut)}</div>
                </div>
              </div>
              {/* 双向占比进度条 */}
              <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-background/80">
                <div
                  className="h-full bg-buy transition-[width] duration-300"
                  style={{ width: `${periodSummary.inRatio}%` }}
                />
                <div
                  className="h-full bg-sell transition-[width] duration-300"
                  style={{ width: `${periodSummary.outRatio}%` }}
                />
              </div>

              {/* 四个核心指标网格（与 AI 策略面板一致的 bg-background/75 内嵌格） */}
              <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-tabular text-[11px] @sm:grid-cols-4">
                <div className="rounded-md bg-background/75 p-2">
                  <div className="text-[10px] text-muted-foreground/80">双向换手</div>
                  <div className="mt-0.5 font-medium text-foreground">{formatUsdCompact(periodSummary.turnover)}</div>
                </div>
                <div className="rounded-md bg-background/75 p-2">
                  <div className="text-[10px] text-muted-foreground/80">{windowDays}D 净流向</div>
                  <div className={cn('mt-0.5 font-medium', periodSummary.net >= 0 ? 'text-buy' : 'text-sell')}>
                    {formatUsdCompact(periodSummary.net, true)}
                  </div>
                </div>
                <div className="rounded-md bg-background/75 p-2">
                  <div className="text-[10px] text-muted-foreground/80">总资产 AUM</div>
                  <div className="mt-0.5 font-medium text-foreground">
                    {focusSession.totalNetAssetsUsd ? formatUsdCompact(focusSession.totalNetAssetsUsd) : '--'}
                  </div>
                </div>
                <div className="rounded-md bg-background/75 p-2">
                  <div className="text-[10px] text-muted-foreground/80">BTC 现价</div>
                  <div className="mt-0.5 flex items-baseline gap-1 font-medium text-foreground">
                    <span>{formatPrice(liveBtcPrice)}</span>
                    {liveBtcPct !== undefined && (
                      <span className={cn('text-[10px]', liveBtcPct >= 0 ? 'text-buy' : 'text-sell')}>
                        {liveBtcPct >= 0 ? '+' : ''}
                        {liveBtcPct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. 双向镜像柱 + BTC 价格走势叠加图 */}
            <DualFlowChart
              sessions={windowSessions}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
            />

            {/* 3. 下方切换：机构多空明细 / ETF 专属情报 */}
            <div className="rounded-lg border border-border bg-muted/75">
              <div className="flex items-center justify-between border-b border-border/60 px-2.5 py-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSubTab('issuers')}
                    className={cn(
                      'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                      subTab === 'issuers' ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    机构流向 ({focusSession.date.slice(5)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('news')}
                    className={cn(
                      'flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                      subTab === 'news' ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Newspaper className="size-3" />
                    ETF 资讯 ({etfNews.items.length})
                  </button>
                </div>

                {subTab === 'issuers' && (
                  <div className="flex items-center gap-0.5 text-[10px]">
                    {(
                      [
                        ['active', '波动'],
                        ['inflow', '流入'],
                        ['outflow', '流出'],
                        ['cumulative', '累计'],
                      ] as const
                    ).map(([mode, text]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSortMode(mode)}
                        className={cn(
                          'rounded px-1.5 py-0.5 transition-colors',
                          sortMode === mode ? 'bg-ai/15 font-medium text-ai' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {subTab === 'issuers' ? (
                <div className="divide-y divide-border/40 px-2.5 py-1 font-tabular">
                  {issuerRows.map((row) => {
                    const ratio = Math.min(100, (Math.abs(row.dayFlow) / maxIssuerAbs) * 100);
                    const isIn = row.dayFlow > 0;
                    const isOut = row.dayFlow < 0;
                    return (
                      <div key={row.ticker} className="grid grid-cols-[minmax(78px,1.1fr)_1fr_76px_68px] items-center gap-2 py-1.5 text-[11px]">
                        <div className="min-w-0">
                          <div className="font-semibold text-foreground">{row.ticker}</div>
                          <div className="truncate text-[9.5px] text-muted-foreground">{row.issuer}</div>
                        </div>
                        {/* 居中零轴双向进度条 */}
                        <div className="flex items-center">
                          <div className="flex h-1.5 w-1/2 justify-end overflow-hidden rounded-l-full bg-muted/80">
                            {isOut && (
                              <div className="h-full rounded-l-full bg-sell" style={{ width: `${ratio}%` }} />
                            )}
                          </div>
                          <span className="h-3 w-px shrink-0 bg-border" />
                          <div className="flex h-1.5 w-1/2 justify-start overflow-hidden rounded-r-full bg-muted/80">
                            {isIn && (
                              <div className="h-full rounded-r-full bg-buy" style={{ width: `${ratio}%` }} />
                            )}
                          </div>
                        </div>
                        <div
                          className={cn(
                            'text-right font-medium',
                            isIn ? 'text-buy' : isOut ? 'text-sell' : 'text-muted-foreground/70',
                          )}
                        >
                          {row.dayFlow === 0 ? '0' : formatUsdCompact(row.dayFlow, true)}
                        </div>
                        <div
                          className={cn(
                            'text-right text-[10px]',
                            row.cumulativeFlow > 0
                              ? 'text-buy/85'
                              : row.cumulativeFlow < 0
                                ? 'text-sell/85'
                                : 'text-muted-foreground',
                          )}
                        >
                          {formatUsdCompact(row.cumulativeFlow, true)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="divide-y divide-border/40 px-2.5 py-1">
                  {etfNews.items.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-muted-foreground">正在拉取 ETF 与机构快讯…</p>
                  ) : (
                    etfNews.items.map((item: NewsItem) => {
                      const title = item.titleZh || item.title;
                      return (
                        <a
                          key={item.id}
                          href={item.link}
                          target="_blank"
                          rel="noreferrer"
                          className="group block py-2 transition-colors hover:bg-muted/30"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="line-clamp-2 text-[11.5px] leading-snug text-foreground/95 group-hover:text-ai">
                              {title}
                            </p>
                            <ExternalLink className="mt-0.5 size-3 shrink-0 text-muted-foreground/40 group-hover:text-ai" />
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground">
                            <span
                              className={cn(
                                'rounded px-1 py-[0.5px] font-medium',
                                item.sentiment === 'BULLISH'
                                  ? 'bg-buy/15 text-buy'
                                  : item.sentiment === 'BEARISH'
                                    ? 'bg-sell/15 text-sell'
                                    : 'bg-muted text-muted-foreground',
                              )}
                            >
                              {item.sentiment === 'BULLISH' ? '利多' : item.sentiment === 'BEARISH' ? '利空' : '中性'}
                            </span>
                            <span className="truncate">{item.source}</span>
                            <span className="ml-auto shrink-0 font-tabular">{formatRelativeTime(item.publishedAt)}</span>
                          </div>
                        </a>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-1 text-[10px] text-muted-foreground/70">
              <span>Data provided by SoSoValue · TFTC</span>
              <span>双向柱 = 当日各基金正负分拆汇总</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
