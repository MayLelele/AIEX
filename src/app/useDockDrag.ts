import {
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useMotionValue } from 'motion/react';
import { type DockPanelId, type DropZone, useLayoutStore } from '@/shared/layout/layoutStore';

const DRAG_DISTANCE = 5;
const DROP_EDGE = 0.24;
const PANEL_SELECTOR = '[data-dock-panel]';
const KEYBOARD_ZONES: Partial<Record<string, DropZone>> = {
  ArrowUp: 'top',
  ArrowDown: 'bottom',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

type DropTarget = { bounds: DOMRect } & (
  | { zone: DropZone; id: DockPanelId }
  | { zone: 'gap'; before: DockPanelId; after: DockPanelId }
);

interface PointerGesture {
  id: number;
  source: DockPanelId;
  groupTabs?: DockPanelId[];
  handle: HTMLElement;
  capture: HTMLElement;
  listeners: AbortController;
  startX: number;
  startY: number;
  started: boolean;
}

function getDropZone(bounds: DOMRect, clientX: number, clientY: number): DropZone {
  const x = (clientX - bounds.left) / bounds.width;
  const y = (clientY - bounds.top) / bounds.height;
  const nearestEdge = Math.min(x, 1 - x, y, 1 - y);
  if (nearestEdge > DROP_EDGE) return 'merge';
  if (nearestEdge === x) return 'left';
  if (nearestEdge === 1 - x) return 'right';
  return nearestEdge === y ? 'top' : 'bottom';
}

function sameTarget(current: DropTarget | null, next: DropTarget | null) {
  return current === next || (current && next
    && current.zone === next.zone
    && (current.zone === 'gap' && next.zone === 'gap'
      ? current.before === next.before && current.after === next.after
      : current.zone !== 'gap' && next.zone !== 'gap' && current.id === next.id)
    && current.bounds.x === next.bounds.x && current.bounds.y === next.bounds.y
    && current.bounds.width === next.bounds.width && current.bounds.height === next.bounds.height);
}

function getTabInsertion(tabList: HTMLElement, x: number, source: DockPanelId): DropTarget | null {
  const tabs = Array.from(tabList.querySelectorAll<HTMLElement>('[data-dock-handle]'), (tab) => ({
    id: tab.dataset.dockHandle as DockPanelId,
    bounds: tab.getBoundingClientRect(),
  }));
  const index = tabs.findIndex(({ bounds }) => x < bounds.left + bounds.width / 2);
  const nextIndex = index < 0 ? tabs.length : index;
  const before = tabs[nextIndex - 1];
  const after = tabs[nextIndex];
  const anchor = before ?? after;
  if (!anchor) return null;

  const left = before?.bounds.right ?? anchor.bounds.left;
  const right = after?.bounds.left ?? anchor.bounds.right;
  const boundary = (left + right) / 2;
  const strip = tabList.getBoundingClientRect();
  const bounds = new DOMRect(Math.max(strip.left, Math.min(strip.right, boundary)), anchor.bounds.top, 0, anchor.bounds.height);

  if (before && before.id !== source && (x <= boundary || !after || after.id === source)) {
    return { id: before.id, zone: 'after', bounds };
  }
  if (after && after.id !== source) return { id: after.id, zone: 'before', bounds };

  // Dropping right next to the source itself is valid even when its order is unchanged.
  const previous = tabs[nextIndex - 2];
  const following = tabs[nextIndex + 1];
  if (previous) return { id: previous.id, zone: 'after', bounds };
  return following ? { id: following.id, zone: 'before', bounds } : null;
}

export function useDockDrag(visiblePanels: ReadonlySet<DockPanelId>) {
  const workspace = useRef<HTMLDivElement>(null);
  const pointer = useRef<PointerGesture | null>(null);
  const restoreFocus = useRef<DockPanelId | null>(null);
  const revision = useRef(0);
  const [drag, setDrag] = useState<{ source: DockPanelId; groupTabs?: DockPanelId[]; input: 'pointer' | 'keyboard' } | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const [landing, setLanding] = useState<{ id: DockPanelId; revision: number } | null>(null);
  const ghostX = useMotionValue(0);
  const ghostY = useMotionValue(0);
  const isActive = useLayoutStore((state) => state.activePage === 'terminal');

  const releasePointer = useCallback(() => {
    const gesture = pointer.current;
    pointer.current = null;
    gesture?.listeners.abort();
    if (gesture?.capture.hasPointerCapture(gesture.id)) {
      gesture.capture.releasePointerCapture(gesture.id);
    }
  }, []);

  const cancel = useCallback(() => {
    releasePointer();
    setDrag(null);
    setTarget(null);
  }, [releasePointer]);

  useEffect(() => releasePointer, [releasePointer]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (!pointer.current && !drag)) return;
      event.preventDefault();
      cancel();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', cancel);
    };
  }, [cancel, drag]);

  useEffect(() => {
    const source = drag?.source ?? pointer.current?.source;
    if (!isActive || (source && (!visiblePanels.has(source) || visiblePanels.size < 2))) cancel();
  }, [cancel, drag, isActive, visiblePanels]);

  useLayoutEffect(() => {
    const id = restoreFocus.current;
    if (!id) return;
    restoreFocus.current = null;
    workspace.current?.querySelector<HTMLButtonElement>(
      `[data-dock-handle="${id}"]`
    )?.focus({ preventScroll: true });
  }, [drag]);

  function readPointerTarget(event: PointerEvent, source: DockPanelId): DropTarget | null {
    const groupTabs = pointer.current?.groupTabs;
    const insertAt = (list: HTMLElement) => list.closest<HTMLElement>(PANEL_SELECTOR)?.dataset.dockPanel === source && groupTabs
      ? null : getTabInsertion(list, event.clientX, source);
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const divider = hit?.closest<HTMLElement>('[data-dock-divider]');
    if (divider && workspace.current?.contains(divider)) {
      const bounds = divider.getBoundingClientRect();
      const { clientX, clientY } = event;
      if (clientX < bounds.left || clientX > bounds.right || clientY < bounds.top || clientY > bounds.bottom) {
        const tabList = document.elementsFromPoint(clientX, clientY)
          .map((element) => element.closest<HTMLElement>('[data-dock-tablist]'))
          .find((element) => element && workspace.current?.contains(element));
        if (tabList) return insertAt(tabList);
      }
      const panelIds = (element: Element | null) => Array.from(element?.querySelectorAll<HTMLElement>(PANEL_SELECTOR) ?? [])
        .flatMap((panel) => (panel.dataset.dockTabs ?? '').split(' ') as DockPanelId[])
        .filter((id) => id !== source && !groupTabs?.includes(id) && visiblePanels.has(id));
      const before = panelIds(divider.previousElementSibling).at(-1);
      const after = panelIds(divider.nextElementSibling)[0];
      return before && after ? { zone: 'gap', before, after, bounds } : null;
    }

    const panel = hit?.closest<HTMLElement>(PANEL_SELECTOR);
    if (!panel || !workspace.current?.contains(panel)) return null;
    if (groupTabs && panel.dataset.dockPanel === source) return null;
    const tabList = hit?.closest<HTMLElement>('[data-dock-tablist]');
    if (tabList) return insertAt(tabList);

    const bounds = panel.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const tabs = (panel.dataset.dockTabs ?? '').split(' ') as DockPanelId[];
    const zone = getDropZone(bounds, event.clientX, event.clientY);
    if (zone === 'merge' && tabs.includes(source)) return null;
    const activeId = panel.dataset.dockPanel as DockPanelId;
    const id = activeId === source ? tabs.find((id) => id !== source) : activeId;
    return id && visiblePanels.has(id) ? { id, bounds, zone } : null;
  }

  function finish(source: DockPanelId, destination: DropTarget | null, keyboard = false) {
    const wholeGroup = Boolean(pointer.current?.groupTabs);
    cancel();
    if (!destination) return;
    if (keyboard) restoreFocus.current = source;
    const layout = useLayoutStore.getState();
    if (destination.zone === 'gap') {
      layout.movePanelToGap(source, destination.before, destination.after, wholeGroup);
    } else {
      layout.movePanel(source, destination.id, destination.zone, wholeGroup);
    }
    if (layout.showPointerOutlines) setLanding({ id: source, revision: ++revision.current });
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>, source: DockPanelId, groupTabs?: DockPanelId[]) {
    if (!isActive || visiblePanels.size < 2 || !event.isPrimary || event.button !== 0 || pointer.current) return;
    event.preventDefault();
    cancel();
    const capture = workspace.current ?? event.currentTarget;
    const listeners = new AbortController();
    pointer.current = {
      id: event.pointerId,
      source,
      groupTabs,
      handle: event.currentTarget,
      capture,
      listeners,
      startX: event.clientX,
      startY: event.clientY,
      started: false,
    };
    capture.setPointerCapture(event.pointerId);
    const options = { capture: true, signal: listeners.signal };
    window.addEventListener('pointermove', handlePointerMove, options);
    window.addEventListener('pointerup', handlePointerUp, options);
    window.addEventListener('pointercancel', handlePointerCancel, options);
  }

  function handlePointerMove(event: PointerEvent) {
    const gesture = pointer.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    if (event.buttons === 0) {
      cancel();
      return;
    }
    if (!gesture.started) {
      if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < DRAG_DISTANCE) return;
      gesture.started = true;
      gesture.handle.focus({ preventScroll: true });
      setLanding(null);
      setDrag({ source: gesture.source, groupTabs: gesture.groupTabs, input: 'pointer' });
    }
    ghostX.set(Math.max(8, Math.min(event.clientX + 14, window.innerWidth - 200)));
    ghostY.set(Math.max(8, Math.min(event.clientY + 16, window.innerHeight - 44)));
    const next = readPointerTarget(event, gesture.source);
    setTarget((current) => sameTarget(current, next) ? current : next);
  }

  function handlePointerUp(event: PointerEvent) {
    const gesture = pointer.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    if (gesture.started) {
      finish(gesture.source, readPointerTarget(event, gesture.source));
    } else {
      if (!gesture.groupTabs && gesture.handle.contains(document.elementFromPoint(event.clientX, event.clientY))) {
        gesture.handle.focus({ preventScroll: true });
        useLayoutStore.getState().selectPanel(gesture.source);
      }
      cancel();
    }
  }

  function handlePointerCancel(event: PointerEvent) {
    if (pointer.current?.id === event.pointerId) cancel();
  }

  function getKeyboardTarget(handle: HTMLButtonElement, id: DockPanelId, zone: DropZone): DropTarget | null {
    const panel = zone === 'before' || zone === 'after' ? handle : handle.closest(PANEL_SELECTOR);
    return panel ? { id, zone, bounds: panel.getBoundingClientRect() } : null;
  }

  function handleKeyboardActivate(handle: HTMLButtonElement, id: DockPanelId) {
    if (!isActive || visiblePanels.size < 2 || pointer.current) return;
    if (drag?.input !== 'keyboard') {
      setLanding(null);
      setDrag({ source: id, input: 'keyboard' });
      return;
    }

    const zone = target && target.zone !== 'gap' && target.id === id ? target.zone : 'merge';
    finish(drag.source, drag.source === id ? null : getKeyboardTarget(handle, id, zone), true);
  }

  function handleFocus(event: FocusEvent<HTMLButtonElement>, id: DockPanelId) {
    if (drag?.input !== 'keyboard') return;
    setTarget(drag.source === id ? null : getKeyboardTarget(event.currentTarget, id, 'after'));
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, id: DockPanelId) {
    const startKeyboardDrag = event.ctrlKey && event.key.toLowerCase() === 'm';
    if (startKeyboardDrag || (drag?.input === 'keyboard' && (event.key === 'Enter' || event.key === ' '))) {
      event.preventDefault();
      if (!event.repeat) handleKeyboardActivate(event.currentTarget, id);
      return;
    }
    if (drag?.input !== 'keyboard') return;
    if (event.key === 'Tab') {
      const handles = Array.from(workspace.current?.querySelectorAll<HTMLButtonElement>('[data-dock-handle]') ?? []);
      const index = handles.indexOf(event.currentTarget);
      const direction = event.shiftKey ? -1 : 1;
      if (index !== -1) {
        event.preventDefault();
        handles[(index + direction + handles.length) % handles.length]?.focus({ preventScroll: true });
      }
      return;
    }
    if (drag.source === id) return;
    const zone = KEYBOARD_ZONES[event.key];
    if (!zone) return;
    event.preventDefault();
    setTarget(getKeyboardTarget(event.currentTarget, id, zone));
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (drag?.input !== 'keyboard') return;
    if (!event.currentTarget.contains(event.relatedTarget) || !(event.relatedTarget instanceof HTMLElement)
      || !event.relatedTarget.hasAttribute('data-dock-handle')) cancel();
  }

  return {
    workspace, drag, target, landing, ghostX, ghostY,
    handlePointerDown, handleKeyboardActivate, handleFocus, handleKeyDown, handleBlur,
    clearLanding: (revision: number) => setLanding((current) => current?.revision === revision ? null : current),
  };
}
