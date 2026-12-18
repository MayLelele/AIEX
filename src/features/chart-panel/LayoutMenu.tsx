import { GlassCard } from './liquid-glass/glass-card';
import { SURFACE_CARD } from './liquid-glass/glass-popup';
import { useStore } from 'zustand';
import { GlassMenuContent } from './liquid-glass/glass-menu';
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ShieldCheck,
  Workflow,
  CandlestickChart,
  Star,
  List,
  BookOpen,
  ArrowLeftRight,
  BrainCircuit,
  Bot,
  Wallet,
  ClipboardList,
  History,
  ChartNoAxesColumn,
  Activity,
  Newspaper,
  CalendarDays,
  Users,
  Landmark,
  Database,
  Waves,
  Target,
  Plus,
  Minus,
  Undo2,
  BookmarkPlus,
  GripVertical,
  X,
  Check,
} from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { contains, labels, panes, remove, sideDock, type DeskLayout, type Pane } from './deskLayout';
import type { Editor } from './workflowLibrary';
import { PaneThumbnail, paneGroups, paneMeta } from './PaneThumbnail';

export const paneIcons = {
  chart: CandlestickChart,
  market: List,
  favorites: Star,
  detail: BookOpen,
  trade: ArrowLeftRight,
  ai: BrainCircuit,
  auto: Bot,
  positions: Wallet,
  orders: ClipboardList,
  history: History,
  orderbook: ChartNoAxesColumn,
  recentTrades: Activity,
  news: Newspaper,
  calendar: CalendarDays,
  smartmoney: Users,
  etf: Landmark,
  marketData: Database,
  absorptionTape: Waves,
  strategyStudio: Workflow,
  riskCenter: ShieldCheck,
  followFeed: Activity,
  sniperConsole: Target,
} as const;

const ALL_PANES = Object.keys(labels) as Pane[];
const MENU_WIDTH = 256;
const PREVIEW_WIDTH = 272;
const PREVIEW_GAP = 10;
const VIEWPORT_PAD = 10;
const PREVIEW_HEIGHT = 258;

// 仅在悬停或聚焦时挂载对应缩略图，避免展开菜单时创建全部 SVG。
const PreviewFlyout = memo(function PreviewFlyout({
  activeId,
  presentSet,
  placeLeft,
  y,
  dragging,
}: {
  activeId: Pane | null;
  presentSet: ReadonlySet<Pane>;
  placeLeft: boolean;
  y: number;
  dragging: boolean;
}) {
  const visible = !!activeId && !dragging;
  const meta = activeId ? paneMeta[activeId] : null;
  const Icon = activeId ? paneIcons[activeId] : null;
  const present = activeId ? presentSet.has(activeId) : false;

  return (
    <div
      style={{
        width: PREVIEW_WIDTH,
        top: 0,
        left: placeLeft ? -(PREVIEW_WIDTH + PREVIEW_GAP) : MENU_WIDTH + PREVIEW_GAP,
        transform: `translate3d(0, ${y}px, 0)`,
      }}
      className={cn(
        'pointer-events-none absolute z-[95] will-change-transform',
        visible
          ? 'opacity-100 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
          : 'invisible opacity-0',
      )}
    >
      {visible && (
        <GlassCard {...SURFACE_CARD} className="relative rounded-3xl p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-ai/12 text-ai">
                {Icon && <Icon size={12} />}
              </span>
              <span className="truncate text-[13px] font-semibold text-foreground">
                {activeId ? labels[activeId] : ''}
              </span>
            </div>
            <span
              className={cn(
                'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                present ? 'bg-buy/15 text-buy' : 'bg-muted text-muted-foreground',
              )}
            >
              {present ? '已启用' : '未添加'}
            </span>
          </div>

          <div className="relative h-[136px] w-full">
            {activeId && <PaneThumbnail id={activeId} />}
          </div>

          <p className="mt-2.5 h-[36px] overflow-hidden text-[11px] leading-relaxed text-muted-foreground">
            {meta?.tagline ?? ''}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {(meta?.highlights ?? []).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-border/70 bg-card/80 px-1.5 py-0.5 text-[10px] text-foreground/85"
              >
                {tag}
              </span>
            ))}
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 text-[10px] text-muted-foreground/85">
            <span>{present ? '点击移除 · 拖动可调整位置' : '点击立即添加 · 支持直接拖入'}</span>
          </div>
        </GlassCard>
      )}
    </div>
  );
});

/**
 * 独立的左侧列表区：仅在布局增减时重渲染，鼠标上下滑动时完全不触发重渲染！
 */
const PaneList = memo(function PaneList({
  presentSet,
  activeCount,
  onHover,
  onStartDrag,
  onToggle,
}: {
  presentSet: ReadonlySet<Pane>;
  activeCount: number;
  onHover: (id: Pane, rowEl: HTMLElement) => void;
  onStartDrag: (e: ReactPointerEvent, id: Pane) => void;
  onToggle: (id: Pane) => void;
}) {
  return (
    <>
      {paneGroups.map((groupItem, groupIdx) => (
        <div key={groupItem.title} className={cn(groupIdx > 0 && 'mt-2')}>
          <div className="px-2 pb-1 text-[10px] font-medium tracking-wide text-muted-foreground/75">
            {groupItem.title}
          </div>
          <div className="flex flex-col">
            {groupItem.items.map((id) => {
              const Icon = paneIcons[id];
              const present = presentSet.has(id);
              const removable = !present || activeCount > 1;
              return (
                <div
                  key={id}
                  data-glass-item=""
                  role="button"
                  tabIndex={0}
                  aria-label={(present ? '移除' : '添加') + labels[id]}
                  title={
                    removable
                      ? present
                        ? '点击移除，或按住拖动重新排布'
                        : '点击添加，或按住拖入工作区'
                      : '至少保留一个模块'
                  }
                  onPointerEnter={(e) => onHover(id, e.currentTarget)}
                  onFocus={(e) => onHover(id, e.currentTarget)}
                  onPointerDown={(e) => onStartDrag(e, id)}
                  onClick={() => onToggle(id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onToggle(id);
                    }
                  }}
                  className={cn(
                    'group flex touch-none select-none items-center gap-2 rounded-lg px-2 py-1.5 cursor-grab active:cursor-grabbing transition-colors duration-100 hover:bg-foreground/10 hover:text-foreground focus-visible:bg-secondary focus-visible:text-foreground',
                    present ? 'text-foreground/95' : 'text-muted-foreground',
                  )}
                >
                  <GripVertical
                    size={12}
                    className="shrink-0 text-muted-foreground/35 group-hover:text-muted-foreground/80"
                  />
                  <Icon
                    size={14}
                    strokeWidth={1.75}
                    className={cn(
                      'shrink-0',
                      present ? 'text-ai' : 'text-muted-foreground group-hover:text-foreground',
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium">{labels[id]}</span>
                  {present && (
                    <span className="hidden rounded bg-ai/12 px-1 py-[1px] text-[9.5px] font-medium text-ai sm:inline">
                      已添加
                    </span>
                  )}
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={!removable}
                    aria-label={(present ? '移除' : '添加') + labels[id]}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggle(id);
                    }}
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-md border disabled:cursor-not-allowed disabled:opacity-30',
                      present
                        ? 'border-border/70 bg-card/80 text-muted-foreground hover:border-sell/50 hover:bg-sell/12 hover:text-sell'
                        : 'border-border/70 bg-muted/60 text-foreground hover:border-ai/60 hover:bg-ai/15 hover:text-ai',
                    )}
                  >
                    {present ? <Minus size={11} /> : <Plus size={11} />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
});

type LayoutMenuProps = {
  layout: DeskLayout;
  editor: Editor;
  save: (l: DeskLayout) => void;
  start: (e: ReactPointerEvent, id: Pane) => void;
  dragging: boolean;
  suppress: MutableRefObject<boolean>;
};

const LayoutMenuInner = function LayoutMenu({
  layout,
  editor,
  save,
  start,
  dragging,
  suppress,
}: LayoutMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef({ editor, save, start, layout, suppress });
  actionsRef.current = { editor, save, start, layout, suppress };

  const open = useStore(editor.menuStore);
  const [placeLeft, setPlaceLeft] = useState(false);
  const [hovered, setHovered] = useState<{ id: Pane; y: number } | null>(null);
  const [savingOpen, setSavingOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState(false);

  const presentSet = useMemo(() => new Set(panes(layout)), [layout]);
  const activeCount = presentSet.size;

  useLayoutEffect(() => {
    if (open) {
      setHovered(null);
      setSavingOpen(false);
      setName('');
      setError(false);
    }
  }, [open]);

  useEffect(() => {
    if (dragging && open) actionsRef.current.editor.cancel();
  }, [dragging, open]);

  // 稳定回调引用，确保 PaneList 的 memo 始终命中
  const handlers = useMemo(
    () => ({
      onHover(id: Pane, rowEl: HTMLElement) {
        const menuEl = menuRef.current;
        const listEl = listRef.current;
        if (!menuEl || !listEl) {
          setHovered((prev) => (prev?.id === id ? prev : { id, y: 0 }));
          return;
        }
        const rect = menuEl.getBoundingClientRect();
        const space = PREVIEW_WIDTH + PREVIEW_GAP + VIEWPORT_PAD;
        setPlaceLeft(window.innerWidth - rect.right < space && rect.left >= space);
        const rowCenterInMenu = listEl.offsetTop + (rowEl.offsetTop - listEl.scrollTop) + rowEl.offsetHeight / 2;
        const maxY = Math.max(0, menuEl.offsetHeight - PREVIEW_HEIGHT);
        const y = Math.round(Math.max(0, Math.min(maxY, rowCenterInMenu - PREVIEW_HEIGHT / 2)));
        setHovered((prev) => (prev && prev.id === id && prev.y === y ? prev : { id, y }));
      },
      onStartDrag(e: ReactPointerEvent, id: Pane) {
        actionsRef.current.start(e, id);
      },
      onToggle(id: Pane) {
        if (actionsRef.current.suppress.current) {
          actionsRef.current.suppress.current = false;
          return;
        }
        const currentLayout = actionsRef.current.layout;
        const present = contains(currentLayout, id);
        const next = present ? remove(currentLayout, id) : sideDock(currentLayout, id, false);
        if (next) actionsRef.current.save(next);
      },
    }),
    [],
  );

  return (
    <GlassMenuContent className="p-0!">
      <div
        ref={menuRef}
        role="dialog"
        aria-label="编辑布局模块"
        style={{ width: MENU_WIDTH }}
        className="relative flex max-h-[calc(100dvh-4rem)] flex-col text-xs text-popover-foreground"
        onPointerLeave={() => setHovered(null)}
        onClickCapture={(e) => {
          if (e.detail && suppress.current) {
            e.preventDefault();
            e.stopPropagation();
            suppress.current = false;
          }
        }}
      >
        {/* 顶部栏 */}
        <div className="flex shrink-0 items-center justify-between border-b border-border/80 px-3 py-2">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-foreground">布局模块</span>
            <span className="rounded-md bg-muted px-1.5 py-0.5 font-tabular text-[10px] text-muted-foreground">
              {activeCount}/{ALL_PANES.length}
            </span>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              title="撤销上一步布局变更"
              aria-label="撤销"
              disabled={!editor.canUndo}
              onClick={() => actionsRef.current.editor.undo()}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30"
            >
              <Undo2 size={13} />
            </button>
            <button
              type="button"
              title="关闭"
              aria-label="关闭编辑布局"
              onClick={() => actionsRef.current.editor.cancel()}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {/* 列表主体 */}
        <div
          ref={listRef}
          className="relative max-h-[min(64dvh,460px)] overflow-y-auto px-1.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <PaneList
            presentSet={presentSet}
            activeCount={activeCount}
            onHover={handlers.onHover}
            onStartDrag={handlers.onStartDrag}
            onToggle={handlers.onToggle}
          />
        </div>

        {/* 底部：另存为新工作流 */}
        <div className="shrink-0 border-t border-border/80 px-2.5 py-2">
          {!savingOpen ? (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[10.5px] text-muted-foreground">点击或拖入工作区</span>
              <button
                type="button"
                onClick={() => setSavingOpen(true)}
                className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-ai hover:bg-ai/10"
              >
                <BookmarkPlus size={12} />
                存为工作流
              </button>
            </div>
          ) : (
            <form
              className="space-y-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                const ok = actionsRef.current.editor.commit(name.trim());
                if (!ok) {
                  setError(true);
                } else {
                  setName('');
                  setError(false);
                  setSavingOpen(false);
                }
              }}
            >
              <div className="flex items-center gap-1.5">
                <input
                  autoFocus
                  aria-label="新工作流名称"
                  placeholder="输入工作流名称…"
                  maxLength={24}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(false);
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-border bg-muted px-2 py-1 text-[11px] text-foreground outline-none focus:border-ai"
                />
                <button
                  type="submit"
                  disabled={!name.trim()}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-ai px-2 py-1 text-[11px] font-medium text-ai-foreground disabled:opacity-45"
                >
                  <Check size={12} />
                  保存
                </button>
                <button
                  type="button"
                  aria-label="取消保存"
                  onClick={() => {
                    setSavingOpen(false);
                    setName('');
                    setError(false);
                  }}
                  className="rounded-md p-1 text-muted-foreground hover:bg-secondary"
                >
                  <X size={12} />
                </button>
              </div>
              {error && (
                <p role="alert" className="text-[10.5px] text-warning">
                  名称重复或本地存储空间不足
                </p>
              )}
            </form>
          )}
        </div>

        <PreviewFlyout
          activeId={open ? hovered?.id ?? null : null}
          presentSet={presentSet}
          placeLeft={placeLeft}
          y={hovered?.y ?? 0}
          dragging={dragging}
        />
      </div>
    </GlassMenuContent>
  );
};

export const LayoutMenu = memo(
  LayoutMenuInner,
  (prev, next) =>
    prev.editor.menuStore === next.editor.menuStore &&
    prev.dragging === next.dragging &&
    prev.editor.canUndo === next.editor.canUndo &&
    prev.layout === next.layout,
);
