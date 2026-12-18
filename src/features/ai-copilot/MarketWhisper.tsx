import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, BellOff, ChartNoAxesCombined, ChevronDown, Sparkles, X } from 'lucide-react';
import { motion, useReducedMotion, type MotionValue } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { springSnappy } from '@/shared/motion/presets';
import type { ProactiveWhisper, WhisperLevel } from './useProactiveAlerts';
import './marketWhisper.css';

const levels = {
  info: { label: '提示', bars: 1 },
  watch: { label: '关注', bars: 2 },
  move: { label: '异动', bars: 3 },
  risk: { label: '预警', bars: 4 },
} satisfies Record<WhisperLevel, { label: string; bars: number }>;

interface Anchor {
  x: MotionValue<number>;
  y: MotionValue<number>;
}

// The user owns the orb position. Only the card changes sides near viewport edges.
function useCardPosition({ x, y }: Anchor) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const card = ref.current!;
    const orb = card.parentElement!;
    function place() {
      const left = orb.offsetLeft + x.get();
      const top = orb.offsetTop + y.get();
      const width = card.offsetWidth;
      const height = card.offsetHeight;
      const margin = 12;
      const gap = 8;
      const toLeft = left >= width + gap + margin;
      const toRight = left + orb.offsetWidth + gap + width + margin <= window.innerWidth;
      let dx = toLeft ? -width - gap : orb.offsetWidth + gap;
      let dy = orb.offsetHeight - height - 4;
      if (!toLeft && !toRight) {
        dx =
          Math.min(window.innerWidth - margin - width, Math.max(margin, left + (orb.offsetWidth - width) / 2)) -
          left;
        dy = top >= height + margin + gap ? -height - gap : orb.offsetHeight + gap;
      }
      card.style.left = dx + 'px';
      card.style.top = Math.max(margin - top, Math.min(window.innerHeight - margin - height - top, dy)) + 'px';
      card.dataset.anchor = toLeft ? 'right' : toRight ? 'left' : 'center';
    }
    place();
    const resize = new ResizeObserver(place);
    resize.observe(card);
    const offX = x.on('change', place);
    const offY = y.on('change', place);
    window.addEventListener('resize', place);
    return () => {
      resize.disconnect();
      offX();
      offY();
      window.removeEventListener('resize', place);
    };
  }, [x, y]);
  return ref;
}

interface WhisperProps extends Anchor {
  alert: ProactiveWhisper;
  onPause: (paused: boolean) => void;
  onDismiss: () => void;
  onMute: () => void;
  onAction: (prompt: string) => void;
}

export function MarketWhisper({ x, y, alert, onPause, onDismiss, onMute, onAction }: WhisperProps) {
  const reduced = useReducedMotion();
  const ref = useCardPosition({ x, y });
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const { book, level, occurrence } = alert;
  const { label, bars } = levels[level];

  return (
    <motion.aside
      ref={ref}
      data-level={level}
      aria-label="AI 盘面提醒"
      initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.83 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: reduced ? 1 : 0.94, transition: { duration: 0.14 } }}
      transition={reduced ? { duration: 0.1 } : springSnappy}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onPointerEnter={() => onPause(true)}
      onPointerLeave={(e) => {
        if (!e.currentTarget.matches(':focus-within')) onPause(false);
      }}
      onFocus={() => onPause(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(':hover')) onPause(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onDismiss();
      }}
      className="market-whisper absolute isolate w-[296px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[15px] px-3 py-2 text-foreground"
    >
      {!reduced && (
        <motion.div
          aria-hidden="true"
          className="whisper-glint pointer-events-none absolute inset-y-0 -z-10 w-1/2"
          initial={{ x: '-120%' }}
          animate={{ x: '240%' }}
          transition={{ duration: 1, ease: 'easeOut' }}
        />
      )}
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="whisper-beacon relative size-1.5 shrink-0 rounded-full">
          {!reduced && (
            <motion.span
              className="absolute inset-0 rounded-full border border-current"
              animate={{ opacity: [0.9, 0], scale: [1, 2.7] }}
              transition={{ duration: 1.6 - bars * 0.15, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
        </span>
        <div className="whisper-badge font-tabular inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4">
          <span aria-hidden="true" className="flex h-2.5 items-end gap-[1.5px]">
            {[4, 6, 8, 10].map((height, i) => (
              <span
                key={height}
                style={{ height }}
                className={cn('w-0.5 rounded-full bg-current', i >= bars && 'opacity-25')}
              />
            ))}
          </span>
          <span className="truncate">{alert.badge}</span>
          <span aria-hidden="true" className="opacity-60">
            ·
          </span>
          <span>{label}</span>
          {alert.category !== 'welcome' && (
            <>
              <span aria-hidden="true" className="opacity-60">
                ·
              </span>
              <span>{`第 ${occurrence} 次`}</span>
            </>
          )}
        </div>
        <div className="-mr-1.5 ml-auto flex shrink-0">
          <button
            type="button"
            title="暂停主动盘面提醒"
            aria-label="暂停主动盘面提醒"
            onClick={onMute}
            className="whisper-mute grid size-6 cursor-pointer place-items-center rounded-full text-foreground/55 hover:bg-foreground/10 hover:text-foreground"
          >
            <BellOff className="size-3.5" />
          </button>
          <button
            type="button"
            title="关闭提醒"
            aria-label="关闭提醒"
            onClick={onDismiss}
            className="grid size-6 cursor-pointer place-items-center rounded-full text-foreground/65 hover:text-foreground"
          >
            <X className="size-[18px] rounded-full bg-foreground/10 p-[3px] hover:bg-foreground/20" />
          </button>
        </div>
      </div>
      <button
        type="button"
        aria-controls={detailsId}
        aria-expanded={expanded}
        title={expanded ? '收起提醒详情' : '展开提醒详情'}
        onClick={() => setExpanded(!expanded)}
        className="group/summary font-tabular mt-1 flex min-h-6 w-full cursor-pointer items-center gap-1.5 text-left text-[13px] font-semibold leading-5"
      >
        <span role="status" aria-live="polite">
          <span className="sr-only">
            {alert.badge} · {label}{' '}
          </span>
          {alert.headline}
          {book && <strong className="whisper-value ml-1.5">{book.imbalance}</strong>}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'ml-auto size-3.5 shrink-0 text-foreground/55 group-hover/summary:text-foreground motion-safe:transition-transform',
            expanded && 'rotate-180',
          )}
        />
      </button>
      <motion.div
        id={detailsId}
        initial={false}
        inert={!expanded}
        animate={{ height: expanded ? 'auto' : 0, opacity: expanded ? 1 : 0 }}
        transition={{ duration: reduced ? 0 : 0.19, ease: 'easeOut' }}
        className="overflow-hidden"
      >
        {book ? (
          <div className="font-tabular flex flex-wrap items-center justify-between gap-1 pt-1 text-[11px]">
            <span className="text-foreground/75">{alert.detail}</span>
            <span className="flex items-center gap-1.5">
              <span className="text-buy">买 {book.bidPct}%</span>
              <span
                className="flex h-1.5 w-14 -skew-x-[22deg] gap-0.5 overflow-hidden rounded-[1px]"
                aria-hidden="true"
              >
                <span className="bg-buy" style={{ flex: book.bidPct }} />
                <span className="bg-sell" style={{ flex: book.askPct }} />
              </span>
              <span className="text-sell">卖 {book.askPct}%</span>
            </span>
          </div>
        ) : (
          <p className="font-tabular pt-1 text-xs leading-[18px] text-pretty text-foreground/75">{alert.detail}</p>
        )}
        <div className="mt-2.5 flex flex-wrap gap-x-2.5 gap-y-1 pb-0.5">
          {alert.actions.map((action, index) => {
            const Icon = action.draw ? ChartNoAxesCombined : Sparkles;
            return (
              <button
                key={action.label}
                type="button"
                onClick={() => onAction(action.prompt)}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full text-xs font-medium',
                  index === 0 ? 'whisper-action px-3' : 'text-foreground/80 hover:text-foreground',
                )}
              >
                <Icon className="size-3.5" />
                {action.label}
                {!index && <ArrowUpRight className="size-3.5" />}
              </button>
            );
          })}
        </div>
      </motion.div>
    </motion.aside>
  );
}
