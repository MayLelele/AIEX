import { useEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react';
import { dock, insertBetween, sideDock, type DeskLayout, type Pane, type Zone } from './deskLayout';

type Box = { left: number; top: number; width: number; height: number };
type Hover = { id: Pane; x: number; y: number; box?: Box; line?: Box; title?: string; next?: DeskLayout };
function at(tree: DeskLayout, path: string) {
  for (const step of path) if (!('tabs' in tree)) tree = step === 'a' ? tree.first : tree.second;
  return tree;
}
function target(tree: DeskLayout, stage: HTMLElement, id: Pane, x: number, y: number): Hover {
  const cursor = { id, x, y };
  const r = stage.getBoundingClientRect();
  if (x < r.left - 5 || x > r.right + 5 || y < r.top || y > r.bottom) return cursor;
  const left = x < r.left + 30;
  if ((left || x > r.right - 30) && Math.abs(y - r.top - r.height / 2) < 65) {
    return {
      ...cursor,
      next: sideDock(tree, id, left),
      title: left ? '左侧通栏' : '右侧通栏',
      box: {
        left: left ? r.left : r.right - r.width * 0.27,
        top: r.top,
        width: r.width * 0.27,
        height: r.height,
      },
    };
  }
  const el = document.elementFromPoint(x, y);
  const gap = el?.closest<HTMLElement>('[data-split]');
  if (gap) {
    const next = insertBetween(tree, at(tree, gap.dataset.split!), id);
    if (next === tree) return cursor;
    return { ...cursor, next, line: gap.getBoundingClientRect(), title: '插入分栏' };
  }
  const panel = el?.closest<HTMLElement>('[data-desk-group]');
  if (!panel || !stage.contains(panel)) return cursor;
  const node = at(tree, panel.dataset.deskGroup!);
  if (!('tabs' in node)) return cursor;
  const other = node.tabs.find((t) => t !== id);
  if (!other) return cursor;
  const rect = panel.getBoundingClientRect();
  const bar = panel.querySelector<HTMLElement>('[data-strip]');
  const strip = bar?.getBoundingClientRect();
  if (bar && strip && y <= strip.bottom) {
    if (x < strip.left + 22) bar.scrollLeft -= 12;
    if (x > strip.right - 22) bar.scrollLeft += 12;
    const tabs = Array.from(bar.querySelectorAll<HTMLElement>('[data-pane]'))
      .filter((t) => t.dataset.pane !== id)
      .map((t) => t.getBoundingClientRect());
    const index = tabs.filter((t) => x > t.left + t.width / 2).length;
    const line = Math.min(
      strip.right - 2,
      Math.max(strip.left + 2, tabs[index]?.left ?? tabs.at(-1)?.right ?? strip.left),
    );
    return {
      ...cursor,
      title: '插入标签',
      line: { left: line, top: strip.top + 6, width: 2, height: strip.height - 12 },
      next: dock(tree, id, other, 'center', index),
    };
  }
  const rx = (x - rect.left) / rect.width,
    top = strip?.bottom ?? rect.top,
    ry = (y - top) / Math.max(1, rect.bottom - top);
  const zone: Zone =
    rx < 0.22 ? 'left' : rx > 0.78 ? 'right' : ry < 0.3 ? 'top' : ry > 0.7 ? 'bottom' : 'center';
  const width = rect.width * (zone === 'left' || zone === 'right' ? 0.35 : 1);
  const height = rect.height * (zone === 'top' || zone === 'bottom' ? 0.35 : 1);
  return {
    ...cursor,
    title: zone === 'center' ? '合并标签' : '分栏',
    box: {
      left: zone === 'right' ? rect.right - width : rect.left,
      top: zone === 'bottom' ? rect.bottom - height : rect.top,
      width,
      height,
    },
    next: dock(tree, id, other, zone),
  };
}
export function useDeskDrag(
  tree: DeskLayout,
  save: (layout: DeskLayout) => void,
) {
  const stage = useRef<HTMLDivElement>(null);
  const [hover, set] = useState<Hover>();
  const cleanup = useRef<() => void>(() => {});
  const suppress = useRef(false);
  useEffect(() => () => cleanup.current(), []);
  function start(event: ReactPointer, id: Pane) {
    // The splitter claims pointerdown in document capture, even when its hit area overlaps a tab strip.
    if (event.defaultPrevented || event.nativeEvent.defaultPrevented || event.button !== 0 || !event.isPrimary) {
      return;
    }
    cleanup.current();
    suppress.current = false;
    const { clientX, clientY, pointerId } = event;
    let dragging = false;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId || !stage.current) return;
      if (!dragging && Math.hypot(e.clientX - clientX, e.clientY - clientY) < 5) return;
      if (!dragging) {
        dragging = true;
        suppress.current = true;
        document.documentElement.dataset.deskDragging = 'true';
      }
      set(target(tree, stage.current, id, e.clientX, e.clientY));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const next = dragging && stage.current && target(tree, stage.current, id, e.clientX, e.clientY).next;
      cancel();
      if (next) save(next);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    function cancel() {
      delete document.documentElement.dataset.deskDragging;
      set(undefined);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', key, true);
      cleanup.current = () => {};
    }
    cleanup.current = cancel;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', key, true);
  }
  return { stage, hover, start, suppress };
}
