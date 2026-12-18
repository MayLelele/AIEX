import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  type DockPanelId,
  type DropZone,
  type LayoutNode,
  createDefaultLayoutTree,
  insertPanelAtGap,
  readLayoutTree,
  selectDockTab,
  ALL_DOCK_PANELS,
  DOCK_PANEL_LABELS as PANEL_LABELS,
  movePanelInLayout,
  updateSplitSizesInLayout,
} from './layoutTree';

export type { DockPanelId, DropZone, LayoutNode };
export { ALL_DOCK_PANELS, DOCK_PANEL_LABELS, pruneLayout } from './layoutTree';

export type AppPage = 'terminal' | 'history' | 'brain' | 'lab' | 'backtest';

export const WORKSPACE_EXTRAS = {
  account: '账户与盈亏',
  history: '交易记录',
  backtest: '回测',
  brain: '大脑',
  lab: '蜂鸟',
} as const satisfies Record<Exclude<AppPage, 'terminal'> | 'account', string>;

export type WorkspaceExtra = keyof typeof WORKSPACE_EXTRAS;

export type WorkspaceModuleKey = DockPanelId;
export const WORKSPACE_MODULES = ALL_DOCK_PANELS.map((key) => ({ key, label: PANEL_LABELS[key] }));
export type ModuleVisibilityMap = Record<WorkspaceModuleKey, boolean>;

const DEFAULT_MODULES = Object.fromEntries(ALL_DOCK_PANELS.map((key) => [key, true])) as ModuleVisibilityMap;

interface LayoutState {
  activePage: AppPage;
  workspaceExtras: WorkspaceExtra[];
  setWorkspaceExtra: (page: WorkspaceExtra, visible: boolean) => void;
  modules: ModuleVisibilityMap;
  layoutTree: LayoutNode;
  showPointerOutlines: boolean;
  setShowPointerOutlines: (show: boolean) => void;
  setActivePage: (page: AppPage) => void;
  toggleModule: (key: WorkspaceModuleKey) => void;
  setModuleVisible: (key: WorkspaceModuleKey, visible: boolean) => void;
  resetModules: () => void;
  selectPanel: (panel: DockPanelId) => void;
  movePanel: (sourceId: DockPanelId, targetId: DockPanelId, zone: DropZone, wholeGroup?: boolean) => void;
  movePanelToGap: (sourceId: DockPanelId, beforeId: DockPanelId, afterId: DockPanelId, wholeGroup?: boolean) => void;
  updateSplitSizes: (
    splitId: string,
    nextLayout: Record<string, number>
  ) => void;
  resetLayout: () => void;
}

export function getPageFromUrl(): AppPage {
  if (typeof window === 'undefined') return 'terminal';
  const param = new URLSearchParams(window.location.search).get('page');
  if (param === 'history' || param === 'brain' || param === 'lab' || param === 'backtest') return param;
  return 'terminal';
}

export const useLayoutStore = create<LayoutState>()(
  persist(
    (set, get) => ({
      activePage: getPageFromUrl(),
      workspaceExtras: [],
      setWorkspaceExtra: (page, visible) => {
        if (!visible && get().activePage === page) get().setActivePage('terminal');
        set(state => ({
          workspaceExtras: visible
            ? [...new Set([...state.workspaceExtras, page])]
            : state.workspaceExtras.filter(item => item !== page),
        }));
      },
      modules: { ...DEFAULT_MODULES },
      layoutTree: createDefaultLayoutTree(),
      showPointerOutlines: false,
      setShowPointerOutlines: (show) => set({ showPointerOutlines: show }),

      setActivePage: (page) => {
        if (get().activePage === page) return;
        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          if (page === 'terminal') url.searchParams.delete('page');
          else url.searchParams.set('page', page);
          window.history.pushState(null, '', url);
        }
        set({ activePage: page });
      },

      toggleModule: (key) => {
        const current = get().modules;
        const nextVal = !current[key];
        // 至少保留 1 个可见模块，防止整个工作台被清空
        if (!nextVal) {
          const visibleCount = Object.values(current).filter(Boolean).length;
          if (visibleCount <= 1) return;
        }
        set({
          modules: {
            ...current,
            [key]: nextVal,
          },
        });
      },

      setModuleVisible: (key, visible) => {
        const current = get().modules;
        if (!visible) {
          const visibleCount = Object.values(current).filter(Boolean).length;
          if (visibleCount <= 1 && current[key]) return;
        }
        set({
          modules: {
            ...current,
            [key]: visible,
          },
        });
      },

      resetModules: () => set({ modules: { ...DEFAULT_MODULES } }),

      selectPanel: (panel) => set((state) => ({ layoutTree: selectDockTab(state.layoutTree, panel) })),

      movePanel: (sourceId, targetId, zone, wholeGroup) =>
        set((state) => ({
          layoutTree: movePanelInLayout(state.layoutTree, sourceId, targetId, zone, wholeGroup),
        })),

      movePanelToGap: (sourceId, beforeId, afterId, wholeGroup) =>
        set((state) => ({
          layoutTree: insertPanelAtGap(state.layoutTree, sourceId, beforeId, afterId, wholeGroup),
        })),

      updateSplitSizes: (splitId, nextLayout) =>
        set((state) => ({
          layoutTree: updateSplitSizesInLayout(state.layoutTree, splitId, new Set(ALL_DOCK_PANELS.filter((id) => state.modules[id])), nextLayout),
        })),

      resetLayout: () =>
        set({
          modules: { ...DEFAULT_MODULES },
          layoutTree: createDefaultLayoutTree(),
        }),
    }),
    {
      name: 'ai-futures-modules-v1',
      partialize: (state) => ({
        modules: state.modules,
        layoutTree: state.layoutTree,
        workspaceExtras: state.workspaceExtras,
        showPointerOutlines: state.showPointerOutlines,
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<LayoutState> | undefined;
        const savedTab = localStorage.getItem('ai-futures-right-sidebar-tab');
        const tradingTab = savedTab === 'manual' ? 'tradePanel' : savedTab === 'copilot' ? 'aiCopilot' : 'auto';
        const layoutTree = readLayoutTree(persisted?.layoutTree, tradingTab);
        const oldModules = persisted?.modules as (Partial<ModuleVisibilityMap> & { quote?: boolean }) | undefined;
        const modules = { ...DEFAULT_MODULES };
        for (const key of ALL_DOCK_PANELS) {
          const legacyKey = key === 'calendar' || key === 'smartmoney' ? 'news'
            : key === 'orders' || key === 'history' ? 'positions'
            : key === 'auto' ? 'aiCopilot'
            : key === 'recentTrades' ? 'orderbook' : key;
          modules[key] = oldModules?.[key] ?? oldModules?.[legacyKey] ?? true;
        }
        if (oldModules?.quote && !Object.values(modules).some(Boolean)) modules.chart = true;
        return {
          ...currentState,
          modules: Object.values(modules).some(Boolean) ? modules : currentState.modules,
          layoutTree: layoutTree ?? currentState.layoutTree,
          workspaceExtras: (Object.keys(WORKSPACE_EXTRAS) as WorkspaceExtra[]).filter(page =>
            Array.isArray(persisted?.workspaceExtras) && persisted.workspaceExtras.includes(page)),
          showPointerOutlines: persisted?.showPointerOutlines === true,
        };
      },
    }
  )
);
