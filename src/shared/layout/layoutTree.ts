export const DOCK_PANEL_LABELS = {
  chart: 'K 线主图',
  orderbook: '盘口深度',
  recentTrades: '最新成交',
  positions: '当前持仓',
  orders: '当前限价委托',
  history: '历史成交记录',
  news: '快讯',
  calendar: '日历',
  smartmoney: '聪明钱',
  auto: '自动交易',
  aiCopilot: 'AI 决策引擎',
  tradePanel: '手动下单',
} as const;

export type DockPanelId = keyof typeof DOCK_PANEL_LABELS;
export type DropZone = 'top' | 'bottom' | 'left' | 'right' | 'merge' | 'before' | 'after';
export type SplitOrientation = 'horizontal' | 'vertical';
export const ALL_DOCK_PANELS = Object.keys(DOCK_PANEL_LABELS) as DockPanelId[];

export interface LayoutLeafNode {
  type: 'leaf';
  id: string;
  tabs: DockPanelId[];
  active: DockPanelId;
}

export interface LayoutSplitNode {
  type: 'split';
  id: string;
  orientation: SplitOrientation;
  children: LayoutNode[];
  sizes: number[];
}

export type LayoutNode = LayoutLeafNode | LayoutSplitNode;

const panelMinWidths: Record<DockPanelId, number> = {
  chart: 480,
  orderbook: 220,
  recentTrades: 220,
  positions: 480,
  orders: 420,
  history: 480,
  news: 280,
  calendar: 300,
  smartmoney: 300,
  auto: 360,
  aiCopilot: 360,
  tradePanel: 320,
};

export const DOCK_GAP_PX = 8;

export function dockMinWidth(node: LayoutNode): number {
  if (node.type === 'leaf') return Math.max(...node.tabs.map(id => panelMinWidths[id]));
  const widths = node.children.map(dockMinWidth);
  if (node.orientation === 'vertical') return Math.max(...widths);
  return widths.reduce((sum, width) => sum + width, 0) + (widths.length - 1) * DOCK_GAP_PX;
}

export const LEGACY_PANEL_GROUPS = {
  chart: ['chart'],
  orderbook: ['orderbook', 'recentTrades'],
  positions: ['positions', 'orders', 'history'],
  news: ['news', 'calendar', 'smartmoney'],
  trading: ['auto', 'aiCopilot', 'tradePanel'],
} satisfies Record<string, DockPanelId[]>;

function group(id: string, tabs: DockPanelId[], active = tabs[0]): LayoutLeafNode {
  return { type: 'leaf', id, tabs, active: tabs.includes(active) ? active : tabs[0] };
}

function split(id: string, orientation: SplitOrientation, sizes: number[], children: LayoutNode[]): LayoutSplitNode {
  return { type: 'split', id, orientation, sizes, children };
}

export function createDefaultLayoutTree(): LayoutNode {
  return split('root', 'horizontal', [50, 26, 24], [
    split('main-col', 'vertical', [64, 36], [
      split('market-row', 'horizontal', [74, 26], [
        group('chart', LEGACY_PANEL_GROUPS.chart),
        group('orderbook', LEGACY_PANEL_GROUPS.orderbook),
      ]),
      group('positions', LEGACY_PANEL_GROUPS.positions),
    ]),
    group('news', LEGACY_PANEL_GROUPS.news),
    group('trading', LEGACY_PANEL_GROUPS.trading),
  ]);
}

export function normalizeSizes(sizes: number[]): number[] {
  const safe = sizes.map((size) => Number.isFinite(size) && size > 0 ? size : 100 / sizes.length);
  const total = safe.reduce((sum, size) => sum + size, 0);
  return safe.map((size) => (size / total) * 100);
}

function isPanelId(value: unknown): value is DockPanelId {
  return typeof value === 'string' && Object.hasOwn(DOCK_PANEL_LABELS, value);
}

export function readLayoutTree(value: unknown, legacyTradingTab: DockPanelId): LayoutNode | null {
  const ids = new Set<string>();
  const panels = new Set<DockPanelId>();

  function read(value: unknown): LayoutNode | null | undefined {
    if (!value || typeof value !== 'object' || ids.size > ALL_DOCK_PANELS.length * 2) return null;
    const node = value as Record<string, unknown>;
    if (typeof node.id !== 'string' || ids.has(node.id)) return null;
    ids.add(node.id);
    if (node.type === 'leaf') {
      const legacy = Object.hasOwn(LEGACY_PANEL_GROUPS, node.id)
        ? LEGACY_PANEL_GROUPS[node.id as keyof typeof LEGACY_PANEL_GROUPS]
        : undefined;
      const savedTabs = Array.isArray(node.tabs) ? node.tabs : legacy;
      if (!savedTabs?.length || !savedTabs.every((tab) => tab === 'quote' || isPanelId(tab))) return null;
      const tabs = savedTabs.filter(isPanelId);
      if (!tabs.length) return undefined;
      for (const tab of tabs) {
        if (panels.has(tab)) return null;
        panels.add(tab);
      }
      const active = isPanelId(node.active) ? node.active : node.id === 'trading' ? legacyTradingTab : tabs[0];
      return group(node.id, tabs, active);
    }
    if (node.type !== 'split' || (node.orientation !== 'horizontal' && node.orientation !== 'vertical')
      || !Array.isArray(node.children) || node.children.length < 2
      || !Array.isArray(node.sizes) || node.sizes.length !== node.children.length) return null;
    const children: LayoutNode[] = [];
    const sizes: number[] = [];
    for (const [index, value] of node.children.entries()) {
      const child = read(value);
      if (child === null) return null;
      if (!child) continue;
      children.push(child);
      sizes.push(node.sizes[index]);
    }
    if (children.length < 2) return children[0];
    return split(node.id, node.orientation, normalizeSizes(sizes), children);
  }

  const layout = read(value);
  return layout && panels.size === ALL_DOCK_PANELS.length ? layout : null;
}

function contains(node: LayoutNode, panel: DockPanelId): boolean {
  return node.type === 'leaf' ? node.tabs.includes(panel) : node.children.some((child) => contains(child, panel));
}

function findGroup(node: LayoutNode, panel: DockPanelId): LayoutLeafNode | undefined {
  if (node.type === 'leaf') return node.tabs.includes(panel) ? node : undefined;
  for (const child of node.children) {
    const found = findGroup(child, panel);
    if (found) return found;
  }
}

function filterLayout(node: LayoutNode, keep: (id: DockPanelId) => boolean): LayoutNode | null {
  if (node.type === 'leaf') {
    const tabs = node.tabs.filter(keep);
    return tabs.length ? group(node.id, tabs, node.active) : null;
  }
  const children: LayoutNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((child, index) => {
    const kept = filterLayout(child, keep);
    if (kept) {
      children.push(kept);
      sizes.push(node.sizes[index]);
    }
  });
  if (children.length < 2) return children[0] ?? null;
  return { ...node, children, sizes: normalizeSizes(sizes) };
}

export function pruneLayout(node: LayoutNode, visible: ReadonlySet<DockPanelId>) {
  return filterLayout(node, (id) => visible.has(id));
}

function replace(node: LayoutNode, id: string, replacement: LayoutNode): LayoutNode {
  if (node.id === id) return replacement;
  return node.type === 'split'
    ? { ...node, children: node.children.map((child) => replace(child, id, replacement)) }
    : node;
}

export function selectDockTab(node: LayoutNode, panel: DockPanelId): LayoutNode {
  const target = findGroup(node, panel);
  return target && target.active !== panel ? replace(node, target.id, { ...target, active: panel }) : node;
}

function newNodeId() {
  return `dock-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function movePanelInLayout(root: LayoutNode, source: DockPanelId, target: DockPanelId, zone: DropZone, wholeGroup = false): LayoutNode {
  if (source === target) return root;
  const sourceGroup = findGroup(root, source);
  const targetGroup = findGroup(root, target);
  if (!sourceGroup || !targetGroup) return root;
  if ((wholeGroup || zone === 'merge') && sourceGroup === targetGroup) return root;

  const moved = wholeGroup ? sourceGroup : group(newNodeId(), [source]);
  const remaining = filterLayout(root, (id) => !moved.tabs.includes(id));
  if (!remaining) return root;
  const destination = findGroup(remaining, target);
  if (!destination) return root;

  if (zone === 'merge' || zone === 'before' || zone === 'after') {
    const tabs = [...destination.tabs];
    const index = zone === 'merge' ? tabs.length : tabs.indexOf(target) + Number(zone === 'after');
    tabs.splice(index, 0, ...moved.tabs);
    return replace(remaining, destination.id, group(destination.id, tabs, moved.active));
  }

  const horizontal = zone === 'left' || zone === 'right';
  const before = zone === 'left' || zone === 'top';
  return replace(remaining, destination.id, split(newNodeId(), horizontal ? 'horizontal' : 'vertical',
    [50, 50], before ? [moved, destination] : [destination, moved]));
}

export function insertPanelAtGap(root: LayoutNode, source: DockPanelId, beforeId: DockPanelId, afterId: DockPanelId, wholeGroup = false): LayoutNode {
  const sourceGroup = findGroup(root, source);
  if (!sourceGroup || beforeId === afterId) return root;
  const moved = wholeGroup ? sourceGroup : group(newNodeId(), [source]);
  const remaining = filterLayout(root, (id) => !moved.tabs.includes(id));
  if (!remaining || !contains(remaining, beforeId) || !contains(remaining, afterId)) return root;

  function insert(node: LayoutNode): LayoutNode | null {
    if (node.type === 'leaf') return null;
    const before = node.children.findIndex((child) => contains(child, beforeId));
    const after = node.children.findIndex((child) => contains(child, afterId));
    if (before < 0 || after < before) return null;
    const children = [...node.children];
    if (before === after) {
      const child = insert(children[before]);
      if (!child) return null;
      children[before] = child;
      return { ...node, children };
    }
    const sizes = [...node.sizes];
    const share = Math.min(sizes[before], sizes[after]) / 2;
    sizes[before] -= share;
    sizes[after] -= share;
    children.splice(after, 0, moved);
    sizes.splice(after, 0, share * 2);
    return { ...node, children, sizes };
  }
  return insert(remaining) ?? root;
}

export function updateSplitSizesInLayout(node: LayoutNode, splitId: string, visible: ReadonlySet<DockPanelId>, nextLayout: Record<string, number>): LayoutNode {
  if (node.type === 'leaf') return node;
  if (node.id === splitId) {
    const previous = node.sizes;
    const sizes = node.children.map((child) => {
      const projected = pruneLayout(child, visible);
      return projected ? nextLayout[`${projected.type}-${projected.id}`] : undefined;
    });
    const visibleWeight = sizes.reduce<number>((sum, size, index) => sum + (size === undefined ? 0 : previous[index]), 0);
    if (!visibleWeight) return node;
    return { ...node, sizes: sizes.map((value, index) => {
      return value === undefined ? previous[index] : value * visibleWeight / 100;
    }) };
  }
  return { ...node, children: node.children.map((child) => updateSplitSizesInLayout(child, splitId, visible, nextLayout)) };
}
