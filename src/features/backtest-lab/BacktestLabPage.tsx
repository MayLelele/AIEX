import { useEffect, useRef, useState } from 'react';
import {
  ChartNoAxesCombined,
  CircleAlert,
  History,
  LoaderCircle,
  Play,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { cn, formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import { runBacktest, type OptimizerCandidate } from './backtestEngine';
import {
  closedBoundary,
  fetchBinanceHistoricalDataset,
  INTERVAL_MS,
  type HistoricalDataset,
} from './binanceHistory';
import { EquityCurveChart } from './EquityCurveChart';
import { Settings, defaults, valid } from './Settings';
import { ReportDetails, tabs } from './ReportDetails';
import { type Report, type Setup, date, pct, ratio, strategy, tone } from './presentation';

let recent: Report[] = [];

function Overview({ report }: { report: Report }) {
  const { summary: s, setup } = report;
  const metrics = [
    [
      '净收益率',
      pct(s.netReturnPct),
      formatSignedUsd(s.finalEquity - s.initialCapital) + ' USDT',
      tone(s.netReturnPct),
    ],
    ['最大回撤', pct(-s.maxDrawdownPct), '收盘权益', tone(-s.maxDrawdownPct)],
    ['胜率', s.totalTrades ? s.winRatePct.toFixed(2) + '%' : '—', `${s.winTrades} / ${s.totalTrades}`],
    ['盈利因子', ratio(s.profitFactor), '总盈利 / 总亏损'],
    ['成交笔数', s.totalTrades, '已平仓'],
  ];
  return (
    <section className="@container min-w-0 bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 py-4 @lg:px-5">
        <h2 className="text-lg font-semibold tracking-tight">{s.symbol}</h2>
        <span className="rounded bg-accent px-1.5 py-0.5 text-[11px]">{setup.interval}</span>
        <span className="font-medium">{strategy(s.strategyId).name}</span>
        <div className="flex flex-wrap gap-x-2 text-[11px] text-muted-foreground @2xl:ml-auto">
          <span title={date(s.startTime) + ' — ' + date(s.endTime)}>
            {date(s.startTime).slice(0, 10)} — {date(s.endTime).slice(0, 10)}
          </span>
          <span>· {s.barsCount.toLocaleString('en-US')} 根</span>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-y-4 border-b border-border px-3 py-4 @lg:px-5 @xl:grid-cols-[1.4fr_1.2fr_1fr_1fr_.8fr]">
        {metrics.map(([label, value, sub, color], i) => (
          <div
            key={label}
            className={cn(
              'min-w-0 @xl:pl-4 @xl:border-l @xl:border-border',
              !i && 'col-span-2 @xl:col-span-1 @xl:border-0 @xl:pl-0'
            )}
          >
            <dt className="text-muted-foreground">{label}</dt>
            <dd
              className={cn(
                'my-1 text-lg font-semibold leading-7 tracking-tight @3xl:text-[22px]',
                color,
                !i && 'text-[26px] @3xl:text-[28px]'
              )}
            >
              {value}
            </dd>
            <dd className="text-[11px] text-muted-foreground">{sub}</dd>
          </div>
        ))}
      </dl>
      {!report.dataset.fundingRates.length && (
        <p className="px-4 pt-3 text-warning">资金费率不完整，本次未计入资金费。</p>
      )}
      {!s.totalTrades && (
        <p className="px-4 pt-3 text-warning">区间内未触发入场条件。可延长回测区间或更换策略。</p>
      )}
      <EquityCurveChart summary={s} />
      <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border px-4 py-3 text-[11px] text-muted-foreground">
        <span>
          期末权益{' '}
          <b key="value" className="text-foreground">
            {formatUsd(s.finalEquity)} USDT
          </b>
        </span>
        <span>
          手续费{' '}
          <b key="value" className="text-foreground">
            {formatUsd(s.totalFeesUsd)}
          </b>
        </span>
        <span>
          年化夏普{' '}
          <b key="value" className="text-foreground">
            {ratio(s.sharpeRatio)}
          </b>
        </span>
        <span className="ml-auto">截至 {date(s.endTime)}</span>
      </div>
    </section>
  );
}

export function BacktestLabPage() {
  const [report, setReport] = useState<Report | undefined>(recent[0]);
  const [setup, update] = useState<Setup>(report?.setup ?? defaults);
  const [editing, edit] = useState(false);
  const [tab, select] = useState(tabs[0]);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [error, setError] = useState('');
  const [candidates, setCandidates] = useState<OptimizerCandidate[] | null>(null);
  const job = useRef<AbortController | null>(null);
  const worker = useRef<Worker | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = !!progress;
  const dirty = !!report && JSON.stringify(report.setup) !== JSON.stringify(setup);

  function cancel() {
    job.current?.abort();
    worker.current?.terminate();
    setProgress(null);
  }
  function show(r: Report) {
    setReport(r);
    update(r.setup);
    setCandidates(null);
    select(tabs[0]);
    setError('');
    area.current?.scrollTo(0, 0);
  }
  async function run(input: Setup, snapshot?: HistoricalDataset) {
    if (!valid(input)) return;
    edit(false);
    cancel();
    setError('');
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    const { symbol, interval, days, config } = input;
    setProgress({ pct: 2, label: '加载历史行情' });
    try {
      const end = closedBoundary(interval);
      const cached = recent.find(
        (r) =>
          r.setup.symbol === symbol &&
          r.setup.interval === interval &&
          r.setup.days === days &&
          r.summary.endTime * 1000 === end &&
          r.dataset.fundingRates.length
      )?.dataset;
      const dataset =
        snapshot ??
        cached ??
        (await fetchBinanceHistoricalDataset(
          symbol,
          interval,
          days,
          (pct, label) => {
            if (!signal.aborted) setProgress({ pct, label });
          },
          signal,
          end
        ));
      signal.throwIfAborted();
      const summary = runBacktest(symbol, dataset.candles, dataset.fundingRates, config);
      const result = { summary, setup: input, dataset, created: Date.now() };
      recent = [result, ...recent].slice(0, 6);
      show(result);
    } catch (e) {
      if (signal.aborted) return;
      controller.abort();
      setError(
        e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
          ? e.message
          : '无法获取币安历史数据，请检查网络后重试。'
      );
    } finally {
      if (job.current === controller) setProgress(null);
    }
  }
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!recent.length && !job.current) void run(defaults);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      job.current?.abort();
      worker.current?.terminate();
    };
  }, []);
  useEffect(() => {
    if (editing) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editing]);
  function optimize() {
    if (!report || busy) return;
    setError('');
    setProgress({ label: '训练并验证参数组合', pct: 0 });
    const fail = () => {
      cancel();
      setError('寻优失败，请重新运行回测。');
    };
    try {
      const task = new Worker(new URL('./optimizer.worker.ts', import.meta.url), { type: 'module' });
      worker.current = task;
      task.onmessage = ({ data }: MessageEvent<OptimizerCandidate[]>) => {
        setCandidates(data);
        select(tabs[2]);
        cancel();
      };
      task.onerror = fail;
      task.postMessage({ dataset: report.dataset, config: report.setup.config });
    } catch {
      fail();
    }
  }
  const settings = (
    <Settings
      setup={setup}
      update={update}
      busy={busy}
      dirty={dirty}
      run={() => void run(setup)}
      close={() => edit(false)}
    />
  );
  return (
    <main className="font-tabular flex min-h-0 flex-1 flex-col text-xs [&_button:enabled]:cursor-pointer [&_button:disabled]:opacity-40 [&_select]:cursor-pointer">
      <header className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-3 sm:px-5">
        <ChartNoAxesCombined size={19} className="hidden text-buy sm:block" />
        <h1 className="text-base font-semibold">策略回测</h1>
        <span className="hidden border-l border-border pl-3 text-muted-foreground sm:ml-2 sm:inline">
          币安 U 本位永续 · 历史模拟
        </span>
        <button
          className="ml-auto hidden items-center gap-1.5 text-muted-foreground hover:text-foreground sm:flex"
          disabled={!report}
          onClick={() => {
            select(tabs[3]);
            details.current?.scrollIntoView({ block: 'start' });
          }}
        >
          <History key="history" size={15} />
          运行记录
        </button>
        <button
          className="ml-auto flex items-center gap-1.5 rounded-md border border-border px-2 py-2 sm:ml-2 min-[960px]:hidden"
          disabled={busy}
          onClick={() => edit(true)}
        >
          <SlidersHorizontal key="settings" size={14} />
          策略配置
        </button>
        <button
          className="rounded-md bg-foreground p-2 text-background min-[960px]:hidden"
          aria-label="运行回测"
          disabled={busy || !valid(setup)}
          onClick={() => void run(setup)}
        >
          <Play size={14} fill="currentColor" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 gap-1.5 pt-1.5">
        <div className="min-w-0 flex-1 overflow-y-auto pb-20" ref={area}>
          {progress && (
            <div role="status" className="sticky top-0 z-10 flex items-center gap-2 bg-popover p-4">
              <LoaderCircle size={16} />
              {progress.label} {progress.pct > 0 && progress.pct + '%'}
              <button onClick={cancel} className="ml-auto flex items-center gap-1">
                <X key="cancel" size={14} />
                取消
              </button>
              <div className="absolute inset-x-0 bottom-0 h-0.5 bg-accent">
                <div className="h-full bg-buy" style={{ width: progress.pct + '%' }} />
              </div>
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-popover p-4 text-warning"
            >
              <CircleAlert size={16} />
              {error}
              {report && <span>下方保留上次报告</span>}
              <button disabled={!valid(setup)} className="ml-auto underline" onClick={() => void run(setup)}>
                重试
              </button>
            </div>
          )}
          {dirty && <p className="bg-muted p-2 text-warning min-[960px]:hidden">参数已修改，报告尚未更新</p>}
          {report ? (
            <div className="space-y-1.5">
              <Overview key={report.created} report={report} />
              <div ref={details}>
                <ReportDetails
                  key={report.created}
                  report={report}
                  history={recent}
                  restore={show}
                  tab={tab}
                  select={select}
                  optimize={optimize}
                  busy={busy}
                  candidates={candidates}
                  apply={(c) => void run({ ...report.setup, config: c.config }, report.dataset)}
                />
              </div>
            </div>
          ) : (
            <div className="flex min-h-80 flex-col items-center justify-center gap-4 bg-card p-5 text-center">
              <ChartNoAxesCombined className="text-muted-foreground" size={36} />
              <div className="text-base font-semibold">
                {setup.symbol} · {setup.interval} · {setup.days} 天
              </div>
              <p className="text-muted-foreground">
                {strategy(setup.config.strategyId).name} ·{' '}
                {((setup.days * 86400000) / INTERVAL_MS[setup.interval]).toLocaleString('en-US')} 根
              </p>
              {!busy && (
                <button
                  disabled={!valid(setup)}
                  className="rounded-md bg-foreground px-5 py-2 text-background"
                  onClick={() => void run(setup)}
                >
                  运行回测
                </button>
              )}
            </div>
          )}
        </div>
        <aside className="hidden w-[300px] shrink-0 min-[960px]:block xl:w-[332px]">{settings}</aside>
      </div>
      <dialog
        ref={dialog}
        onCancel={() => edit(false)}
        onClose={() => edit(false)}
        className="m-auto h-[min(90dvh,840px)] w-[min(94vw,400px)] rounded-xl border border-border bg-card text-foreground backdrop:bg-background/80"
      >
        {editing && settings}
      </dialog>
    </main>
  );
}
