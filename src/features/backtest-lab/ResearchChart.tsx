import { useId, useMemo, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { date, pct } from './presentation';
import type { Entry } from './research';

type Mode = '收益率' | '回撤';
const val = (entry: Entry, mode: Mode) =>
  entry.full.equityCurve.map((p) =>
    mode === '收益率' ? (p.equity / entry.full.initialCapital - 1) * 100 : -p.drawdownPct
  );

function line(values: number[], min: number, max: number, width: number, height: number) {
  return values
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        ((width * i) / (values.length - 1)).toFixed(2) +
        ' ' +
        ((height * (max - v)) / (max - min || 1)).toFixed(2)
    )
    .join('');
}

export function MiniLine({ entry, selected }: { entry: Entry; selected: boolean }) {
  const d = useMemo(() => {
    const series = val(entry, '收益率');
    return line(series, Math.min(...series), Math.max(...series), 90, 26);
  }, [entry]);
  return (
    <svg
      className={cn('h-8 w-full', selected ? 'text-ai' : 'text-muted-foreground/70')}
      viewBox="-1 -3 92 32"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path
        stroke="currentColor"
        strokeWidth="1.5"
        fill="none"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        d={d}
      />
    </svg>
  );
}

export function ResearchChart({ focus, other }: { focus: Entry; other: Entry }) {
  const [mode, setMode] = useState<Mode>('收益率');
  const [show, compare] = useState(true);
  const [cursor, setCursor] = useState<number | null>(null);
  const id = useId();
  const { series, reference, a, b, min, max } = useMemo(() => {
    const series = val(focus, mode),
      reference = val(other, mode);
    const bottom = Math.min(...series, show ? Math.min(...reference) : 0),
      top = Math.max(...series, show ? Math.max(...reference) : 0);
    const tick = Math.max(0.1, Math.ceil((top - bottom) * 2.5) / 10);
    const unit = tick < 1 ? tick : Math.ceil(tick);
    const min = Math.floor(bottom / unit) * unit,
      max = Math.max(min + 4 * unit, Math.ceil(top / unit) * unit);
    return {
      series,
      reference,
      min,
      max,
      a: line(series, min, max, 1000, 240),
      b: line(reference, min, max, 1000, 240),
    };
  }, [focus, other, mode, show]);
  const curve = focus.full.equityCurve,
    n = curve.length - 1;
  const at = cursor === null ? n : Math.round(n * cursor);
  const y = (v: number) => (100 * (max - v)) / (max - min) + '%';
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-2">
            <i key="line" className="h-0.5 w-4 bg-ai" />
            {focus.meta.name}
            <b key="value">{pct(series[at])}</b>
          </span>
          <button
            onClick={() => compare(!show)}
            aria-pressed={show}
            className={cn('inline-flex items-center gap-2', !show && 'line-through opacity-50')}
          >
            <i key="line" className="w-4 border-t-2 border-dashed border-accent" />
            {other.meta.name}
            <b key="value">{pct(reference[at])}</b>
          </button>
        </div>
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {(['收益率', '回撤'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium text-muted-foreground',
                mode === m && 'bg-card text-foreground shadow-sm'
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div
        className="relative mr-12 mb-7 h-[214px] cursor-crosshair touch-pan-y select-none sm:h-[254px]"
        onPointerMove={(e) =>
          setCursor(
            Math.max(
              0,
              Math.min(
                1,
                (e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.clientWidth
              )
            )
          )
        }
        onPointerLeave={() => setCursor(null)}
      >
        <div className="absolute inset-y-0 right-0 w-[30%] border-l border-dashed border-ai/40 bg-ai/[.045]">
          <span className="absolute top-2 left-2 text-[10px] text-ai">后 30%</span>
        </div>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = max - (i * (max - min)) / 4;
          return (
            <div
              key={i}
              style={{ top: y(v) }}
              className={cn(
                'absolute inset-x-0 border-t border-border',
                Math.abs(v) < 0.001 ? 'border-muted-foreground/40' : 'border-dashed'
              )}
            >
              <span className="absolute left-full ml-2 -translate-y-1/2 text-[10px] text-muted-foreground">
                {Number(v.toFixed(2))}%
              </span>
            </div>
          );
        })}
        <svg
          viewBox="0 0 1000 240"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          aria-label={mode}
          role="img"
        >
          <defs key="defs">
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--ai)" stopOpacity=".16" />
              <stop offset="100%" stopColor="var(--ai)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path key="shade" d={a + ' L1000 240H0Z'} fill={`url(#${id})`} />
          {show && (
            <path
              key="other"
              d={b}
              stroke="var(--accent)"
              strokeWidth="1.7"
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeDasharray="5 3"
              strokeLinejoin="round"
            />
          )}
          <path
            key="main"
            d={a}
            stroke="var(--ai)"
            strokeWidth="2.2"
            vectorEffect="non-scaling-stroke"
            fill="none"
            strokeLinejoin="round"
          />
        </svg>
        {Array.from({ length: 7 }, (_, i) => (
          <span
            key={i}
            style={{ left: (100 * i) / 6 + '%' }}
            className={cn(
              'absolute top-full mt-2 whitespace-nowrap text-[11px] text-muted-foreground',
              i > 0 && '-translate-x-1/2',
              i % 2 === 1 && 'hidden sm:block'
            )}
          >
            {date(curve[Math.round((i * n) / 6)].time).slice(5, 10)}
          </span>
        ))}
        <span
          className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-ai shadow-sm"
          style={{ left: (at / n) * 100 + '%', top: y(series[at]) }}
        />
        {cursor !== null && (
          <div
            style={{ left: (at / n) * 100 + '%' }}
            className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ai/60"
          >
            <span
              className={cn(
                'absolute bottom-1 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-[11px] text-card',
                cursor > 0.5 ? 'right-1' : 'left-1'
              )}
            >
              {date(curve[at].time)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
