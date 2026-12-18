export const labels = {
  chart: 'K 线',
  market: '市场',
  favorites: '自选',
  detail: '详情',
  trade: '交易',
  ai: 'AI 策略',
  auto: '自动交易',
  positions: '持仓',
  orders: '委托',
  history: '成交记录',
  orderbook: '盘口',
  recentTrades: '逐笔成交',
  news: '资讯',
  calendar: '日历',
  smartmoney: '聪明钱',
  etf: 'ETF 资金',
  marketData: '宏观数据',
  absorptionTape: '吸收诊断',
  strategyStudio: 'AI 策略工作室',
  riskCenter: '账户风控',
  followFeed: '跟单轨迹',
  sniperConsole: 'AI 狙击舱',
};
export type Pane = keyof typeof labels;

export function sanitizeLayout(raw: unknown): { layout: DeskLayout | null; migratedRadar: boolean } {
  let migratedRadar = false;
  function walk(node: unknown): DeskLayout | null {
    if (!node || typeof node !== 'object') return null;
    const rec = node as Record<string, unknown>;
    if (Array.isArray(rec.tabs)) {
      const mapped = rec.tabs
        .map((t) => {
          if (t === 'sniperRadar') {
            migratedRadar = true;
            return 'chart';
          }
          return t;
        })
        .filter((t): t is Pane => typeof t === 'string' && Object.hasOwn(labels, t));
      const tabs = [...new Set(mapped)];
      if (!tabs.length) return null;
      const rawActive = rec.active === 'sniperRadar' ? 'chart' : rec.active;
      const active = typeof rawActive === 'string' && tabs.includes(rawActive as Pane) ? (rawActive as Pane) : tabs[0];
      return { tabs, active };
    }
    const first = walk(rec.first);
    const second = walk(rec.second);
    if (first && second) {
      return {
        vertical: Boolean(rec.vertical),
        size: typeof rec.size === 'number' && Number.isFinite(rec.size) ? rec.size : 50,
        first,
        second,
      };
    }
    return first ?? second;
  }
  return { layout: walk(raw), migratedRadar };
}
export type Zone = 'left' | 'right' | 'top' | 'bottom' | 'center';
export type Group = { tabs: Pane[]; active: Pane };
export type DeskLayout = Group | { vertical: boolean; size: number; first: DeskLayout; second: DeskLayout };

export function group(active: Pane, ...rest: Pane[]): Group {
  return { tabs: [active, ...rest], active };
}
export function contains(node: DeskLayout, id: Pane): boolean {
  return 'tabs' in node ? node.tabs.includes(id) : contains(node.first, id) || contains(node.second, id);
}

export function remove(node: DeskLayout, id: Pane): DeskLayout | null {
  if ('tabs' in node) {
    const tabs = node.tabs.filter((t) => t !== id);
    return tabs.length ? { tabs, active: node.active === id ? tabs[0] : node.active } : null;
  }
  const first = remove(node.first, id),
    second = remove(node.second, id);
  return first && second ? { ...node, first, second } : (first ?? second);
}

export function dock(root: DeskLayout, source: Pane, target: Pane, zone: Zone, index?: number): DeskLayout {
  if (source === target || !contains(root, target)) return root;
  function insert(node: DeskLayout): DeskLayout {
    if (!('tabs' in node)) return { ...node, first: insert(node.first), second: insert(node.second) };
    if (!node.tabs.includes(target)) return node;
    if (zone === 'center') {
      const tabs = [...node.tabs];
      tabs.splice(index ?? tabs.length, 0, source);
      return { ...node, tabs, active: source };
    }
    const before = zone === 'left' || zone === 'top';
    return {
      vertical: zone === 'top' || zone === 'bottom',
      size: before ? 35 : 65,
      first: before ? group(source) : node,
      second: before ? node : group(source),
    };
  }
  return insert(remove(root, source)!);
}

// Insert across the full shared edge, even if either side is already subdivided.
export function insertBetween(root: DeskLayout, split: DeskLayout, source: Pane): DeskLayout {
  if ('tabs' in split) return root;
  const first = remove(split.first, source);
  const second = remove(split.second, source);
  if (!first || !second) return root;
  function replace(node: DeskLayout): DeskLayout | null {
    if (node === split && !('tabs' in node) && first && second) {
      const size = node.size * 0.7;
      return {
        ...node,
        first,
        size,
        second: {
          vertical: node.vertical,
          size: 3000 / (100 - size),
          first: group(source),
          second,
        },
      };
    }
    if ('tabs' in node) return remove(node, source);
    const a = replace(node.first),
      b = replace(node.second);
    return a && b ? { ...node, first: a, second: b } : (a ?? b);
  }
  return replace(root)!;
}

// Only upgrade old layouts. A separately docked auto panel must stay in place.
export function withAutoTrader(node: DeskLayout): DeskLayout {
  if (contains(node, 'auto')) return node;
  if ('tabs' in node) {
    const index = node.tabs.indexOf('ai');
    if (index < 0) return node;
    const tabs = [...node.tabs];
    tabs.splice(index + 1, 0, 'auto');
    return { ...node, tabs };
  }
  return { ...node, first: withAutoTrader(node.first), second: withAutoTrader(node.second) };
}

export function panes(tree: DeskLayout): Pane[] {
  return 'tabs' in tree ? tree.tabs : [...panes(tree.first), ...panes(tree.second)];
}
export function sideDock(tree: DeskLayout, id: Pane, left: boolean): DeskLayout {
  const rest = remove(tree, id);
  if (!rest) return tree;
  return {
    vertical: false,
    size: left ? 27 : 73,
    first: left ? group(id) : rest,
    second: left ? rest : group(id),
  };
}
export function upgrade(tree: DeskLayout): DeskLayout {
  const node = withAutoTrader(tree);
  if (contains(node, 'favorites')) return node;
  function add(item: DeskLayout): DeskLayout {
    if (!('tabs' in item)) return { ...item, first: add(item.first), second: add(item.second) };
    const tabs = [...item.tabs],
      i = tabs.indexOf('market');
    if (i >= 0) tabs.splice(i + 1, 0, 'favorites');
    return { ...item, tabs };
  }
  return add(node);
}

// Selecting another tab does not change a workflow's arrangement.
export function sameLayout(a: DeskLayout, b: DeskLayout): boolean {
  if ('tabs' in a) return 'tabs' in b && a.tabs.join() === b.tabs.join();
  return (
    !('tabs' in b) &&
    a.vertical === b.vertical &&
    Math.abs(a.size - b.size) < 0.01 &&
    sameLayout(a.first, b.first) &&
    sameLayout(a.second, b.second)
  );
}

export const intelligenceDeskLayout: DeskLayout = {
  vertical: false,
  size: 66,
  first: group('marketData'),
  second: {
    vertical: true,
    size: 52,
    first: group('etf', 'smartmoney'),
    second: group('news', 'calendar'),
  },
};

export const stackedIntelligenceDeskLayout = group('marketData', 'etf', 'smartmoney', 'news', 'calendar');

export function isLegacyNewsLayout(layout: DeskLayout): boolean {
  return sameLayout(layout, group('news', 'calendar', 'smartmoney')) || sameLayout(layout, {
    vertical: false,
    size: 58,
    first: group('news'),
    second: { vertical: true, size: 50, first: group('calendar'), second: group('smartmoney') },
  });
}
