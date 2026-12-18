import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { cn, formatUsd } from '@/shared/lib/cn';
import type { BacktestSummary } from './backtestEngine';
import { date, pct } from './presentation';

export function EquityCurveChart({ summary: s }: { summary: BacktestSummary }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [benchmark, showBenchmark] = useState(true);
  const [balance, setBalance] = useState(false);
  const [index, hover] = useState<number | null>(null);
  const id = useId();
  const points = s.equityCurve;
  const height = width < 500 ? 225 : 295;
  const chart = useMemo(() => {
    const right = Math.max(width - (balance ? 86 : 60), 1);
    const bottom = height - 85;
    const top = 14;
    let min = s.initialCapital,
      max = min;
    for (const p of points) {
      min = Math.min(min, p.equity, benchmark ? p.benchmarkEquity : min);
      max = Math.max(max, p.equity, benchmark ? p.benchmarkEquity : max);
    }
    const margin = Math.max((max - min) * 0.08, s.initialCapital * 0.0005);
    min -= margin;
    max += margin;
    const x = (i: number) => (right * i) / (points.length - 1);
    const y = (v: number) => top + ((max - v) / (max - min)) * (bottom - top);
    const dd = (v: number) => bottom + 21 + (v / Math.max(s.maxDrawdownPct, 0.01)) * 36;
    function path(field: 'equity' | 'benchmarkEquity' | 'drawdownPct') {
      const project = field === 'drawdownPct' ? dd : y;
      return points
        .map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + project(p[field]).toFixed(2))
        .join('');
    }
    return {
      right,
      bottom,
      min,
      max,
      x,
      y,
      dd,
      line: path('equity'),
      base: benchmark ? path('benchmarkEquity') : '',
      draw: path('drawdownPct'),
    };
  }, [s, points, width, height, balance, benchmark]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const { right, bottom, min, max, x, y, dd, line, base, draw } = chart;
  const p = index === null ? null : points[index];
  const value = (v: number) => (balance ? formatUsd(v) : pct((v / s.initialCapital - 1) * 100));
  const ticks = width < 400 ? 3 : width < 650 ? 5 : 8;
  return (
    <div className="px-3 pt-4 pb-2 @lg:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">收益与回撤</h3>
        <div className="flex rounded-md bg-muted p-0.5">
          {['收益率', '权益'].map((label, i) => (
            <button
              key={label}
              aria-pressed={balance === !!i}
              onClick={() => setBalance(!!i)}
              className={cn(
                'px-3 py-1 rounded text-muted-foreground',
                balance === !!i && 'bg-accent text-foreground'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span key="line" className="h-0.5 w-4 bg-buy" />
          策略{' '}
          <b key="value" className="text-foreground">
            {value(s.finalEquity)}
          </b>
        </span>
        <button
          aria-pressed={benchmark}
          onClick={() => showBenchmark(!benchmark)}
          className={cn('flex items-center gap-1.5', !benchmark && 'opacity-50 line-through')}
        >
          <span key="base" className="w-4 border-t-2 border-dashed border-warning" />
          买入持有{' '}
          <b key="value" className="text-foreground">
            {value(points[points.length - 1].benchmarkEquity)}
          </b>
        </button>
        <span className="flex items-center gap-1.5">
          <span key="draw" className="h-2 w-3 bg-sell/60" />
          回撤
        </span>
      </div>
      <div
        ref={ref}
        className="relative mt-1 cursor-crosshair touch-pan-y select-none"
        style={{ height }}
        onPointerLeave={() => hover(null)}
        onPointerMove={(e) =>
          hover(
            Math.max(
              0,
              Math.min(
                points.length - 1,
                Math.round(
                  ((e.clientX - e.currentTarget.getBoundingClientRect().left) / right) * (points.length - 1)
                )
              )
            )
          )
        }
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            className="text-[10px] text-muted-foreground"
            role="img"
            aria-label="策略表现与持有基准"
          >
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="var(--buy)" stopOpacity=".21" />
                <stop offset="100%" stopColor="var(--buy)" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const v = min + (max - min) * f;
              return (
                <g key={f}>
                  <path d={`M0 ${y(v)}h${right}`} stroke="var(--border)" strokeDasharray="3 4" />
                  <text x={width - 1} y={y(v) + 3} fill="currentColor" textAnchor="end">
                    {value(v)}
                  </text>
                </g>
              );
            })}
            {Array.from({ length: ticks }, (_, i) => {
              const k = Math.round((i * (points.length - 1)) / (ticks - 1));
              return (
                <g key={i}>
                  <path d={`M${x(k)} 14V${height - 22}`} stroke="var(--border)" opacity=".6" />
                  <text x={x(k)} y={height - 5} textAnchor={i ? 'middle' : 'start'} fill="currentColor">
                    {date(points[k].time).slice(5, 10)}
                  </text>
                </g>
              );
            })}
            <path d={line + `L${right} ${bottom}H0Z`} fill={`url(#${id})`} />
            <path
              d={`M0 ${y(s.initialCapital)}H${right}`}
              stroke="currentColor"
              opacity=".45"
              strokeDasharray="4 3"
            />
            {benchmark && (
              <path
                d={base}
                stroke="var(--warning)"
                opacity=".82"
                strokeWidth="1.25"
                fill="none"
                strokeDasharray="4 3"
              />
            )}
            <path d={line} fill="none" stroke="var(--buy)" strokeWidth="1.8" strokeLinejoin="round" />
            <circle cx={right} cy={y(s.finalEquity)} r="3" fill="var(--buy)" />
            <path
              d={draw + `L${right} ${dd(0)}H0Z`}
              fill="var(--sell)"
              fillOpacity=".22"
              stroke="var(--sell)"
              strokeWidth="1"
            />
            <text x={width - 1} y={dd(0) + 3} fill="currentColor" textAnchor="end">
              0%
            </text>
            {!!s.maxDrawdownPct && (
              <text x={width - 1} y={dd(s.maxDrawdownPct) + 3} fill="currentColor" textAnchor="end">
                {pct(-s.maxDrawdownPct)}
              </text>
            )}
            {p && index !== null && (
              <g>
                <path d={`M${x(index)} 0V${height - 22}`} stroke="currentColor" strokeDasharray="3 3" />
                <circle cx={x(index)} cy={y(p.equity)} r="4" fill="var(--buy)" />
              </g>
            )}
          </svg>
        )}
        {p && index !== null && (
          <div
            style={x(index) > right / 2 ? { left: 4 } : { right: 4 }}
            className="absolute top-3 pointer-events-none rounded-md border border-border bg-popover p-3 text-[11px] shadow-lg"
          >
            <div>{date(p.time)}</div>
            <div className="text-buy">策略 {value(p.equity)}</div>
            {benchmark && <div className="text-warning">买入持有 {value(p.benchmarkEquity)}</div>}
            <div className="text-sell">回撤 {pct(-p.drawdownPct)}</div>
          </div>
        )}
      </div>
    </div>
  );
}
