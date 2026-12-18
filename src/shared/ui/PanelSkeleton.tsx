import { cn } from '@/shared/lib/cn';

type Shape = 'chart' | 'depth' | 'table' | 'feed' | 'form' | 'metrics' | 'dashboard' | 'nodes';

export function SkeletonLine({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block h-2 rounded-full bg-foreground/10', className)} />;
}

function Graph({ candles }: { candles: boolean }) {
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <div className="absolute inset-0 flex flex-col justify-between">
        {[0, 1, 2, 3, 4].map(i => <div key={i} className="h-px bg-foreground/5" />)}
      </div>
      <div className="absolute inset-0 flex items-end gap-[1%]">
        {Array.from({ length: 36 }, (_, i) => (
          <div key={i} className="relative flex h-full flex-1 justify-center">
            <div className="absolute w-full rounded-sm bg-foreground/10" style={{
              bottom: candles ? (34 + 16 * Math.sin(i * .41) + 5 * Math.cos(i * 2)) + '%' : 0,
              height: (candles ? 7 + i * 7 % 16 : 18 + i * 23 % 71) + '%',
            }}>
              {candles && <div className="absolute -inset-y-1/3 left-1/2 w-px bg-foreground/10" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PanelSkeleton({ shape, label, className }: {
  shape: Shape; label: string; className?: string;
}) {
  const dashboard = shape === 'dashboard';
  const chart = shape === 'chart';
  const feed = shape === 'feed';
  const form = shape === 'form';
  const nodes = shape === 'nodes';
  const depth = shape === 'depth';
  return (
    <div role="status" aria-label={label} data-skeleton={shape} data-glass-skip=""
      className={cn('pointer-events-none flex h-full min-h-0 w-full flex-col overflow-hidden', className)}>
      <div aria-hidden className="flex min-h-0 flex-1 flex-col gap-4 p-3 motion-safe:animate-pulse">
        {(chart || dashboard || form || shape === 'metrics') && (
          <div className="flex items-center gap-3">
            <SkeletonLine className="h-3 w-1/4" /><SkeletonLine className="ml-auto w-1/6" /><SkeletonLine className="w-1/6" />
          </div>
        )}
        {(dashboard || shape === 'metrics') && (
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map(i => <div key={i} className="space-y-3 rounded-lg bg-foreground/5 p-3">
              <SkeletonLine className="w-1/2" /><SkeletonLine className="h-3 w-4/5" />
            </div>)}
          </div>
        )}
        {chart || dashboard ? (
          <div className="flex min-h-0 flex-[3] flex-col gap-3">
            <Graph candles={chart} />
            {chart && <div className="flex h-1/5 flex-col overflow-hidden"><Graph candles={false} /></div>}
          </div>
        ) : nodes ? (
          <div className="flex flex-1 items-center">
            {[0, 1, 2].map(i => <div key={i} className="flex flex-1 items-center last:flex-none last:w-[28%]">
              <div className="flex-1 space-y-4 rounded-xl border border-border p-3">
                <SkeletonLine className="w-1/2" /><SkeletonLine /><SkeletonLine className="w-3/4" />
              </div>
              {i < 2 && <div className="h-px w-[16%] bg-foreground/15" />}
            </div>)}
          </div>
        ) : null}
        {!chart && !nodes && <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {Array.from({ length: form ? 5 : 20 }, (_, i) => (
            <div key={i} className={cn('relative flex shrink-0 items-center gap-4', depth ? 'h-6' : 'h-9', feed && 'h-14', form && 'h-12')}>
              {depth && <span className="absolute inset-y-0.5 right-0 rounded-sm bg-foreground/5" style={{ width: (20 + i * 19 % 79) + '%' }} />}
              {form ? <SkeletonLine className="h-9 w-full rounded-lg" /> : feed ? <>
                <SkeletonLine className="w-1/6" />
                <div className="flex-1 space-y-2"><SkeletonLine className={i % 2 ? 'w-5/6' : 'w-full'} /><SkeletonLine className="w-3/5" /></div>
              </> : <>
                <SkeletonLine className={i % 2 ? 'w-1/5' : 'w-1/4'} />
                <SkeletonLine className="ml-auto w-1/6" /><SkeletonLine className="w-1/6" />
                {!depth && <SkeletonLine className="w-1/6" />}
              </>}
            </div>
          ))}
        </div>}
      </div>
    </div>
  );
}
