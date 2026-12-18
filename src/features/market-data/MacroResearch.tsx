import { PanelSkeleton } from '@/shared/ui/PanelSkeleton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, CircleHelp, Copy, Download } from 'lucide-react';
import type { UTCTimestamp } from 'lightweight-charts';
import { translate } from '@/shared/i18n/translate';
import { cn } from '@/shared/lib/cn';
import { getDisplayTitle, useNewsStore } from '@/shared/news-feed/newsStore';
import { ResearchChart, type ResearchPoint } from './ResearchChart';
import { MacroBrief } from './MacroBrief';
import { DAY_MS, FRED_SERIES, fredLink, isoDate, useMacroData, type EtfFlow, type FredId, type MacroSeries, type Observation } from './macroData';
import { attribution, comparePerformance, latestCpi, latestMove, liquidityEstimate, percentile, returnPercent, riskBand, riskSeries, RISK_FACTORS, sameDaySpread, type RiskPoint } from './macroMetrics';

const card = 'min-w-0 overflow-hidden rounded-xl border border-border bg-card';
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const compactNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const RISK_RANGES = { '1M': 30, '3M': 92, '6M': 183, '1Y': 365 } as const;
const ASSET_RANGES = { '7D': 7, ...RISK_RANGES, '3Y': 1095 } as const;
const SCORE_BOUNDS = [0, 100] as const;

function signed(value: number | undefined, suffix = '', digits = 2) {
  return value === undefined ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(digits)}${suffix}`;
}

function changeClass(value: number | undefined) {
  if (!value) return 'text-muted-foreground';
  return value > 0 ? 'text-buy' : 'text-sell';
}

function chartPoints(rows: Observation[] = []): ResearchPoint[] {
  return rows.map((row) => ({ time: (Date.parse(row.date) / 1000) as UTCTimestamp, value: row.value }));
}

function since(rows: Observation[], days: number) {
  const latest = rows.at(-1);
  return latest ? rows.filter((row) => row.date >= isoDate(Date.parse(latest.date) - DAY_MS * days)) : [];
}

function RangeOptions<T extends string>({ ranges, value, onChange }: { ranges: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label="时间范围" className="flex flex-wrap gap-0.5 rounded-md bg-muted p-0.5 font-tabular">
      {ranges.map((range) => (
        <button key={range} type="button" aria-pressed={value === range} onClick={() => onChange(range)}
          className="cursor-pointer rounded px-2 py-1 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-foreground">
          {range}
        </button>
      ))}
    </div>
  );
}

function RiskOverview({ history, locale, loading, failed }: { history: RiskPoint[]; locale: string; loading: boolean; failed: boolean }) {
  const [range, setRange] = useState<keyof typeof RISK_RANGES>('3M');
  const [baseline, setBaseline] = useState(20);
  const [factorId, setFactorId] = useState<FredId>();
  const current = history.at(-1);
  const previous = history.at(-1 - baseline);
  const visible = useMemo(() => since(history, RISK_RANGES[range]), [history, range]);
  const points = useMemo(() => chartPoints(visible), [visible]);
  const fullyUpdated = [...history].reverse().find((row) => row.updated === RISK_FACTORS.length);
  const band = current && riskBand(current.value);
  const contributions = current && previous ? attribution(current, previous) : [];
  const focused = contributions.find(({ row }) => row.factor.id === factorId) ?? contributions[0];
  const strongest = contributions[0];
  const total = current && previous ? current.value - previous.value : undefined;
  const maxContribution = Math.max(...contributions.map(({ change }) => Math.abs(change)), 1);
  const ranks = history.slice(-253, -1).map((point) => point.value);
  const riskRank = current && ranks.length ? percentile(current.value, ranks) : undefined;
  const values = visible.map(({ value }) => value);

  return (
    <>
      <section className={card}>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <Activity className="size-4 text-ai" aria-hidden="true" />
            <h2 className="text-base font-semibold">市场风险偏好指数</h2>
            <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">试算</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground font-tabular">
            <span>数据日 {current?.date ?? '—'}</span>
            <a href="#macro-method" className="inline-flex items-center gap-1 hover:text-foreground"><CircleHelp className="size-3.5" aria-hidden="true" /> 指数方法</a>
          </div>
        </header>
        <div className="grid lg:grid-cols-[290px_minmax(0,1fr)]">
          <div className="flex flex-col justify-center gap-4 border-b border-border p-4 sm:p-5 lg:border-r lg:border-b-0">
            <div className="mx-auto w-full max-w-60">
              <div className="relative aspect-[2/1] overflow-hidden" aria-hidden="true">
                <span className="absolute inset-0 rounded-t-full [background:conic-gradient(from_270deg_at_50%_100%,var(--sell)_0deg,var(--warning)_45deg,var(--muted-foreground)_90deg,var(--ai)_135deg,var(--buy)_180deg,transparent_180deg)]" />
                <span className="absolute inset-2 bottom-0 rounded-t-full bg-card" />
                {current && (
                  <span className="absolute bottom-0 left-1/2 h-[calc(100%-4px)] w-px origin-bottom" style={{ transform: `rotate(${current.value * 1.8 - 90}deg)` }}>
                    <span className="absolute top-0 left-1/2 size-2 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" />
                  </span>
                )}
              </div>
              <div className="-mt-19 relative z-10 text-center font-tabular">
                <div className="text-4xl font-semibold tracking-tight">{current?.value.toFixed(1) ?? '—'}</div>
                <div className={cn('mt-1 text-xs font-medium', band?.tone)}>{band?.name ?? (loading ? '正在加载' : '指数暂不可用')}</div>
              </div>
              <div className="mt-5 flex justify-between text-[10px] text-muted-foreground"><span>0 · 避险</span><span>偏好风险 · 100</span></div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 font-tabular" role="group" aria-label="评分比较基准">
              {([1, 5, 20] as const).map((steps) => {
                const point = history.at(-1 - steps);
                const delta = point && current ? current.value - point.value : undefined;
                return (
                  <button type="button" key={steps} aria-pressed={baseline === steps} onClick={() => setBaseline(steps)}
                    className="cursor-pointer rounded-md border border-transparent py-1.5 text-center hover:bg-muted aria-pressed:border-border aria-pressed:bg-secondary">
                    <span className="block text-[10px] text-muted-foreground">{steps === 1 ? '前一日' : steps === 5 ? '5 个读数前' : '20 个读数前'}</span>
                    <span className="block text-sm font-semibold">{point?.value.toFixed(1) ?? '—'}</span>
                    <span className={cn('block text-[10px]', changeClass(delta))}>{signed(delta, '', 1)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <h3 className="text-xs font-medium">指数走势</h3>
              <RangeOptions ranges={Object.keys(RISK_RANGES) as (keyof typeof RISK_RANGES)[]} value={range} onChange={setRange} />
            </div>
            {points.length > 1 ? (
              <ResearchChart key={range} points={points} bounds={SCORE_BOUNDS} daily zone="utc" locale={locale} label="风险偏好指数走势" />
            ) : loading ? <PanelSkeleton shape="chart" label="正在加载历史数据" className="h-64" />
              : <div className="grid h-64 place-items-center text-xs text-muted-foreground">暂无完整的指数历史</div>}
            {values.length > 0 && <p className="px-4 py-2 text-xs text-muted-foreground font-tabular">区间 {Math.min(...values).toFixed(1)} – {Math.max(...values).toFixed(1)}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground font-tabular">
          <span>
            {current ? `${current.updated}/${RISK_FACTORS.length}` : '—'} 项为数据日观测
            {fullyUpdated && <> · <span>上次完整读数</span> {fullyUpdated.value.toFixed(1)} · {fullyUpdated.date}</>}
            {failed && <> · <span className="text-warning">FRED 更新失败</span></>}
          </span>
          <a href="#macro-method" className="inline-flex items-center gap-1 text-ai hover:underline">核对数据 <ArrowDownRight className="size-3.5" aria-hidden="true" /></a>
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className={cn(card, 'space-y-3 p-4 sm:p-5')}>
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">研究简报</h2>
            <span className="text-xs text-muted-foreground font-tabular">{previous && current ? `${previous.date} → ${current.date}` : '—'}</span>
          </header>
          {current && previous && strongest ? (
            <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              <p className="text-sm font-semibold text-foreground">{(total ?? 0) < 0 ? '风险偏好下降' : (total ?? 0) > 0 ? '风险偏好回升' : '风险偏好持平'}</p>
              <p className="font-tabular">
                <span>指数变动</span> <strong className={changeClass(total)}>{signed(total)}</strong> · <span>贡献最大</span> <strong className="text-foreground">{strongest.row.factor.label} {signed(strongest.change)}</strong>
              </p>
              <p className="font-tabular"><span>当前读数处于近一年</span> {riskRank?.toFixed(0) ?? '—'} <span>百分位</span></p>
              <div className="border-t border-border pt-3">
                <p className="font-semibold text-foreground">下一步观察</p>
                <p className="mt-1">关注主要驱动因素是否延续，并用下一次公布的数据核对。</p>
              </div>
            </div>
          ) : <p className="text-xs text-muted-foreground">{loading ? '正在加载历史数据' : '暂无足够数据计算归因'}</p>}
        </section>
        <section className={cn(card, 'p-4 sm:p-5')}>
          <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">评分归因</h2>
            <span className={cn('text-xs font-tabular', changeClass(total))}><span>合计</span> {signed(total)}</span>
          </header>
          {contributions.map(({ row, change }) => (
            <button key={row.factor.id} type="button" aria-pressed={row.factor.id === focused?.row.factor.id} onClick={() => setFactorId(row.factor.id)}
              className="grid w-full cursor-pointer grid-cols-[minmax(70px,1fr)_auto_minmax(32px,0.9fr)_54px] items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-xs font-tabular hover:bg-muted aria-pressed:bg-muted/65">
              <span>{row.factor.label}</span>
              <span className="whitespace-nowrap text-muted-foreground">{number.format(row.value)} {row.factor.unit}</span>
              <span className="relative h-1 rounded-full bg-muted" aria-hidden="true">
                <span className="absolute inset-y-[-2px] left-1/2 w-px bg-border" />
                <span className={cn('absolute inset-y-0 rounded-full', change < 0 ? 'right-1/2 bg-sell' : 'left-1/2 bg-buy')}
                  style={{ width: `${Math.abs(change) / maxContribution * 50}%` }} />
              </span>
              <span className={cn('text-right', changeClass(change))}>{signed(change)}</span>
            </button>
          ))}
          {focused && (
            <p className="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground font-tabular">
              <span>观测日</span> {focused.row.date} · <span>权重</span> {focused.row.factor.weight * 100}% · {focused.before.score.toFixed(1)} → {focused.row.score.toFixed(1)}
            </p>
          )}
        </section>
      </div>
    </>
  );
}

function CrossAsset({ series, locale }: { series: MacroSeries; locale: string }) {
  const [range, setRange] = useState<keyof typeof ASSET_RANGES>('3M');
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const screenshot = useRef<(() => HTMLCanvasElement) | null>(null);
  const comparison = useMemo(() => comparePerformance(series, ASSET_RANGES[range]), [series, range]);
  const preview = useMemo(() => comparePerformance(series, 92, 20), [series]);
  const [primary, ...rest] = comparison;
  const points = useMemo(() => chartPoints(comparison[0]?.points), [comparison]);
  const overlays = useMemo(() => comparison.slice(1).map(({ points, tone }) => ({ points: chartPoints(points), tone })), [comparison]);
  const start = primary?.points[0]?.date;
  const end = primary?.points.at(-1)?.date;
  const language = locale === 'en-US' ? 'en' : 'zh';
  const download = () => {
    const chart = screenshot.current?.();
    if (!chart) return;
    const output = document.createElement('canvas');
    output.width = chart.width;
    output.height = chart.height + 82;
    const context = output.getContext('2d');
    if (!context) return;
    const palette = getComputedStyle(document.documentElement);
    context.fillStyle = palette.getPropertyValue('--card').trim();
    context.fillRect(0, 0, output.width, output.height);
    context.fillStyle = palette.getPropertyValue('--foreground').trim();
    context.font = '600 18px system-ui';
    context.fillText(translate('跨资产表现', language), 14, 24, output.width - 28);
    context.font = '12px system-ui';
    context.fillText(`${start} – ${end} · FRED / Yahoo Finance`, 14, 46, output.width - 28);
    context.fillText(comparison.map(({ label, points }) => `${translate(label, language)} ${signed(points.at(-1)?.value, '%')}`).join('  ·  '), 14, 68, output.width - 28);
    context.drawImage(chart, 0, 82);
    output.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `market-comparison-${end}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, 'image/png');
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText([
        `${translate('跨资产表现', language)} | ${start} – ${end}`,
        ...comparison.map(({ label, points }) => `${translate(label, language)} ${signed(points.at(-1)?.value, '%')}`),
        location.href,
      ].join('\n'));
      setShareState('copied');
    } catch {
      setShareState('failed');
    }
  };
  return (
    <section className={card}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-sm font-semibold">跨资产表现</h2>
          <p className="mt-1 text-xs text-muted-foreground font-tabular">{start && end ? `${start} → ${end} · ` : ''}<span>共同观测日累计涨跌幅</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RangeOptions ranges={Object.keys(ASSET_RANGES) as (keyof typeof ASSET_RANGES)[]} value={range} onChange={(value) => { setRange(value); setShareState('idle'); }} />
          <button type="button" disabled={!comparison.length} onClick={() => void share()} className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50">
            <Copy className="size-3.5" aria-hidden="true" /> {shareState === 'copied' ? '已复制' : shareState === 'failed' ? '复制失败' : '复制摘要'}
          </button>
          <button type="button" disabled={!comparison.length} onClick={download} className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50">
            <Download className="size-3.5" aria-hidden="true" /> 下载图表
          </button>
        </div>
      </header>
      {preview.some((line) => line.points.length >= 21) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-muted/30 px-4 py-2 text-[11px] font-tabular">
          <span className="text-muted-foreground">近 20 个共同观测日</span>
          {preview.map(({ label, points }) => (
            <span key={label} className="whitespace-nowrap">
              <span>{label}</span> <strong className={changeClass(points.at(-1)?.value)}>{signed(points.at(-1)?.value, '%')}</strong>
            </span>
          ))}
        </div>
      )}
      {primary ? (
        <>
          <div className="flex flex-wrap gap-x-5 gap-y-2 px-4 pt-3 text-xs font-tabular">
            {[primary, ...rest].map(({ label, tone, points }) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ backgroundColor: `var(--${tone})` }} aria-hidden="true" />
                <span className="text-muted-foreground">{label}</span>
                <span className={changeClass(points.at(-1)?.value)}>{signed(points.at(-1)?.value, '%')}</span>
              </div>
            ))}
          </div>
          <ResearchChart key={range} points={points} overlays={overlays} tone={primary.tone} daily suffix="%" zone="utc" locale={locale} label="跨资产累计涨跌幅" screenshotRef={screenshot} />
        </>
      ) : <div className="p-5 text-xs text-muted-foreground">暂无足够的共同观测日</div>}
    </section>
  );
}

function MacroSignals({ series, locale }: { series: MacroSeries; locale: string }) {
  const spread = sameDaySpread(series);
  const liquidity = liquidityEstimate(series);
  const cards = [
    { label: '美债收益率', rows: series.DGS10, suffix: '%', extra: [
      { rows: series.DGS2, tone: 'buy' }, { rows: series.DFII10, tone: 'warning' },
    ], note: '10Y − 2Y', detail: signed(spread.at(-1)?.value, ' bp', 0), legend: [
      ['2Y', signed(series.DGS2?.at(-1)?.value, '%'), 'buy'],
      ['10Y', signed(series.DGS10?.at(-1)?.value, '%'), 'ai'],
      ['10Y 实际', signed(series.DFII10?.at(-1)?.value, '%'), 'warning'],
    ] },
    { label: '广义美元指数', rows: series.DTWEXBGS, suffix: '', note: '近 20 个观测日', detail: signed(latestMove(series.DTWEXBGS, 20), '%') },
    { label: 'VIX 波动率', rows: series.VIXCLS, suffix: '', note: '较前一观测日', detail: signed(latestMove(series.VIXCLS), '%') },
    { label: '美元净流动性估算', rows: liquidity, suffix: 'T', longRange: true, note: '较上期', detail: liquidity.length > 1 ? signed((liquidity.at(-1)!.value - liquidity.at(-2)!.value) * 1000, 'B USD', 1) : '—' },
    { label: '黄金期货', rows: series.GOLD, suffix: '', note: '较前一观测日', detail: signed(latestMove(series.GOLD), '%') },
    { label: '高收益债信用利差', rows: series.BAMLH0A0HYM2?.map((row) => ({ ...row, value: row.value * 100 })), suffix: ' bp', note: '较前一观测日', detail: series.BAMLH0A0HYM2 && series.BAMLH0A0HYM2.length > 1 ? signed((series.BAMLH0A0HYM2.at(-1)!.value - series.BAMLH0A0HYM2.at(-2)!.value) * 100, ' bp', 0) : '—' },
  ];
  return (
    <section className="space-y-2.5" aria-label="宏观信号">
      <h2 className="text-base font-semibold">宏观信号</h2>
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {cards.map(({ label, rows = [], suffix, note, detail, longRange, extra, legend }) => (
          <article key={label} className={card}>
            <div className="px-4 pt-3">
              <div className="flex flex-wrap justify-between gap-2 text-xs font-tabular">
                <h3 className="font-medium">{label}</h3>
                <span className="text-muted-foreground">{rows.at(-1)?.date ?? '—'}</span>
              </div>
              {legend ? (
                <div className="mt-1 flex flex-wrap gap-x-2 text-xs font-tabular">
                  {legend.map(([name, value, tone]) => <span key={name} style={{ color: `var(--${tone})` }}>{name} {value}</span>)}
                </div>
              ) : <p className="mt-1 text-lg font-semibold font-tabular">{rows.length ? number.format(rows.at(-1)!.value) + suffix : '—'}</p>}
            </div>
            {rows.length > 1 ? (
              <ResearchChart points={chartPoints(since(rows, longRange ? 365 : 92))}
                overlays={extra?.map(({ rows, tone }) => ({ points: chartPoints(since(rows ?? [], 92)), tone }))}
                daily height="short" suffix={suffix} zone="utc" locale={locale} label={label} />
            ) : <div className="grid h-40 place-items-center text-xs text-muted-foreground">暂无历史数据</div>}
            <div className="px-4 pb-3 text-[11px] text-muted-foreground font-tabular">{note} {detail}</div>
          </article>
        ))}
      </div>
    </section>
  );
}

function EventsAndNews({ series, date, onEvents }: { series: MacroSeries; date: Intl.DateTimeFormat; onEvents: () => void }) {
  const events = useNewsStore((state) => state.calendarEvents);
  const language = useNewsStore((state) => state.language);
  const items = useNewsStore((state) => state.items);
  const newsLoading = useNewsStore((state) => state.newsLoading);
  const calendarLoading = useNewsStore((state) => state.calendarLoading);
  const upcoming = events.filter((event) => event.timestamp >= Date.now() && event.impact !== 'Holiday').sort((a, b) => a.timestamp - b.timestamp);
  const next = upcoming.find((event) => event.impact === 'High') ?? upcoming[0];
  const headlines = items.filter((item) => item.category === 'MACRO' && item.link).slice(0, 5);
  const cpi = latestCpi(series, 'CPIAUCSL');
  const core = latestCpi(series, 'CPILFESL');
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className={cn(card, 'p-4')}>
        <header className="mb-3 flex justify-between gap-2">
          <h2 className="text-sm font-semibold">宏观观察窗口</h2>
          <button type="button" onClick={onEvents} className="cursor-pointer text-xs text-ai hover:underline">查看发布日程</button>
        </header>
        <dl className="space-y-3 text-xs font-tabular">
          <div>
            <dt className="text-muted-foreground">{next?.impact === 'High' ? '下一项高影响事件' : '本周下一项事件'}</dt>
            <dd className="mt-1">{next ? <><span translate="no">{getDisplayTitle(next, language)}</span> · {date.format(next.timestamp)}</> : calendarLoading ? '正在加载' : '本周暂无待公布事件'}</dd>
            {next && (next.forecast || next.previous) && <dd className="mt-0.5 text-muted-foreground"><span>预期</span> {next.forecast || '—'} · <span>前值</span> {next.previous || '—'}</dd>}
            <dd className="mt-1"><a className="text-ai hover:underline" href="https://www.bls.gov/schedule/news_release/">BLS 官方发布日程 ↗</a></dd>
          </div>
          <div className="border-t border-border pt-2">
            <dt className="text-muted-foreground"><a className="hover:underline" href={fredLink('CPIAUCSL')}>美国 CPI</a> / <a className="hover:underline" href={fredLink('CPILFESL')}>核心 CPI</a> · {cpi?.date.slice(0, 7) ?? '—'}</dt>
            <dd className="mt-1"><span>环比</span> {signed(cpi?.monthly, '%')} / {signed(core?.monthly, '%')} · <span>同比</span> {signed(cpi?.yearly, '%')} / {signed(core?.yearly, '%')}</dd>
          </div>
        </dl>
      </section>
      <section className={cn(card, 'p-4')}>
        <h2 className="mb-2 text-sm font-semibold">最新宏观快讯</h2>
        {headlines.length ? <ul className="divide-y divide-border/70">
          {headlines.map((item) => (
            <li key={item.id} className="py-1.5">
              <div className="text-[10px] text-muted-foreground font-tabular">{date.format(item.publishedAt)} · {item.source}</div>
              <a href={item.link} translate="no" className="text-xs leading-relaxed hover:text-ai hover:underline">{getDisplayTitle(item, language)}</a>
            </li>
          ))}
        </ul> : <p className="text-xs text-muted-foreground">{newsLoading ? '正在加载' : '暂无快讯'}</p>}
      </section>
    </div>
  );
}

function CapitalSnapshot({ series, etf }: { series: MacroSeries; etf?: EtfFlow }) {
  const realRate = series.DFII10?.at(-1);
  const stable = series.STABLE?.at(-1);
  const stableBase = stable && series.STABLE?.find((row) => row.date === isoDate(Date.parse(stable.date) - 7 * DAY_MS));
  const stableDelta = stable && stableBase ? returnPercent(stable.value, stableBase.value) : undefined;
  return (
    <section className="space-y-2.5" aria-label="加密市场资金背景">
      <h2 className="text-base font-semibold">加密市场资金背景</h2>
      <div className="grid gap-3 md:grid-cols-3">
        <article className={cn(card, 'p-4 font-tabular')}>
          <h3 className="text-xs font-medium">美债 10Y 实际收益率</h3>
          <p className="mt-2 text-xl font-semibold">{realRate ? realRate.value.toFixed(2) + '%' : '—'}</p>
          <a className="mt-1 block text-xs text-muted-foreground hover:text-ai" href={fredLink('DFII10')}>{realRate?.date ?? '—'} · FRED</a>
        </article>
        <article className={cn(card, 'p-4 font-tabular')}>
          <h3 className="text-xs font-medium">美国现货 BTC ETF 净流量</h3>
          <p className={cn('mt-2 text-xl font-semibold', changeClass(etf?.value))}>{etf ? `${etf.value > 0 ? '+' : ''}${compactNumber.format(etf.value)} USD` : '—'}</p>
          <p className="mt-1 text-xs text-muted-foreground">{etf?.date ?? '—'} · <a className="hover:text-ai" href="https://www.tftc.io/bitcoin-etf-flows">TFTC</a> / <a className="hover:text-ai" href="https://sosovalue.com/developer">SoSoValue</a></p>
          {!!etf?.funds.length && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-ai">逐基金披露</summary>
              <dl className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 max-h-36 overflow-y-auto">
                {etf.funds.map(([name, value]) => <div key={name} className="flex justify-between gap-1"><dt>{name}</dt><dd className={changeClass(value)}>{compactNumber.format(value)}</dd></div>)}
              </dl>
            </details>
          )}
        </article>
        <article className={cn(card, 'p-4 font-tabular')}>
          <h3 className="text-xs font-medium">美元稳定币供应 · 7 日变化</h3>
          <p className={cn('mt-2 text-xl font-semibold', changeClass(stableDelta))}>{signed(stableDelta, '%')}</p>
          <a className="mt-1 block text-xs text-muted-foreground hover:text-ai" href="https://defillama.com/stablecoins">{stable?.date ?? '—'} · DefiLlama</a>
        </article>
      </div>
    </section>
  );
}

export function MacroResearch({ refresh, locale, date, onEvents, watchlist }: {
  refresh: number;
  locale: string;
  date: Intl.DateTimeFormat;
  onEvents: () => void;
  watchlist: React.ReactNode;
}) {
  const { series, etf, loading, failed, checkedAt } = useMacroData(refresh);
  const fetchCalendar = useNewsStore((state) => state.fetchRealCalendar);
  const fetchNews = useNewsStore((state) => state.fetchRealNews);
  const history = useMemo(() => riskSeries(series), [series]);
  useEffect(() => {
    void fetchCalendar();
    void fetchNews();
  }, [fetchCalendar, fetchNews, refresh]);

  return (
    <div className="flex flex-col gap-4">
      <RiskOverview history={history} locale={locale} loading={loading} failed={failed.includes('fred')} />
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(290px,0.43fr)]">
        <CrossAsset series={series} locale={locale} />
        <MacroBrief current={history.at(-1)} previous={history.at(-21)} language={locale === 'en-US' ? 'en' : 'zh'} date={date} />
      </div>
      <MacroSignals series={series} locale={locale} />
      <EventsAndNews series={series} date={date} onEvents={onEvents} />
      <CapitalSnapshot series={series} etf={etf} />
      {watchlist}
      <details id="macro-method" className={cn(card, 'scroll-mt-3 p-4 text-xs leading-relaxed text-muted-foreground')}>
        <summary className="cursor-pointer font-semibold text-foreground">数据来源与计算口径</summary>
        <div className="mt-2 space-y-2">
          <p>按标普交易日计算。每项指标与此前 252 个有效观测值比较，取分位后加权；避险指标反向计分。</p>
          <p>标普和美元使用 20 个观测日累计变动，实际利率使用 20 个观测日基点变化。可沿用最多 10 个自然日的观测值；超过期限、样本不足或缺少任一因子时不计算总分。</p>
          <p>跨资产只用共同观测日和原始收盘价，基准为区间首日。期货为连续报价，可能受到换月影响。美元净流动性按美联储总资产减财政部一般账户周均值、再减同日隔夜逆回购估算。</p>
          <p><span>最近检查</span> {checkedAt ? date.format(checkedAt) : '—'} {failed.length > 0 && <> · <span>部分来源暂不可用</span></>}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {RISK_FACTORS.map((factor) => <a key={factor.id} href={fredLink(factor.id)} className="inline-flex items-center gap-0.5 text-ai hover:underline">{FRED_SERIES[factor.id]} · {factor.weight * 100}% <ArrowUpRight className="size-3" aria-hidden="true" /></a>)}
            <a href="https://finance.yahoo.com/quote/GC%3DF/" className="text-ai hover:underline">黄金期货 · Yahoo Finance</a>
            <a href="https://finance.yahoo.com/quote/CL%3DF/" className="text-ai hover:underline">WTI 原油期货 · Yahoo Finance</a>
          </div>
        </div>
      </details>
    </div>
  );
}
