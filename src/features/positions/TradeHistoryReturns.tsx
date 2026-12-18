import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchBinanceCandles } from '@/shared/binance/publicRest';
import type { CandleBar } from '@/shared/binance/types';
import { cn, formatSignedUsd } from '@/shared/lib/cn';
import type { TradeRecord } from '@/shared/paper-engine/paperStore';

const DAY_COUNT = 7;
const BTC_INTERVAL_MS = 15 * 60_000;
const chartWidth = 1000;
const axisValue = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const dateLabel = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit' });

export function isClosingTrade(record: TradeRecord) {
  return record.action.startsWith('CLOSE_') || record.action.startsWith('PARTIAL_CLOSE_');
}

function nextMidnight(date: number) {
  const next = new Date(date);
  return next.setDate(next.getDate() + 1);
}

function btcPriceAt(candles: CandleBar[], time: number, now: number) {
  for (let index = candles.length - 1; index >= 0; index--) {
    const candle = candles[index];
    const open = candle.time * 1000;
    if (open === time && time < now) return candle.open;
    if (open > time) continue;
    const close = open + BTC_INTERVAL_MS;
    if (time >= now || close <= time) return time - close < BTC_INTERVAL_MS ? candle.close : undefined;
  }
  return undefined;
}

function lineDomain(values: number[]) {
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 0);
  if (min === max) return { min: -1, max: 1 };
  const padding = (max - min) * 0.1;
  return { min: min - padding, max: max + padding };
}

function lineY(value: number, domain: ReturnType<typeof lineDomain>) {
  return (1 - (value - domain.min) / (domain.max - domain.min)) * 100;
}

function emptySummary() {
  return { pnl: 0, profit: 0, loss: 0, closed: 0, missing: 0 };
}

function addFill(summary: ReturnType<typeof emptySummary>, pnl?: number) {
  summary.closed++;
  if (pnl === undefined || !Number.isFinite(pnl)) {
    summary.missing++;
    return;
  }
  summary.pnl += pnl;
  summary.profit += Math.max(pnl, 0);
  summary.loss += Math.min(pnl, 0);
}

function formatHour(hour: number) {
  return `${String(hour).padStart(2, '0')}:00`;
}

function summarizeDays(records: TradeRecord[], today: number) {
  const boundaries = Array.from({ length: DAY_COUNT + 1 }, (_, index) => {
    const date = new Date(today);
    return date.setDate(date.getDate() + index - DAY_COUNT + 1);
  });
  const days = boundaries.slice(0, DAY_COUNT).map((date) => ({
    date, ...emptySummary(),
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, ...emptySummary() })),
  }));

  for (const record of records) {
    if (!isClosingTrade(record) || record.timestamp < boundaries[0]) continue;
    const index = boundaries.findIndex((end) => record.timestamp < end) - 1;
    const day = days[index];
    if (!day) continue;

    addFill(day, record.realizedPnl);
    addFill(day.hours[new Date(record.timestamp).getHours()], record.realizedPnl);
  }
  return days;
}

function pnlColor(pnl: number) {
  if (pnl > 0) return 'text-buy';
  if (pnl < 0) return 'text-sell';
  return 'text-muted-foreground';
}

export function TradeHistoryReturns({ records }: { records: TradeRecord[] }) {
  const [now, setNow] = useState(Date.now);
  const today = new Date(now).setHours(0, 0, 0, 0);
  const [candles, setCandles] = useState<CandleBar[]>([]);
  const [btcLoading, setBtcLoading] = useState(true);
  const chartRef = useRef<HTMLDivElement>(null);
  const [hourly, setHourly] = useState(true);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let request: AbortController | undefined;
    const refresh = async () => {
      setNow(Date.now());
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const snapshot = await fetchBinanceCandles('BTCUSDT', '15m', 730, controller.signal);
        if (active && !controller.signal.aborted) setCandles(snapshot);
      } catch {
        if (active && !controller.signal.aborted) setCandles([]);
      } finally {
        if (active && !controller.signal.aborted) setBtcLoading(false);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      request?.abort();
    };
  }, []);

  const days = useMemo(() => summarizeDays(records, today), [records, today]);
  const day = days.find((item) => item.date === selectedDate) ?? days[days.length - 1];
  const todayHour = new Date(now).getHours();
  const hours = day.date === today ? day.hours.slice(0, todayHour + 1) : day.hours;
  const hour = selectedHour ?? hours.filter((item) => item.closed > 0).at(-1)?.hour ?? hours.length - 1;
  const start = hourly ? day.date : days[0].date;
  const btcBase = btcPriceAt(candles, start, now);
  const buckets = hourly
    ? hours.map((item) => ({
      ...item, id: item.hour, label: formatHour(item.hour),
      end: new Date(day.date).setHours(item.hour + 1, 0, 0, 0),
    }))
    : days.map((item) => ({ ...item, id: item.date, label: dateLabel.format(item.date), end: nextMidnight(item.date) }));
  let cumulative = 0;
  const points = buckets.map((bucket, index) => {
    cumulative += bucket.pnl;
    const price = btcPriceAt(candles, Math.min(now, bucket.end), now);
    return {
      ...bucket,
      cumulative,
      x: ((index + 0.5) / buckets.length) * chartWidth,
      btc: btcBase && price ? (price / btcBase - 1) * 100 : undefined,
    };
  });
  const selectedId = hourly ? hour : day.date;
  const selected = points.find((point) => point.id === selectedId) ?? points[points.length - 1];
  const selectedLabel = hourly ? `${formatHour(hour)}–${formatHour(hour + 1)}` : dateLabel.format(day.date);
  const pnlDomain = lineDomain(points.map((point) => point.cumulative));
  const btcValues = points.flatMap((point) => point.btc === undefined ? [] : [point.btc]);
  const btcDomain = lineDomain(btcValues);
  const pnlY = (value: number) => lineY(value, pnlDomain);
  const btcY = (value: number) => lineY(value, btcDomain);
  const pnlPath = `M0 ${pnlY(0)} ${points.map((point) => `L${point.x} ${pnlY(point.cumulative)}`).join(' ')}`;
  let previousBtc = btcBase !== undefined;
  const btcPath = [
    previousBtc ? `M0 ${btcY(0)}` : '',
    ...points.map((point) => {
      const command = previousBtc ? 'L' : 'M';
      previousBtc = point.btc !== undefined;
      return point.btc === undefined ? '' : `${command}${point.x} ${btcY(point.btc)}`;
    }),
  ].join(' ');

  function selectDate(date: number) {
    setSelectedDate(date);
    setSelectedHour(null);
  }

  useEffect(() => {
    const viewport = chartRef.current;
    const active = viewport?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!viewport || !active) return;
    const left = active.offsetLeft + (active.parentElement?.offsetLeft ?? 0);
    const right = left + active.offsetWidth;
    if (left < viewport.scrollLeft) viewport.scrollLeft = left;
    if (right > viewport.scrollLeft + viewport.clientWidth) viewport.scrollLeft = right - viewport.clientWidth;
  }, [hourly, selectedId]);

  return (
    <section className="mb-4 overflow-hidden rounded-xl border border-border bg-background font-tabular" aria-label="收益图表">
      <div className="min-w-0 px-3 py-3 sm:px-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h2 className="text-xs font-medium text-muted-foreground">{hourly ? '单日已实现盈亏' : '近 7 天已实现盈亏'}</h2>
            <strong className={cn('text-lg font-semibold tracking-tight', pnlColor(cumulative))}>{formatSignedUsd(cumulative)} USDT</strong>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hourly ? (
              <select
                aria-label="选择收益日期"
                value={day.date}
                onChange={(event) => selectDate(Number(event.target.value))}
                className="cursor-pointer rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground"
              >
                {days.map((item) => <option key={item.date} value={item.date}>{dateLabel.format(item.date)}</option>)}
              </select>
            ) : (
              <span className="rounded-md border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground">
                {dateLabel.format(days[0].date)} – {dateLabel.format(today)}
              </span>
            )}
            <div className="flex items-center rounded-md border border-border bg-muted p-0.5 text-xs" role="group" aria-label="收益图表周期">
              {[true, false].map((showHours) => (
                <button
                  key={String(showHours)}
                  type="button"
                  aria-pressed={hourly === showHours}
                  onClick={() => setHourly(showHours)}
                  className={cn(
                    'cursor-pointer rounded px-2 py-1',
                    hourly === showHours ? 'bg-card font-medium text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {showHours ? '按小时' : '按天'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 bg-ai" />累计盈亏 (USDT)</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3 bg-warning" />BTC 涨跌 (%)</span>
          {btcValues.length === 0 && <span>{btcLoading ? '正在加载 BTC 行情' : '暂无 BTC 行情'}</span>}
        </div>
        <div ref={chartRef} className="overflow-x-auto">
          <div className="relative min-w-[24rem] px-9">
            <div className="relative h-24">
              <div className="absolute inset-0 border-y border-border/70" aria-hidden="true" />
              <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" aria-hidden="true" />
              <div className="absolute inset-y-0 -left-9 flex w-8 flex-col justify-between text-right text-[10px] leading-none text-muted-foreground" aria-hidden="true">
                <span>{axisValue.format(pnlDomain.max)}</span>
                <span>{axisValue.format(pnlDomain.min)}</span>
              </div>
              {btcValues.length > 0 && (
                <div className="absolute -right-9 inset-y-0 flex w-8 flex-col justify-between text-[10px] leading-none text-warning" aria-hidden="true">
                  <span>{axisValue.format(btcDomain.max)}%</span>
                  <span>{axisValue.format(btcDomain.min)}%</span>
                </div>
              )}
              <svg viewBox={`0 0 ${chartWidth} 100`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
                <path d={`${pnlPath} L${points[points.length - 1].x} 100 L0 100 Z`} className="fill-ai/[0.08]" />
                <path d={btcPath} fill="none" className="stroke-warning" strokeWidth="1.5" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
                <path d={pnlPath} fill="none" className="stroke-ai" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                <line x1={selected.x} x2={selected.x} y1="0" y2="100" className="stroke-muted-foreground/60" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ai ring-2 ring-background" style={{ left: `${selected.x / 10}%`, top: `${pnlY(selected.cumulative)}%` }} />
              {selected.btc !== undefined && <span className="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-warning ring-2 ring-background" style={{ left: `${selected.x / 10}%`, top: `${btcY(selected.btc)}%` }} />}
            </div>
            <div className="relative -mt-24 grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
              {points.map((point, index) => (
                <button
                  key={point.id}
                  type="button"
                  title={`${point.label} · ${formatSignedUsd(point.pnl)} USDT`}
                  aria-pressed={selected.id === point.id}
                  onClick={() => hourly ? setSelectedHour(point.id) : selectDate(point.id)}
                  className="min-w-0 cursor-pointer rounded-sm pt-24 text-center text-[10px] text-muted-foreground hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className={cn('block pt-1', selected.id === point.id && 'text-foreground')}>
                    {!hourly || index % 3 === 0 ? (hourly ? point.label.slice(0, 2) : point.label) : <span className="sr-only">{point.label}</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border pt-2 text-xs text-muted-foreground" aria-live="polite">
          <span className="font-medium text-foreground">{selectedLabel}</span>
          <span>净盈亏 <strong className={pnlColor(selected.pnl)}>{formatSignedUsd(selected.pnl)} USDT</strong></span>
          <span>累计 <span className={pnlColor(selected.cumulative)}>{formatSignedUsd(selected.cumulative)} USDT</span></span>
          <span>盈利 <span className={pnlColor(selected.profit)}>{formatSignedUsd(selected.profit)}</span></span>
          <span>亏损 <span className={pnlColor(selected.loss)}>{formatSignedUsd(selected.loss)}</span></span>
          <span>平仓笔数 <span className="text-foreground">{selected.closed}</span></span>
          {selected.btc !== undefined && <span>BTC <span className="text-warning">{formatSignedUsd(selected.btc)}%</span></span>}
          {selected.missing > 0 && <span>部分成交缺少盈亏数据</span>}
        </div>
      </div>
    </section>
  );
}
