import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SymbolCode } from '@/shared/binance/types';
import type { OrderSide } from '@/shared/paper-engine/paperStore';

export type WatchedTargetKind = 'KOL' | 'SMART_MONEY';

export interface WatchedTarget {
  id: string;
  name: string;
  addressOrHandle: string;
  kind: WatchedTargetKind;
  winRatePct: number;
  monthRoiPct: number;
  note?: string;
}

export interface WatchedTradeRecord {
  id: string;
  targetId: string;
  targetName: string;
  kind: WatchedTargetKind;
  symbol: SymbolCode;
  side: OrderSide;
  leverage: number;
  entryPrice: number;
  notionalUsd: number;
  action: 'OPEN' | 'ADD' | 'CLOSE';
  timestamp: number;
  thesis: string;
}

const DEFAULT_TARGETS: WatchedTarget[] = [
  {
    id: 'kol-gcr',
    name: 'GCR · 宏观逆向',
    addressOrHandle: '@GCRClassic',
    kind: 'KOL',
    winRatePct: 71,
    monthRoiPct: 48.6,
    note: '擅长极端情绪反转与大周期空单',
  },
  {
    id: 'kol-ansem',
    name: 'Ansem · 动量突破',
    addressOrHandle: '@blknoiz06',
    kind: 'KOL',
    winRatePct: 64,
    monthRoiPct: 62.3,
    note: 'SOL / BTC 强势趋势追击',
  },
  {
    id: 'sm-whale-01',
    name: 'HL 聪明钱 #01',
    addressOrHandle: '0x7a4f…92c1',
    kind: 'SMART_MONEY',
    winRatePct: 76,
    monthRoiPct: 39.4,
    note: 'Hyperliquid 链上高胜率合约地址',
  },
];

const now = Date.now();
const DEFAULT_RECORDS: WatchedTradeRecord[] = [
  {
    id: 'wt-1',
    targetId: 'sm-whale-01',
    targetName: 'HL 聪明钱 #01',
    kind: 'SMART_MONEY',
    symbol: 'BTCUSDT',
    side: 'LONG',
    leverage: 10,
    entryPrice: 44420,
    notionalUsd: 185000,
    action: 'OPEN',
    timestamp: now - 3 * 60_000,
    thesis: '44,400 附近主动吃单开多，盘口买盘承接明显',
  },
  {
    id: 'wt-2',
    targetId: 'kol-ansem',
    targetName: 'Ansem · 动量突破',
    kind: 'KOL',
    symbol: 'SOLUSDT',
    side: 'LONG',
    leverage: 8,
    entryPrice: 138.4,
    notionalUsd: 64000,
    action: 'OPEN',
    timestamp: now - 11 * 60_000,
    thesis: '15m 放量站稳均线，顺势右侧开多',
  },
  {
    id: 'wt-3',
    targetId: 'kol-gcr',
    targetName: 'GCR · 宏观逆向',
    kind: 'KOL',
    symbol: 'ETHUSDT',
    side: 'SHORT',
    leverage: 5,
    entryPrice: 2418,
    notionalUsd: 92000,
    action: 'OPEN',
    timestamp: now - 24 * 60_000,
    thesis: '资金费率偏高，反弹承压轻仓试空',
  },
];

interface WatchlistState {
  targets: WatchedTarget[];
  records: WatchedTradeRecord[];
  /** 当前选中供 AI 一键执行跟进的开单信号 */
  activeFollowSignalId: string | null;
  followTarget: (target: Omit<WatchedTarget, 'id'> & { id?: string }) => void;
  unfollowTarget: (id: string) => void;
  isFollowed: (addressOrHandle: string) => boolean;
  pushRecord: (record: Omit<WatchedTradeRecord, 'id'>) => void;
  setActiveFollowSignal: (recordId: string | null) => void;
}

export const useWatchlistStore = create<WatchlistState>()(
  persist(
    (set, get) => ({
      targets: DEFAULT_TARGETS,
      records: DEFAULT_RECORDS,
      activeFollowSignalId: null,

      followTarget: (input) => {
        const exists = get().targets.some(
          (t) =>
            t.addressOrHandle.toLowerCase() === input.addressOrHandle.toLowerCase() ||
            (input.id && t.id === input.id)
        );
        if (exists) return;
        const id = input.id ?? `watch-${Date.now()}`;
        const next: WatchedTarget = { ...input, id };
        set((s) => ({ targets: [next, ...s.targets] }));
      },

      unfollowTarget: (id) =>
        set((s) => {
          const nextRecords = s.records.filter((r) => r.targetId !== id);
          const activeStillExists = nextRecords.some((r) => r.id === s.activeFollowSignalId);
          return {
            targets: s.targets.filter((t) => t.id !== id),
            records: nextRecords,
            activeFollowSignalId: activeStillExists ? s.activeFollowSignalId : null,
          };
        }),

      isFollowed: (addressOrHandle) =>
        get().targets.some(
          (t) => t.addressOrHandle.toLowerCase() === addressOrHandle.toLowerCase()
        ),

      pushRecord: (rec) =>
        set((s) => ({
          records: [{ ...rec, id: `wt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }, ...s.records].slice(0, 40),
        })),

      setActiveFollowSignal: (recordId) => set({ activeFollowSignalId: recordId }),
    }),
    {
      name: 'ai-futures-watchlist-v1',
    }
  )
);
