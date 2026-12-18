import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ArrowLeft, ArrowRight, Copy, Trash2 } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { springSnappy } from '@/shared/motion/presets';
import { cn } from '@/shared/lib/cn';

export function WorkspaceTab({
  name,
  active,
  disabled,
  index,
  count,
  select,
  duplicate,
  move,
  remove,
  dragging,
  dragStart,
  dragOver,
  drop,
  dragEnd,
}: {
  name: string;
  active: boolean;
  disabled: boolean;
  index: number;
  count: number;
  select: () => void;
  duplicate: () => void;
  move: (step: number) => void;
  remove: () => void;
  dragging: boolean;
  dragStart: (event: DragEvent<HTMLButtonElement>) => void;
  dragOver: (event: DragEvent<HTMLButtonElement>) => void;
  drop: (event: DragEvent<HTMLButtonElement>) => void;
  dragEnd: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const menu = useRef<HTMLDivElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    function close() {
      menu.current?.hidePopover();
      setOpen(false);
    }
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', close);
    };
  }, [open]);
  const actions = [
    { label: '复制', icon: Copy, run: duplicate },
    { label: '向前移动一位', icon: ArrowLeft, run: () => move(-1), blocked: index === 0 },
    { label: '向后移动一位', icon: ArrowRight, run: () => move(1), blocked: index === count - 1 },
    { label: confirm ? '确认移除' : '移除', icon: Trash2, run: remove, blocked: count === 1 },
  ];
  return (
    <>
      <motion.div
        className="shrink-0"
        layout={reducedMotion ? false : 'position'}
        transition={{ layout: springSnappy, opacity: { duration: 0.12 } }}
        animate={{ opacity: dragging ? 0.45 : 1 }}
      >
        <button
          disabled={disabled}
          aria-pressed={active}
          aria-haspopup="menu"
          title="拖动排序，右键管理工作区"
          draggable={!disabled && count > 1}
          onDragStart={dragStart}
          onDragOver={dragOver}
          onDrop={drop}
          onDragEnd={dragEnd}
          className={cn(
            'relative h-10 shrink-0 select-none cursor-grab active:cursor-grabbing rounded-t-lg px-4 pb-2 text-sm leading-4 font-medium',
            active ? 'bg-card pb-1 text-foreground' : 'text-muted-foreground hover:bg-muted',
          )}
          onClick={select}
          onContextMenu={(event) => {
            if (disabled || !menu.current) return;
            event.preventDefault();
            setConfirm(false);
            const node = menu.current;
            const rect = event.currentTarget.getBoundingClientRect();
            node.showPopover();
            setOpen(true);
            node.style.left =
              Math.max(4, Math.min(event.clientX || rect.left, innerWidth - node.offsetWidth - 4)) + 'px';
            node.style.top = Math.max(4, Math.min(rect.bottom + 4, innerHeight - node.offsetHeight - 4)) + 'px';
            node.querySelector('button')?.focus({ preventScroll: true });
          }}
        >
          {name}
        </button>
      </motion.div>
      <div
        ref={menu}
        popover="manual"
        role="menu"
        aria-label={name}
        className="fixed inset-auto m-0 w-44 rounded-xl border border-border bg-popover p-1 text-xs text-foreground shadow-xl"
        onKeyDown={(event) => {
          if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          items[(current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        }}
      >
        {actions.map(({ label, icon: Icon, run, blocked }) => (
          <button
            key={Icon.displayName}
            role="menuitem"
            disabled={disabled || blocked}
            className={cn(
              'flex w-full items-center gap-2 rounded-lg px-3 py-2 enabled:hover:bg-secondary focus-visible:bg-secondary disabled:opacity-35',
              run === remove && 'text-sell',
            )}
            onClick={() => {
              if (run === remove && !confirm) {
                setConfirm(true);
                return;
              }
              menu.current?.hidePopover();
              setOpen(false);
              run();
            }}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
