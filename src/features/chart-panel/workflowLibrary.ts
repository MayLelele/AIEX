import type { StoreApi } from 'zustand';
import { sanitizeLayout, type DeskLayout } from './deskLayout';
import type { Study } from './studyCatalog';
import type { ChartInterval } from './ChartPanel';
export const SNIPER_WORKFLOW_TITLE = '反转雷达';
export const DATA_WORKFLOW_TITLE = '数据情报台';
export const legacyWorkflowTitles = new Map([
  ['AI 猎手', SNIPER_WORKFLOW_TITLE],
  ['AI 狙击', SNIPER_WORKFLOW_TITLE],
  ['AI 猎杀清算 · 反转狙击', SNIPER_WORKFLOW_TITLE],
  ['全域数据情报台', DATA_WORKFLOW_TITLE],
]);

export type Workflow = { title: string; layout: DeskLayout; enabled: Study[]; period: ChartInterval };
const key = 'desk-workflow-library-v1';
export function library(): Workflow[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved
      .map((item) => {
        if (!item?.layout || !Array.isArray(item.enabled) || typeof item.title !== 'string') return null;
        const { layout } = sanitizeLayout(item.layout);
        return layout ? ({ ...item, layout } as Workflow) : null;
      })
      .filter((item): item is Workflow => item !== null);
  } catch {
    return [];
  }
}
export function writeLibrary(items: Workflow[]) {
  localStorage.setItem(key, JSON.stringify(items));
}
export type Editor = {
  menuStore: StoreApi<boolean>;
  cancel: () => void;
  commit: (title: string) => boolean;
  undo: () => void;
  canUndo: boolean;
};
