import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { springSnappy } from '@/shared/motion/presets';

export interface ImportanceTier {
  value: number;
  shortLabel: string;
  label: string;
  desc: string;
  tone: 'neutral' | 'buy' | 'warning' | 'sell';
}

const TIER_BAR_BG: Record<ImportanceTier['tone'], string> = {
  neutral: 'bg-foreground/70',
  buy: 'bg-buy',
  warning: 'bg-warning',
  sell: 'bg-sell',
};

const TIER_TEXT: Record<ImportanceTier['tone'], string> = {
  neutral: 'text-foreground',
  buy: 'text-buy',
  warning: 'text-warning',
  sell: 'text-sell',
};

const TIER_BADGE: Record<ImportanceTier['tone'], string> = {
  neutral: 'bg-secondary text-foreground',
  buy: 'bg-buy/15 text-buy ring-1 ring-buy/30',
  warning: 'bg-warning/15 text-warning ring-1 ring-warning/30',
  sell: 'bg-sell/15 text-sell ring-1 ring-sell/30',
};

export function ImportanceFilterButton({
  tiers,
  value,
  onChange,
  counts,
  heading = '波动重要性门槛',
  tooltip = '按重要性阈值筛选',
  unit = '条',
}: {
  tiers: readonly ImportanceTier[];
  value: number;
  onChange: (next: number) => void;
  counts: Record<number, number>;
  heading?: string;
  tooltip?: string;
  unit?: string;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ right: number; top: number }>({ right: 16, top: 80 });

  const currentIdx = Math.max(
    0,
    tiers.findIndex((t) => t.value === value),
  );
  const currentTier = tiers[currentIdx] ?? tiers[0];

  const clearTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openPopover = () => {
    clearTimer();
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      setPos({
        right: Math.max(12, window.innerWidth - rect.right),
        top: Math.min(window.innerHeight - 260, rect.bottom + 6),
      });
    }
    setOpen(true);
  };

  const scheduleClose = () => {
    clearTimer();
    closeTimerRef.current = setTimeout(() => setOpen(false), 160);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => () => clearTimer(), []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={openPopover}
        onMouseLeave={scheduleClose}
        onClick={() => (open ? setOpen(false) : openPopover())}
        aria-expanded={open}
        title={tooltip}
        className={cn(
          'inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-colors',
          value > 0
            ? TIER_BADGE[currentTier.tone]
            : open
              ? 'bg-secondary text-foreground'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
        )}
      >
        <span className="inline-flex h-2.5 items-end gap-px" aria-hidden="true">
          {tiers.map((tier, idx) => {
            const active = idx >= currentIdx;
            return (
              <span
                key={tier.value}
                style={{ height: `${(idx + 1) * 2.5}px` }}
                className={cn(
                  'w-[2.5px] rounded-[1px] transition-colors',
                  active
                    ? value > 0
                      ? TIER_BAR_BG[currentTier.tone]
                      : 'bg-current'
                    : 'bg-muted-foreground/25',
                )}
              />
            );
          })}
        </span>
        <span>{value > 0 ? currentTier.shortLabel : '重要'}</span>
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={popoverRef}
                onMouseEnter={openPopover}
                onMouseLeave={scheduleClose}
                onPointerDown={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                initial={{ opacity: 0, y: -5, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={springSnappy}
                style={{ position: 'fixed', right: pos.right, top: pos.top }}
                className="layout-popover-shadow z-[90] w-64 overflow-hidden rounded-xl border border-input/80 bg-card p-3 text-foreground"
              >
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-foreground">{heading}</span>
                  <span className={cn('font-semibold font-tabular', TIER_TEXT[currentTier.tone])}>
                    {currentTier.label}
                  </span>
                </div>

                {/* 4 段分段式阈值能量柱 */}
                <div className="mb-2.5 grid grid-cols-4 gap-1">
                  {tiers.map((tier, idx) => {
                    const included = idx >= currentIdx;
                    const isCurrent = idx === currentIdx;
                    return (
                      <button
                        key={tier.value}
                        type="button"
                        onClick={() => onChange(tier.value)}
                        className="group flex cursor-pointer flex-col items-center gap-1"
                      >
                        <div className="flex h-5 w-full items-end">
                          <div
                            style={{ height: `${40 + idx * 20}%` }}
                            className={cn(
                              'w-full rounded-sm transition-all',
                              included
                                ? TIER_BAR_BG[tier.tone]
                                : 'bg-secondary/80 group-hover:bg-muted-foreground/30',
                              isCurrent && 'ring-1 ring-foreground/60 ring-offset-1 ring-offset-card',
                            )}
                          />
                        </div>
                        <span
                          className={cn(
                            'text-[9.5px] font-medium transition-colors',
                            isCurrent
                              ? TIER_TEXT[tier.tone]
                              : included
                                ? 'text-foreground/80'
                                : 'text-muted-foreground/60',
                          )}
                        >
                          {tier.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* 4 档可点阈值清单 */}
                <div className="space-y-1 border-t border-border/70 pt-2">
                  {tiers.map((tier) => {
                    const selected = tier.value === value;
                    return (
                      <button
                        key={tier.value}
                        type="button"
                        onClick={() => onChange(tier.value)}
                        className={cn(
                          'flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-[11px] transition-colors',
                          selected ? 'bg-secondary/90' : 'hover:bg-muted/70',
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span className={cn('size-2 rounded-full', TIER_BAR_BG[tier.tone])} />
                          <div>
                            <div
                              className={cn(
                                'font-medium leading-tight',
                                selected ? 'text-foreground' : 'text-foreground/85',
                              )}
                            >
                              {tier.label}
                            </div>
                            <div className="text-[9.5px] text-muted-foreground">{tier.desc}</div>
                          </div>
                        </div>
                        <span className="font-tabular text-[10px] text-muted-foreground">
                          {counts[tier.value] ?? 0} {unit}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
