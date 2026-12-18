import { Activity, Fragment, type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { GlassCard, GlassLayer } from '@/components/liquid-glass';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Layers, Plus } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ALL_DOCK_PANELS,
  DOCK_PANEL_LABELS,
  type DockPanelId,
  type DropZone,
  type LayoutNode,
  pruneLayout,
  useLayoutStore,
} from '@/shared/layout/layoutStore';
import { dockMinWidth, DOCK_GAP_PX } from '@/shared/layout/layoutTree';
import { cn } from '@/shared/lib/cn';
import { springSnappy } from '@/shared/motion/presets';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/shared/ui/resizable';
import { useAutoTraderStore } from '@/features/ai-copilot';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { useDockDrag } from './useDockDrag';

const DROP_ZONES = {
  top: { label: '放到上方', Icon: ArrowUp },
  bottom: { label: '放到下方', Icon: ArrowDown },
  left: { label: '放到左侧', Icon: ArrowLeft },
  right: { label: '放到右侧', Icon: ArrowRight },
  merge: { label: '合并为页签', Icon: Layers },
  before: { label: '插入页签', Icon: Plus },
  after: { label: '插入页签', Icon: Plus },
  gap: { label: '插入此处', Icon: Plus },
};

function getPreviewBounds(bounds: DOMRect, zone: DropZone | 'gap') {
  if (zone === 'before' || zone === 'after') {
    return { left: (zone === 'before' ? bounds.left : bounds.right) - 2, top: bounds.top, width: 4, height: bounds.height };
  }
  if (zone === 'gap') {
    return { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height };
  }
  const vertical = zone === 'top' || zone === 'bottom';
  const horizontal = zone === 'left' || zone === 'right';
  const width = bounds.width * (horizontal ? 0.5 : 1);
  const height = bounds.height * (vertical ? 0.5 : 1);
  const inset = 4;
  return {
    left: bounds.left + (zone === 'right' ? width : 0) + inset,
    top: bounds.top + (zone === 'bottom' ? height : 0) + inset,
    width: Math.max(0, width - 2 * inset),
    height: Math.max(0, height - 2 * inset),
  };
}

function childKeyOf(node: LayoutNode): string {
  return node.type === 'leaf' ? `leaf-${node.id}` : `split-${node.id}`;
}

function treeSignature(node: LayoutNode): string {
  if (node.type === 'leaf') return node.id;
  return `${node.id}:${node.orientation}[${node.children.map(treeSignature).join(',')}]`;
}

function moveHost(host: HTMLDivElement, destination: HTMLElement & { moveBefore?: (node: Node, child: Node | null) => void }) {
  if (host.parentNode === destination) return;
  if (host.isConnected && destination.isConnected && typeof destination.moveBefore === 'function') {
    destination.moveBefore(host, null);
  } else {
    destination.append(host);
  }
}

function DockContentSlot({ host, parking }: { host: HTMLDivElement; parking: RefObject<HTMLDivElement | null> }) {
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = slot.current;
    if (element) moveHost(host, element);
    return () => {
      if (host.parentNode === element && parking.current) moveHost(host, parking.current);
    };
  }, [host, parking]);
  return <div ref={slot} className="min-h-0 min-w-0 flex-1" />;
}

function collectActiveTabs(node: LayoutNode, active = new Set<DockPanelId>()): Set<DockPanelId> {
  if (node.type === 'leaf') active.add(node.active);
  else node.children.forEach((child) => collectActiveTabs(child, active));
  return active;
}

export function DockableWorkspace({
  panels,
  visiblePanels,
}: {
  panels: Record<DockPanelId, ReactNode>;
  visiblePanels: ReadonlySet<DockPanelId>;
}) {
  const layoutTree = useLayoutStore((state) => state.layoutTree);
  const updateSplitSizes = useLayoutStore((state) => state.updateSplitSizes);
  const showPointerOutlines = useLayoutStore((state) => state.showPointerOutlines);
  const reducedMotion = useReducedMotion();
  const gesture = useDockDrag(visiblePanels);
  const { drag, target, landing } = gesture;
  const selectPanel = useLayoutStore((state) => state.selectPanel);
  const running = useAutoTraderStore((state) => state.running);
  const positionsCount = usePaperStore((state) => state.positions.length);
  const ordersCount = usePaperStore((state) => state.openOrders.length);
  const historyCount = usePaperStore((state) => state.tradeHistory.length);
  const counts: Partial<Record<DockPanelId, number>> = {
    positions: positionsCount, orders: ordersCount, history: historyCount,
  };
  const parking = useRef<HTMLDivElement>(null);
  const [hosts] = useState(() => Object.fromEntries(ALL_DOCK_PANELS.map((id) => {
    const host = document.createElement('div');
    host.className = 'h-full min-h-0 min-w-0';
    host.dataset.dockContent = id;
    return [id, host];
  })) as Record<DockPanelId, HTMLDivElement>);

  useLayoutEffect(() => {
    if (!parking.current) return;
    for (const host of Object.values(hosts)) {
      if (!host.parentNode) moveHost(host, parking.current);
    }
  }, [hosts]);

  const activeTree = pruneLayout(layoutTree, visiblePanels);
  if (!activeTree) return null;
  const activeTabs = collectActiveTabs(activeTree);

  const zone = target && DROP_ZONES[target.zone];
  const isTabInsertion = target?.zone === 'before' || target?.zone === 'after';
  const renderNode = (node: LayoutNode): ReactNode => {
    if (node.type === 'leaf') {
      const landed = showPointerOutlines && landing && node.tabs.includes(landing.id);
      return (
        <GlassCard
          material="tinted"
          data-dock-panel={node.active}
          data-dock-tabs={node.tabs.join(' ')}
          className="relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl bg-card"
        >
          <div role="tablist" data-dock-tablist="" aria-label="交易模块"
            title="拖动空白处移动整个模块"
            onPointerDown={(event) => {
              if (!(event.target as HTMLElement).closest('[data-dock-handle]')) {
                gesture.handlePointerDown(event, node.active, node.tabs);
              }
            }}
            className="flex min-h-8 shrink-0 touch-none cursor-grab items-center border-b border-border/50 px-2 py-1 active:cursor-grabbing"
          >
            <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {node.tabs.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={node.active === id}
                aria-keyshortcuts="Control+M"
                aria-describedby="dock-gesture-instructions"
                data-glass-host=""
                data-dock-handle={id}
                title="拖动页签调整模块位置"
                onPointerDown={(event) => gesture.handlePointerDown(event, id)}
                onFocus={(event) => gesture.handleFocus(event, id)}
                onKeyDown={(event) => gesture.handleKeyDown(event, id)}
                onClick={(event) => {
                  if (event.detail === 0) selectPanel(id);
                }}
                className={cn(
                  'flex h-6 shrink-0 touch-none items-center gap-1 rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  visiblePanels.size > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                  node.active === id ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  (drag?.source === id || drag?.groupTabs?.includes(id)) && 'bg-ai/15 text-ai'
                )}
              >
                <GlassLayer material="tinted" swell={false} pull={false} />
                <span>{DOCK_PANEL_LABELS[id]}</span>
                {counts[id] !== undefined && <span className="font-tabular text-muted-foreground">({counts[id]})</span>}
                {id === 'auto' && running && <span className="size-1.5 rounded-full bg-buy" aria-label="运行中" />}
              </button>
            ))}
            </div>
            <span aria-hidden="true" className="min-w-4 flex-1 self-stretch" />
          </div>
          <div
            role="tabpanel"
            aria-label={DOCK_PANEL_LABELS[node.active]}
            className={cn(
              'flex min-h-0 min-w-0 flex-1 flex-col transition-opacity motion-reduce:transition-none',
              drag?.source === node.active && 'opacity-45'
            )}
          >
            <DockContentSlot host={hosts[node.active]} parking={parking} />
          </div>
          {landed && (
            <motion.div
              key={landing.revision}
              aria-hidden="true"
              data-dock-landing=""
              className="pointer-events-none absolute inset-0 z-20 rounded-xl border border-ai ring-1 ring-ai/30"
              initial={{ opacity: 0.85 }}
              animate={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0.16 : 0.38, ease: 'easeOut' }}
              onAnimationComplete={() => gesture.clearLanding(landing.revision)}
            />
          )}
        </GlassCard>
      );
    }

    const childKeys = node.children.map(childKeyOf);
    const defaultLayoutMap = Object.fromEntries(
      childKeys.map((key, index) => [key, node.sizes[index] ?? 100 / childKeys.length])
    );

    return (
      <ResizablePanelGroup
        key={treeSignature(node)}
        id={`dock-${node.id}`}
        orientation={node.orientation}
        defaultLayout={defaultLayoutMap}
        resizeTargetMinimumSize={{ coarse: 20, fine: 12 }}
        onLayoutChanged={(nextLayout, meta) => {
          if (meta.isUserInteraction) updateSplitSizes(node.id, nextLayout);
        }}
      >
        {node.children.map((child, index) => {
          const key = childKeys[index];
          return (
            <Fragment key={key}>
              {index > 0 && (
                <ResizableHandle
                  data-dock-divider=""
                  style={{ flexBasis: DOCK_GAP_PX }}
                  className={cn(
                    'aria-[orientation=vertical]:w-2 aria-[orientation=horizontal]:h-2',
                    drag?.input === 'pointer' &&
                      'after:absolute after:inset-0 after:z-20 aria-[orientation=vertical]:after:-inset-x-0.5 aria-[orientation=horizontal]:after:-inset-y-0.5'
                  )}
                />
              )}
              <ResizablePanel id={key} defaultSize={`${defaultLayoutMap[key]}%`} minSize={node.orientation === 'horizontal' ? `${dockMinWidth(child)}px` : `${Math.min(12, 60 / childKeys.length)}%`}>
                {renderNode(child)}
              </ResizablePanel>
            </Fragment>
          );
        })}
      </ResizablePanelGroup>
    );
  };

  return (
    <div
      ref={gesture.workspace}
      className={cn('h-full w-full min-h-0 min-w-0 overflow-x-auto overflow-y-hidden', drag?.input === 'pointer' && 'select-none')}
      onBlur={gesture.handleBlur}
    >
      <span id="dock-gesture-instructions" className="sr-only">
        拖动页签。靠边分栏，居中合并，拖至分隔线插入。用键盘时，按 Ctrl + M 开始移动，Tab 选择目标，方向键指定边缘，回车确认，Esc 取消。
      </span>
      <div ref={parking} hidden />
      <div className="h-full" style={{ minWidth: dockMinWidth(activeTree) }}>
        {renderNode(activeTree)}
      </div>
      {ALL_DOCK_PANELS.filter((id) => visiblePanels.has(id)).map((id) => createPortal(
        <Activity mode={activeTabs.has(id) ? 'visible' : 'hidden'}>{panels[id]}</Activity>,
        hosts[id],
        id
      ))}

      {createPortal(
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60]">
          <AnimatePresence>
            {target && zone && (
              <motion.div
                key="dock-preview"
                data-dock-preview={target.zone}
                className={cn(
                  'fixed grid grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center rounded-lg border border-ai/85 shadow-inner',
                  target.zone === 'gap' || isTabInsertion ? 'bg-ai/45' : 'bg-ai/15'
                )}
                initial={{ ...getPreviewBounds(target.bounds, target.zone), opacity: 0 }}
                animate={{ ...getPreviewBounds(target.bounds, target.zone), opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={reducedMotion ? { duration: 0 } : springSnappy}
              >
                {!isTabInsertion && (
                  <span className={cn(
                    'flex items-center gap-1.5 rounded-md border border-ai/50 bg-popover px-2.5 py-1 text-xs font-medium text-foreground shadow-sm',
                    target.zone === 'gap' ? 'w-max' : 'max-w-[calc(100%_-_8px)]'
                  )}>
                    <zone.Icon className="h-3.5 w-3.5 shrink-0 text-ai" />
                    <span className="truncate">{zone.label}</span>
                  </span>
                )}
              </motion.div>
            )}
            {drag?.input === 'pointer' && (
              <motion.div
                key="dock-ghost"
                data-dock-ghost=""
                style={{ x: gesture.ghostX, y: gesture.ghostY }}
                initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                transition={reducedMotion ? { duration: 0 } : springSnappy}
                className="fixed left-0 top-0 flex w-max max-w-48 origin-top-left items-center gap-1.5 rounded-lg border border-ai/50 bg-popover px-2.5 py-1.5 text-xs font-medium text-foreground shadow-lg"
              >
                <span className="truncate">{drag.groupTabs?.map(id => DOCK_PANEL_LABELS[id]).join(' / ') ?? DOCK_PANEL_LABELS[drag.source]}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>,
        document.body
      )}
      <span role="status" className="sr-only">
        {drag?.input === 'keyboard' && zone?.label}
      </span>
    </div>
  );
}
