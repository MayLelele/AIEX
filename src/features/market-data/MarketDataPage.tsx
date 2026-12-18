import { PanelSkeleton } from '@/shared/ui/PanelSkeleton';
import { useEffect, useMemo, useState } from 'react';
import { Activity, CalendarDays, ChartNoAxesCombined, Database, Layers3, RefreshCw } from 'lucide-react';
import type { UTCTimestamp } from 'lightweight-charts';
import { useMarketStore } from '@/shared/binance/marketStore';
import { useLocaleStore } from '@/shared/i18n/localeStore';
import { cn, formatPrice } from '@/shared/lib/cn';
import { getDisplayTitle, useNewsStore } from '@/shared/news-feed/newsStore';
import { ResearchChart, type ResearchPoint } from './ResearchChart';
import { MacroResearch } from './MacroResearch';
import { RESEARCH_INTERVALS, RESEARCH_SYMBOLS, type ResearchInterval, type ResearchResource, type ResearchSymbol, useMarketResearch } from './marketResearch';

const VIEWS = [
  { id: 'macro', label: '宏观与资金', Icon: Activity },
  { id: 'overview', label: '行情总览', Icon: Activity },
  { id: 'technicals', label: '技术指标', Icon: ChartNoAxesCombined },
  { id: 'derivatives', label: '合约数据', Icon: Layers3 },
  { id: 'events', label: '事件日历', Icon: CalendarDays },
  { id: 'sources', label: '数据来源', Icon: Database },
] as const;

type View = typeof VIEWS[number]['id'];
type Zone = 'local' | 'utc';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const WATCHLIST_KEY = 'ai-futures-macro-watchlist-v1';
const panelClass = 'min-w-0 rounded-xl border border-border bg-card';
const inputClass = 'rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground';

function formatPercent(value: number, digits = 2) {
  return `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
}

function changeColor(value: number) {
  if (value === 0) return 'text-muted-foreground';
  return value > 0 ? 'text-buy' : 'text-sell';
}

function ResourceStatus({ resource }: { resource: ResearchResource<unknown> }) {
  if (resource.failed) return resource.data ? <span className="text-warning">上次数据</span> : <span className="text-warning">暂不可用</span>;
  if (!resource.data) return <span className="text-muted-foreground">正在加载</span>;
  return <span className="text-buy">已更新</span>;
}

function EmptyChart({ resource }: { resource: ResearchResource<unknown> }) {
  if (!resource.failed && !resource.data) return <PanelSkeleton shape="chart" label="正在加载图表" className="h-64 sm:h-72" />;
  return (
    <div className="grid h-64 place-items-center px-4 text-center text-xs text-muted-foreground sm:h-72">
      {resource.failed ? '暂时无法加载图表' : '暂无图表数据'}
    </div>
  );
}

function MarketEvents({ date }: { date: Intl.DateTimeFormat }) {
  const events = useNewsStore((state) => state.calendarEvents);
  const loading = useNewsStore((state) => state.calendarLoading);
  const error = useNewsStore((state) => state.calendarError);
  const language = useNewsStore((state) => state.language);
  const upcoming = events.filter((event) => event.timestamp >= Date.now()).sort((a, b) => a.timestamp - b.timestamp);
  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">本周待公布事件</h2>
      </div>
      {loading && !events.length ? (
        <PanelSkeleton shape="feed" label="正在加载经济日历" className="h-64" />
      ) : upcoming.length === 0 ? (
        <p className="p-5 text-xs text-muted-foreground">{error ? '日历暂不可用' : '本周暂无待公布事件'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-xs font-tabular">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">时间</th>
                <th scope="col" className="px-3 py-2 font-medium">事件</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">预期</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">前值</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {upcoming.map((event) => (
                <tr key={event.id}>
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{date.format(event.timestamp)}</td>
                  <td className="px-3 py-2.5">
                    <span className={cn('mr-2 inline-flex rounded bg-muted px-1.5 py-0.5', event.impact === 'High' && 'bg-warning/15 text-warning')}>
                      {event.countryCode}
                    </span>
                    <span translate="no">{getDisplayTitle(event, language)}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{event.forecast || '—'}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-muted-foreground">{event.previous || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function MarketDataPage() {
  const activeSymbol = useMarketStore((state) => state.activeSymbol);
  const locale = useLocaleStore((state) => state.locale) === 'zh' ? 'zh-CN' : 'en-US';
  const calendar = useNewsStore((state) => state.calendarEvents);
  const calendarError = useNewsStore((state) => state.calendarError);
  const calendarLoading = useNewsStore((state) => state.calendarLoading);
  const fetchCalendar = useNewsStore((state) => state.fetchRealCalendar);
  const [symbol, setSymbol] = useState<ResearchSymbol>(() => RESEARCH_SYMBOLS.find(s => s === activeSymbol) ?? RESEARCH_SYMBOLS[0]);
  const [watchlist, setWatchlist] = useState<ResearchSymbol[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(WATCHLIST_KEY) ?? 'null') as unknown;
      if (Array.isArray(saved)) return RESEARCH_SYMBOLS.filter((pair) => saved.includes(pair));
    } catch {
      // 无法读取本地偏好时使用默认自选。
    }
    return [...RESEARCH_SYMBOLS];
  });
  const [interval, setInterval] = useState<ResearchInterval>('1h');
  const [zone, setZone] = useState<Zone>('local');
  const [view, setView] = useState<View>('macro');
  const [refresh, setRefresh] = useState(0);
  const research = useMarketResearch(symbol, interval, refresh);

  const toggleWatch = (pair: ResearchSymbol) => {
    const updated = watchlist.includes(pair) ? watchlist.filter((id) => id !== pair) : [...watchlist, pair];
    setWatchlist(updated);
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(updated));
    } catch {
      // 当前页面的编辑仍然生效。
    }
  };

  useEffect(() => {
    if (view === 'events' || view === 'sources') void fetchCalendar();
  }, [view, fetchCalendar, refresh]);

  const date = useMemo(() => new Intl.DateTimeFormat(locale, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: zone === 'utc' ? 'UTC' : undefined,
  }), [locale, zone]);

  const quote = research.quotes.data?.find(({ pair }) => pair === symbol)?.data;
  const latestInterest = research.interest.data?.[0];
  const firstInterest = research.interest.data?.at(-1);
  const interestChange = latestInterest && firstInterest && firstInterest.value > 0
    && latestInterest.time - firstInterest.time === 86_400_000
    ? (latestInterest.value / firstInterest.value - 1) * 100
    : undefined;
  const latestFunding = research.funding.data?.[0];
  const positions = research.positioning.data;

  const { pricePoints, averages } = useMemo(() => {
    const candles = research.candles.data ?? [];
    const pricePoints = candles.map((bar) => ({ time: bar.time as UTCTimestamp, value: bar.close }));
    const averages: ResearchPoint[] = [];
    let sum = 0;
    candles.forEach((bar, index) => {
      sum += bar.close;
      if (index >= 20) sum -= candles[index - 20].close;
      if (index >= 19) averages.push({ time: bar.time as UTCTimestamp, value: sum / 20 });
    });
    return { pricePoints, averages };
  }, [research.candles.data]);

  const interestPoints = useMemo(() => [...(research.interest.data ?? [])].reverse().map(
    (sample) => ({ time: Math.floor(sample.time / 1000) as UTCTimestamp, value: sample.value }),
  ), [research.interest.data]);
  const lastAverage = averages.at(-1)?.value;
  const lastClose = pricePoints.at(-1)?.value;
  const sources: { label: string; provider: string; resource: ResearchResource<unknown>; partial?: boolean }[] = [
    { label: '24h 行情', provider: 'Binance USDⓈ-M', resource: research.quotes, partial: research.quotes.data?.some(({ data }) => !data) },
    { label: '历史 K 线', provider: 'Binance USDⓈ-M', resource: research.candles },
    { label: '未平仓名义价值', provider: 'Binance USDⓈ-M', resource: research.interest },
    { label: '多空账户占比', provider: 'Binance USDⓈ-M', resource: research.positioning },
    { label: '资金费率结算', provider: 'Binance USDⓈ-M', resource: research.funding },
    { label: '经济日历', provider: 'Forex Factory', resource: { data: calendar.length || (!calendarLoading && !calendarError) ? calendar : undefined, failed: !!calendarError } },
  ];

  return (
    <section
      aria-label="宏观与市场数据"
      className="h-full min-h-0 flex-1 overflow-y-auto bg-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div className="mx-auto flex w-full flex-col gap-3 p-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-tabular flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span>币安 U 本位永续</span>
              <span aria-hidden="true">·</span>
              {research.quotes.updatedAt ? (
                <span>{research.quotes.failed ? '上次行情' : '行情更新'} {date.format(research.quotes.updatedAt)}</span>
              ) : <ResourceStatus resource={research.quotes} />}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="显示时区" value={zone} onChange={(event) => setZone(event.target.value === 'utc' ? 'utc' : 'local')} className={inputClass}>
              <option value="local">本地时间</option>
              <option value="utc">UTC</option>
            </select>
            <button type="button" onClick={() => setRefresh((value) => value + 1)} className={cn(inputClass, 'inline-flex cursor-pointer items-center gap-1.5 hover:bg-muted')}>
              <RefreshCw className="size-3.5" aria-hidden="true" /> 刷新数据
            </button>
          </div>
        </header>

        <div role="group" aria-label="研究视图" className="flex flex-wrap gap-1 border-b border-border">
          {VIEWS.map(({ id, label, Icon }) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
              className="inline-flex cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-2.5 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:border-ai aria-pressed:text-foreground sm:px-3">
              <Icon className="size-3.5" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        {view === 'macro' && (
          <MacroResearch refresh={refresh} locale={locale} date={date} onEvents={() => setView('events')} watchlist={
            <section className={panelClass} aria-label="加密资产自选">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
                <h2 className="text-sm font-semibold">加密资产自选</h2>
                <details className="text-xs">
                  <summary className="cursor-pointer text-ai">编辑自选</summary>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {RESEARCH_SYMBOLS.map((pair) => (
                      <label key={pair} className="flex items-center gap-1 text-muted-foreground">
                        <input type="checkbox" checked={watchlist.includes(pair)} onChange={() => toggleWatch(pair)} />
                        {pair.replace('USDT', '')}
                      </label>
                    ))}
                  </div>
                </details>
              </div>
              {watchlist.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-xs font-tabular">
                    <thead className="text-muted-foreground"><tr>
                      <th scope="col" className="px-4 py-2 font-medium">资产</th>
                      <th scope="col" className="px-3 py-2 font-medium">永续价格</th>
                      <th scope="col" className="px-3 py-2 font-medium">24h 涨跌幅</th>
                      <th scope="col" className="px-3 py-2 font-medium">报价时间</th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">研究入口</th>
                    </tr></thead>
                    <tbody className="divide-y divide-border">
                      {watchlist.map((pair) => {
                        const quote = research.quotes.data?.find((item) => item.pair === pair)?.data;
                        return (
                          <tr key={pair}>
                            <td className="px-4 py-2.5 font-semibold">{pair.replace('USDT', '')}</td>
                            <td className="px-3 py-2.5">{quote ? formatPrice(quote.lastPrice, pair) : '—'}</td>
                            <td className={cn('px-3 py-2.5', quote && changeColor(quote.priceChangePercent))}>{quote ? formatPercent(quote.priceChangePercent) : '—'}</td>
                            <td className="px-3 py-2.5 text-muted-foreground">{quote && research.quotes.updatedAt ? date.format(research.quotes.updatedAt) : '—'}</td>
                            <td className="px-4 py-2.5 text-right">
                              <button type="button" onClick={() => { setSymbol(pair); setView('technicals'); }} className="cursor-pointer text-ai hover:underline">技术指标 →</button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <p className="px-4 py-3 text-xs text-muted-foreground">尚未添加自选资产</p>}
            </section>
          } />
        )}

        {(view === 'overview' || view === 'technicals' || view === 'derivatives') && (
          <div role="group" aria-label="选择标的" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
            {RESEARCH_SYMBOLS.map((pair) => {
              const item = research.quotes.data?.find((entry) => entry.pair === pair)?.data;
              return (
                <button key={pair} type="button" aria-pressed={pair === symbol} onClick={() => setSymbol(pair)}
                  className={cn(panelClass, 'flex min-w-0 cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-muted/50 aria-pressed:border-ai/60 aria-pressed:bg-ai/5')}>
                  <span className="shrink-0 rounded-md bg-secondary px-2 py-1.5 text-xs font-semibold">{pair.replace('USDT', '')}</span>
                  <span className="flex min-w-0 flex-wrap items-baseline justify-end gap-x-2 gap-y-0.5 text-right font-tabular">
                    <span className="font-semibold">{item ? formatPrice(item.lastPrice, pair) : '—'}</span>
                    <span className={cn('text-xs', item && changeColor(item.priceChangePercent))}>{item ? formatPercent(item.priceChangePercent) : '—'}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {(view === 'overview' || view === 'technicals') && (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(250px,0.42fr)]">
            <section className={panelClass}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold">{view === 'technicals' ? '价格与均线' : '价格走势'}</h2>
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{symbol}</span>
                    <span aria-hidden="true">·</span>
                    <span>收盘价（USDT）</span>
                    {view === 'technicals' && <span className="text-warning">SMA 20</span>}
                  </div>
                </div>
                <div role="group" aria-label="行情周期" className="flex gap-0.5 rounded-md bg-muted p-0.5">
                  {RESEARCH_INTERVALS.map((period) => (
                    <button key={period} type="button" aria-pressed={interval === period} onClick={() => setInterval(period)}
                      className="cursor-pointer rounded px-2 py-1 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground">
                      {period}
                    </button>
                  ))}
                </div>
              </div>
              {pricePoints.length ? (
                <ResearchChart key={`${symbol}:${interval}`} points={pricePoints} average={view === 'technicals' ? averages : undefined}
                  locale={locale} zone={zone} label={view === 'technicals' ? '价格与均线' : '价格走势'} />
              ) : <EmptyChart resource={research.candles} />}
            </section>
            <section className={panelClass}>
              <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">{view === 'technicals' ? '技术快照' : '市场快照'}</h2>
              <dl className="divide-y divide-border/60 px-4 py-0.5 text-xs font-tabular">
                {(view === 'technicals' ? [
                  ['最近收盘价', lastClose === undefined ? '—' : formatPrice(lastClose, symbol)],
                  ['SMA 20', lastAverage === undefined ? '—' : formatPrice(lastAverage, symbol)],
                  ['距 SMA 20', lastAverage && lastClose !== undefined ? formatPercent((lastClose / lastAverage - 1) * 100) : '—'],
                  ['样本 K 线', pricePoints.length || '—'],
                ] : [
                  ['24h 最高', quote ? formatPrice(quote.highPrice, symbol) : '—'],
                  ['24h 最低', quote ? formatPrice(quote.lowPrice, symbol) : '—'],
                  ['24h 成交额', quote ? `${compact.format(quote.quoteVolume)} USDT` : '—'],
                  ['未平仓名义价值', latestInterest ? `${compact.format(latestInterest.value)} USDT` : '—'],
                  ['上次资金费率', latestFunding ? formatPercent(latestFunding.value * 100, 4) : '—'],
                ]).map(([name, value]) => (
                  <div key={name} className="flex items-center justify-between gap-2 py-3">
                    <dt className="text-muted-foreground">{name}</dt><dd className="text-right font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        )}

        {view === 'derivatives' && (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(290px,0.55fr)]">
            <section className={panelClass}>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold">未平仓名义价值</h2>
                  <p className="mt-1 text-xs text-muted-foreground">近 24 小时 · 1h 采样</p>
                </div>
                <div className="flex items-baseline gap-2 font-tabular">
                  <span className="text-base font-semibold">{latestInterest ? `${compact.format(latestInterest.value)} USDT` : '—'}</span>
                  {interestChange !== undefined && <span className={cn('text-xs', changeColor(interestChange))}>{formatPercent(interestChange)}</span>}
                </div>
              </div>
              {interestPoints.length ? <ResearchChart key={symbol} points={interestPoints} compact locale={locale} zone={zone} label="未平仓名义价值" /> : <EmptyChart resource={research.interest} />}
            </section>
            <div className="flex min-w-0 flex-col gap-3">
              <section className={cn(panelClass, 'p-4')}>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">多空账户占比</h2>
                  <span className="text-xs text-muted-foreground font-tabular">{positions ? date.format(positions.time) : '—'}</span>
                </div>
                {positions ? (
                  <div className="mt-3 text-xs font-tabular">
                    <div className="mb-2 flex justify-between gap-2">
                      <span className="text-buy">多头 {(positions.long * 100).toFixed(1)}%</span>
                      <span className="text-sell">空头 {(positions.short * 100).toFixed(1)}%</span>
                    </div>
                    <div aria-hidden="true" className="flex h-1.5 overflow-hidden rounded-full bg-sell">
                      <span className="bg-buy" style={{ width: `${positions.long / (positions.long + positions.short) * 100}%` }} />
                    </div>
                  </div>
                ) : <div className="mt-2 text-xs"><ResourceStatus resource={research.positioning} /></div>}
              </section>
              <section className={panelClass}>
                <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">资金费率结算</h2>
                {research.funding.data ? (
                  <table className="w-full font-tabular text-xs">
                    <thead className="text-left text-muted-foreground"><tr>
                      <th scope="col" className="px-4 pt-2 font-medium">结算时间</th>
                      <th scope="col" className="px-4 pt-2 text-right font-medium">资金费率</th>
                    </tr></thead>
                    <tbody className="divide-y divide-border/60">
                      {research.funding.data.map((row) => (
                        <tr key={row.time}>
                          <td className="px-4 py-2 text-muted-foreground">{date.format(row.time)}</td>
                          <td className={cn('px-4 py-2 text-right', changeColor(row.value))}>{formatPercent(row.value * 100, 4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <div className="px-4 py-3 text-xs"><ResourceStatus resource={research.funding} /></div>}
              </section>
            </div>
          </div>
        )}

        {view === 'events' && <MarketEvents date={date} />}

        {view === 'sources' && (
          <section className={panelClass}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold">数据来源与状态</h2>
              <span className="text-xs text-muted-foreground">行情每 60 秒刷新</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-left text-xs font-tabular">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">数据</th>
                    <th scope="col" className="px-3 py-2 font-medium">来源</th>
                    <th scope="col" className="px-3 py-2 font-medium">最近获取</th>
                    <th scope="col" className="px-4 py-2 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {sources.map(({ label, provider, resource, partial }) => (
                    <tr key={label}>
                      <td className="px-4 py-3 font-medium">{label}</td>
                      <td className="px-3 py-3">{provider}</td>
                      <td className="px-3 py-3 text-muted-foreground">{resource.updatedAt ? date.format(resource.updatedAt) : '—'}</td>
                      <td className="px-4 py-3">{partial ? <span className="text-warning">部分可用</span> : <ResourceStatus resource={resource} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
