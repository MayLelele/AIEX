import { useRef, type PointerEvent } from 'react';

/** Moves a centered dialog independently of its Motion entrance and exit transforms. */
export function useDialogDrag() {
  const drag = useRef<{ panel: HTMLElement; x: number; y: number } | null>(null);

  return {
    'data-dialog-drag-handle': '',
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || event.button !== 0) return;
      if ((event.target as Element).closest('button, a, input, select, textarea, [role="button"]')) return;

      const panel = event.currentTarget.closest<HTMLElement>('[data-draggable-dialog]');
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      drag.current = {
        panel,
        x: event.clientX - (rect.left + rect.width / 2 - window.innerWidth / 2),
        y: event.clientY - (rect.top + rect.height / 2 - window.innerHeight / 2),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const start = drag.current;
      if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
      start.panel.style.setProperty('--dialog-x', `${event.clientX - start.x}px`);
      start.panel.style.setProperty('--dialog-y', `${event.clientY - start.y}px`);
    },
    onLostPointerCapture() {
      drag.current = null;
    },
  };
}
