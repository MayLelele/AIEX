import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChartCandlestick,
  Check,
  ChevronDown,
  CircleHelp,
  Columns2,
  Equal,
  Gauge,
  MoveRight,
  Scale,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { cn, formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import { date, pct, tone } from './presentation';
import {
  INTERVAL_MS,
  WARMUP,
  fetchBinanceHistoricalDataset,
  type HistoricalDataset,
  type BacktestInterval,
} from './binanceHistory';
import type { SymbolCode } from '@/shared/binance/types';
import { compare, drawdownPeriod, investigate, researchDefaults, type Assumptions } from './research';
import { MiniLine, ResearchChart } from './ResearchChart';
import { ResearchReplay } from './ResearchReplay';
import './research.css';

const frame = 'mx-auto w-full max-w-[1430px] px-4 sm:px-7 lg:px-10';
const control =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-[13px] font-medium hover:bg-muted';
const primary =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-ai px-4 py-2.5 text-[13px] font-semibold text-ai-foreground hover:opacity-90';
const fields = [
  ['initialCapital', '初始资金', 'USDT', 1, 100000000],
  ['riskPerTradePct', '单笔风险', '%', 0.01, 10],
  ['maxLeverage', '杠杆上限', '×', 1, 100],
  ['feeRatePct', '单边手续费', '%', 0, 1],
  ['slippagePct', '单边滑点', '%', 0, 1],
] as const;
function Parameters({ value, save }: { value: Assumptions; save: (v: Assumptions) => void }) {
  const [reset, setReset] = useState(0);
  return (
    <form
      key={String(reset)}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const values = { ...value };
        for (const [k] of fields) values[k] = Number(data.get(k));
        save(values);
      }}
    >
      <p className="mb-5 text-sm text-muted-foreground">所有策略使用相同的风险预算与交易成本。</p>
      {fields.map(([k, label, unit, min, max]) => (
        <label key={k} className="mb-4 flex items-center justify-between gap-3">
          {label}
          <span key="field" className="flex w-44 items-center gap-1 rounded-lg border border-border px-3">
            <input
              name={k}
              type="number"
              required
              step="any"
              min={min}
              max={max}
              defaultValue={(reset ? researchDefaults : value)[k]}
              className="min-w-0 flex-1 py-2"
            />
            <span className="small-label">{unit}</span>
          </span>
        </label>
      ))}
      <div className="mt-6 flex justify-between gap-2">
        <button type="button" className={control} onClick={() => setReset((n) => n + 1)}>
          恢复默认
        </button>
        <button className={primary}>重新对比</button>
      </div>
    </form>
  );
}
function Experiment({
  data,
  value,
  replay,
  go,
}: {
  data: HistoricalDataset;
  value: Assumptions;
  replay: boolean;
  go: (v: boolean) => void;
}) {
  const entries = useMemo(() => compare(data, value), [data, value]);
  const [chosen, pick] = useState(0);
  const [reference, setRef] = useState(1);
  const focus = entries[chosen],
    other = entries[reference],
    s = focus.full;
  const { early, late, stress, sides } = useMemo(() => investigate(data, focus), [data, focus]);
  const { peak, low, recovery } = useMemo(() => drawdownPeriod(s), [s]);
  const [risk, inspect] = useState(false);
  const effect = stress.netReturnPct - s.netReturnPct;
  const maxNet = Math.max(1, ...sides.map((r) => Math.abs(r.net)));
  const choose = (i: number) => {
    if (i === reference) setRef(chosen);
    pick(i);
    inspect(false);
  };
  const info = [
    ['最大回撤', pct(-s.maxDrawdownPct)],
    ['胜率', s.totalTrades ? s.winRatePct.toFixed(1) + '%' : '—'],
    ['成交笔数', s.totalTrades],
    ['期末权益', formatUsd(s.finalEquity)],
  ];
  return (
    <>
      {!data.fundingRates.length && (
        <p role="status" className="mb-4 text-warning">
          资金费率缺失，已排除依赖费率的策略，收益未计资金费。
        </p>
      )}
      {replay ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {entries.map((e, i) => (
              <button
                className={cn(control, chosen === i && 'border-ai/30 bg-secondary text-ai')}
                key={e.meta.id}
                aria-pressed={chosen === i}
                onClick={() => choose(i)}
              >
                {e.meta.name}
              </button>
            ))}
          </div>
          <ResearchReplay key={focus.meta.id + JSON.stringify(value)} dataset={data} focus={focus} />
        </div>
      ) : (
        <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_378px]">
          <section className="surface flex flex-col p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="section-title">{focus.meta.name}</h2>
                <button
                  aria-expanded={risk}
                  className="text-muted-foreground hover:text-ai"
                  title="策略规则与回撤详情"
                  onClick={() => inspect(!risk)}
                >
                  <CircleHelp size={16} />
                </button>
              </div>
              <button
                className="inline-flex items-center gap-1 text-xs font-medium text-ai"
                onClick={() => go(true)}
              >
                逐笔回放 <ArrowUpRight key="arrow" size={14} />
              </button>
            </div>
            {risk && (
              <div className="mt-2 rounded-lg bg-muted p-3 text-xs leading-6">
                {focus.meta.description}
                <br key="break" />
                {s.maxDrawdownPct > 0 && (
                  <>
                    最大回撤 {date(peak.time)} → {date(low.time)} ·{' '}
                    {recovery ? date(recovery.time) + ' 恢复前高' : '截至期末未恢复'}
                  </>
                )}
              </div>
            )}
            <div className="my-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-border pb-5 xl:gap-x-9">
              <div>
                <div className="small-label">净收益率</div>
                <div
                  className={cn(
                    'mt-1 text-[34px] leading-10 font-semibold tracking-tight',
                    tone(s.netReturnPct)
                  )}
                >
                  {pct(s.netReturnPct)}
                </div>
              </div>
              {info.map(([label, v]) => (
                <div key={label}>
                  <div className="small-label">{label}</div>
                  <div className="mt-2 text-[19px] leading-8 font-semibold tracking-tight">{v}</div>
                </div>
              ))}
            </div>
            <div className="mt-auto">
              <ResearchChart key={focus.meta.id} focus={focus} other={other} />
            </div>
            <div className="mt-3 flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground">
              <span>同区间买入持有 {pct(s.benchmarkReturnPct)}</span>
              <span>阴影为后 30% 区间，曲线连续计算</span>
            </div>
          </section>
          <aside className="surface flex flex-col px-4 py-5 sm:px-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="section-title">策略列表</h2>
              <span className="small-label">点击切换主策略</span>
            </div>
            <div className="flex justify-between px-3 text-xs text-muted-foreground">
              <span>策略</span>
              <span>区间收益</span>
            </div>
            <div className="my-2 flex flex-1 flex-col justify-evenly gap-1">
              {entries.map((e, i) => (
                <button
                  key={e.meta.id}
                  onClick={() => choose(i)}
                  aria-pressed={i === chosen}
                  className={cn(
                    'grid grid-cols-[1fr_21%_70px] items-center gap-2 rounded-xl border border-transparent px-3 py-3.5 text-left hover:bg-muted',
                    i === chosen && 'border-ai/20 bg-ai/[.055] hover:bg-ai/[.07]'
                  )}
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold">
                    <i key="pick"
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-full border border-border',
                        i === chosen && 'border-ai bg-ai text-ai-foreground'
                      )}
                    >
                      {i === chosen && <Check size={11} strokeWidth={3} />}
                    </i>
                    {e.meta.name}
                  </span>
                  <MiniLine entry={e} selected={i === chosen} />
                  <b className={cn('text-right text-[13px]', tone(e.full.netReturnPct))}>
                    {pct(e.full.netReturnPct)}
                  </b>
                </button>
              ))}
            </div>
            <label className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs font-medium">
              <span className="flex items-center gap-2 text-muted-foreground">
                <i key="ref" className="w-4 border-t-2 border-dashed border-accent" />
                对照策略
              </span>
              <select
                className="rounded-lg border border-border bg-card px-2 py-2 font-medium"
                value={reference}
                onChange={(e) => setRef(Number(e.target.value))}
              >
                {entries.map((e, i) => (
                  <option key={i} value={i} disabled={i === chosen}>
                    {e.meta.name}
                  </option>
                ))}
              </select>
            </label>
          </aside>
        </div>
      )}
      <div className="mt-6 mb-3 flex flex-wrap items-baseline gap-3">
        <h2 className="text-lg font-semibold">策略检验</h2>
        <span className="small-label">
          {focus.meta.name} · {s.symbol} · {data.interval}
        </span>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <section className="surface p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <Columns2 key="split" size={17} className="text-ai" />
            换一段行情
          </h3>
          <div className="my-5 grid grid-cols-2 divide-x divide-border">
            {[early, late].map((r, i) => (
              <div key={i} className={i ? 'pl-4' : ''}>
                <div className="small-label">{i ? '后 30%' : '前 70%'}</div>
                <div className={cn('my-1 text-xl font-semibold', tone(r.netReturnPct))}>
                  {pct(r.netReturnPct)}
                </div>
                <div className="small-label">{r.totalTrades} 笔</div>
              </div>
            ))}
          </div>
          <p className="small-label leading-5">
            两段均从初始资金空仓起算，后段保留指标预热。
            {late.totalTrades < 10 && '后段不足 10 笔，样本较少。'}
          </p>
        </section>
        <section className="surface p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <Gauge key="cost" size={18} className="text-ai" />
            成本压力测试
          </h3>
          <div className="my-5 flex items-center justify-between gap-2">
            <div>
              <div className="small-label">原始收益</div>
              <div className={cn('my-1 text-xl font-semibold', tone(s.netReturnPct))}>
                {pct(s.netReturnPct)}
              </div>
            </div>
            <MoveRight size={20} className="text-muted-foreground" />
            <div>
              <div className="small-label">双倍成本收益</div>
              <div className={cn('my-1 text-xl font-semibold', tone(stress.netReturnPct))}>
                {pct(stress.netReturnPct)}
              </div>
            </div>
          </div>
          <p className="small-label leading-5">
            手续费与滑点同时翻倍后，收益率变化{' '}
            <b key="change" className={tone(effect)}>
              {formatSignedUsd(effect)}
            </b>{' '}
            个百分点。
          </p>
        </section>
        <section className="surface p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <Scale key="sides" size={18} className="text-ai" />
            多空净贡献
          </h3>
          <div className="my-4 space-y-3">
            {sides.map((r) => (
              <div key={r.side}>
                <div className="mb-1.5 flex justify-between text-xs">
                  <span>
                    {r.side === 'LONG' ? '做多' : '做空'} · {r.count} 笔
                  </span>
                  <b className={tone(r.net)}>{formatSignedUsd(r.net)}</b>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn('h-full rounded-full', r.net > 0 ? 'bg-buy' : 'bg-sell')}
                    style={{ width: (Math.abs(r.net) / maxNet) * 100 + '%' }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="small-label flex items-center gap-1">
            <Equal key="net" size={14} />
            合计 {formatSignedUsd(s.finalEquity - s.initialCapital)} USDT
          </div>
        </section>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-card px-5 py-4 text-xs">
        <b>最大回撤</b>
        <span className="font-semibold text-sell">{pct(-s.maxDrawdownPct)}</span>
        {s.maxDrawdownPct > 0 && (
          <>
            <span>前高 {date(peak.time)}</span>
            <MoveRight size={16} />
            <span>低点 {date(low.time)}</span>
            <MoveRight size={16} />
            <span>{recovery ? date(recovery.time) + ' 恢复前高' : '截至期末未恢复'}</span>
          </>
        )}
        <button onClick={() => go(!replay)} className="ml-auto font-semibold text-ai">
          {replay ? '返回对比' : '查看成交'}
        </button>
      </div>
    </>
  );
}

export function StrategyResearch() {
  const [symbol, setSymbol] = useState<SymbolCode>('BTCUSDT');
  const [interval, change] = useState<BacktestInterval>('1h');
  const [days, period] = useState(90);
  const [value, save] = useState(researchDefaults);
  const [replay, go] = useState(false);
  const [reload, retry] = useState(0);
  const [data, load] = useState<HistoricalDataset | null>(null);
  const [progress, stage] = useState(0);
  const [error, fail] = useState(false);
  const [panel, open] = useState<'rules' | 'settings' | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (panel) modal.current?.showModal();
    else modal.current?.close();
  }, [panel]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    load(null);
    stage(0);
    fail(false);
    const timer = setTimeout(() => {
      fetchBinanceHistoricalDataset(
        symbol,
        interval,
        days,
        (p) => {
          if (!signal.aborted) stage(p);
        },
        signal
      )
        .then((ds) => {
          if (!signal.aborted) load(ds);
        })
        .catch(() => {
          if (!signal.aborted) {
            fail(true);
            controller.abort();
          }
        });
    }, 100);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [symbol, interval, days, reload]);
  const ready =
    data &&
    data.interval === interval &&
    data.symbol === symbol &&
    data.candles.length === (days * 86400000) / INTERVAL_MS[interval] + WARMUP;
  const last = ready ? data.candles.at(-1)! : null;
  return (
    <main className="research font-tabular min-h-dvh bg-background pb-8 text-sm text-foreground">
      <header className="border-b border-border bg-card">
        <div className={cn(frame, 'flex flex-wrap items-center justify-between gap-x-6 lg:gap-x-12')}>
          <div className="flex h-16 items-center gap-2 font-semibold tracking-tight">
            <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden className="text-ai">
              <rect width="36" height="36" rx="10" fill="currentColor" />
              <path
                d="M6 23L14 15L19 20L29 10 M11 27L14 24L19 29L29 19"
                fill="none"
                stroke="var(--card)"
                strokeWidth="3"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-xl">Toowhale</span>
            <span className="hidden border-l border-border pl-3 text-sm text-muted-foreground sm:inline">
              策略研究
            </span>
          </div>
          <nav className="order-3 flex h-12 w-full gap-7 sm:order-none sm:mr-auto sm:h-16 sm:w-auto">
            {['策略对比', '交易回放'].map((t, i) => (
              <button
                key={t}
                aria-pressed={replay === !!i}
                className={cn(
                  'flex items-center gap-2 border-b-2 border-transparent font-medium text-muted-foreground',
                  replay === !!i && 'border-ai text-ai'
                )}
                onClick={() => go(!!i)}
              >
                {i ? <ChartCandlestick key="icon" size={16} /> : <Columns2 key="icon" size={16} />} {t}
              </button>
            ))}
          </nav>
          <button
            className="flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-ai"
            onClick={() => open('rules')}
          >
            <CircleHelp key="help" size={16} />
            回测口径
          </button>
        </div>
      </header>
      <div className={frame}>
        <div className="flex flex-wrap items-center justify-between gap-4 py-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex items-center">
                <select
                  className="appearance-none bg-transparent pr-7 text-2xl font-bold tracking-tight"
                  value={symbol}
                  aria-label="永续合约"
                  onChange={(e) => setSymbol(e.target.value as SymbolCode)}
                >
                  {['BTCUSDT', 'ETHUSDT', 'SOLUSDT'].map((s) => (
                    <option key={s} value={s}>
                      {s.slice(0, 3)}/USDT
                    </option>
                  ))}
                </select>
                <ChevronDown size={19} className="pointer-events-none absolute right-0" />
              </label>
              <span className="rounded-md border border-border bg-card px-2 py-1 text-xs font-medium">
                永续合约
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <i key="status" className={cn('size-1.5 rounded-full', ready ? 'bg-buy' : 'bg-warning')} />{' '}
              Binance
              {last && ready && (
                <span key="dates">
                  {date(data.candles[WARMUP].time).slice(0, 10)} —{' '}
                  {date(last.time + INTERVAL_MS[interval] / 1000).slice(0, 10)}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              className={control}
              value={interval}
              aria-label="K 线周期"
              onChange={(e) => change(e.target.value as BacktestInterval)}
            >
              {['15m', '1h', '4h'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <div className="flex rounded-lg border border-border bg-card p-1">
              {[30, 90, 180].map((d) => (
                <button
                  key={d}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-[13px] font-medium text-muted-foreground',
                    d === days && 'bg-secondary text-ai'
                  )}
                  aria-pressed={d === days}
                  onClick={() => period(d)}
                >
                  {d} 天
                </button>
              ))}
            </div>
            <button className={cn(primary, 'max-sm:w-full')} onClick={() => open('settings')}>
              <SlidersHorizontal key="settings" size={15} />
              实验设置
            </button>
          </div>
        </div>
        {ready ? (
          <Experiment
            key={symbol + interval + days}
            data={data}
            value={value}
            replay={replay}
            go={(next) => {
              go(next);
              window.scrollTo(0, 0);
            }}
          />
        ) : (
          <div className="surface flex min-h-[430px] flex-col items-center justify-center gap-4 p-6 text-center">
            <ChartCandlestick className="text-ai" size={36} />
            {error ? (
              <>
                <p>无法获取完整历史行情，请检查网络或切换区间。</p>
                <button className={primary} onClick={() => retry(reload + 1)}>
                  重试
                </button>
              </>
            ) : (
              <>
                <p>加载历史行情 {progress}%</p>
                <div className="h-1.5 w-48 rounded-full bg-muted">
                  <div className="h-full rounded-full bg-ai" style={{ width: progress + '%' }} />
                </div>
              </>
            )}
          </div>
        )}
        <footer className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <span>初始资金 {formatUsd(value.initialCapital)} USDT</span>
          <span>单笔风险 {value.riskPerTradePct}%</span>
          <span>杠杆上限 {value.maxLeverage}×</span>
          <span>单边手续费 {value.feeRatePct}%</span>
          <span>单边滑点 {value.slippagePct}%</span>
          <span className="lg:ml-auto">历史模拟，未模拟强平</span>
        </footer>
      </div>
      <dialog
        ref={modal}
        onClose={() => open(null)}
        className="m-auto max-h-[90dvh] w-[min(92vw,460px)] rounded-2xl border border-border p-6 shadow-xl"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{panel === 'rules' ? '回测口径' : '实验设置'}</h2>
          <button aria-label="关闭" onClick={() => open(null)}>
            <X size={19} />
          </button>
        </div>
        {panel === 'settings' ? (
          <Parameters
            value={value}
            save={(v) => {
              save(v);
              open(null);
            }}
          />
        ) : (
          <div className="space-y-4 leading-6 text-muted-foreground">
            <p>
              同区间统一起始资金，额外取 200 根 K
              线预热。按本地时区显示，收盘确认信号，下一根开盘成交。持有基准不计成本。
            </p>
            <p>
              以 14 期 ATR 的 1.8 倍和入场价的 0.35% 中较大者为 1R 距离。固定止盈策略在 1R 减半、2.2R
              离场。趋势回踩使用移动止损。平仓后冷却 4 根。
            </p>
            <p>
              净盈亏含双边手续费、滑点与可用资金费。最大回撤按收盘权益计算。未模拟强平、深度和最小委托量，历史表现不能预测未来。
            </p>
            <p>
              后 30%
              单独从空仓开始，用于观察不同时段的表现。所有策略在整个区间内可见，反复调参后不能视为盲测。
            </p>
          </div>
        )}
      </dialog>
    </main>
  );
}
