export const labels = { momentum: 'RSI 仪表', flow: '盘口深度', news: '市场快讯', positions: '持仓与委托', signal: 'MACD', off: '隐藏' };
export type Panel = keyof typeof labels;
export type Slot = 'top' | 'bottom' | 'foot';
export type Layout = Record<Slot, Panel> & { width: number; left: boolean };
export type Mode = 'trade' | 'auto' | 'full' | 'compact' | 'positions';
export const defaultLayout: Layout = { top: 'momentum', bottom: 'flow', foot: 'signal', width: 28, left: false };
export const slots: Slot[] = ['top', 'bottom', 'foot'];
export const layoutKey = 'toobit-hud-layout-v1';
export function choices(slot: Slot): Panel[] {
  return slot === 'foot' ? ['signal', 'positions', 'off'] : ['momentum', 'flow', 'news', 'positions', 'off'];
}

export function readLayout(): Layout {
  try {
    const item = JSON.parse(localStorage.getItem(layoutKey) ?? 'null');
    if (item && typeof item.left === 'boolean' && Number.isInteger(item.width) && item.width >= 23 && item.width <= 40
        && slots.every(slot => choices(slot).includes(item[slot]) && (item[slot] === 'off' || slots.filter(k => item[k] === item[slot]).length === 1))) {
      return { top: item.top, bottom: item.bottom, foot: item.foot, width: item.width, left: item.left };
    }
  } catch { /* Private browsing may deny access. */ }
  return defaultLayout;
}

export function assign(layout: Layout, slot: Slot, panel: Panel): Layout {
  const next = { ...layout, [slot]: panel };
  const previous = slots.find(k => k !== slot && panel !== 'off' && layout[k] === panel);
  if (previous) next[previous] = choices(previous).includes(layout[slot]) ? layout[slot] : 'off';
  return next;
}

export function resolveView(mode: Mode, layout: Layout, trading: boolean) {
  const full = mode === 'full' || (mode === 'auto' && !trading);
  const compact = mode === 'compact' || (mode === 'auto' && trading);
  let visible = layout;
  if (full) visible = { ...layout, top: 'off', bottom: trading ? 'positions' : 'momentum', foot: 'off' };
  else if (compact && !slots.some(s => layout[s] === 'news')) {
    const slot = layout.top === 'flow' || layout.top === 'positions' ? 'bottom' : 'top';
    visible = assign(layout, slot, 'news');
  }
  if (!full && (mode === 'positions' || (compact && trading)) && !slots.some(s => visible[s] === 'positions')) {
    visible = assign(visible, 'foot', 'positions');
  }
  const news = full || visible.top === 'news' || visible.bottom === 'news';
  return { full, news, visible };
}
