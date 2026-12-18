import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SymbolCode } from '@/shared/binance/types';
import type { OrderSide } from '@/shared/paper-engine/paperStore';

export type WatchEntityType = 'KOL' | 'SMART_MONEY';

export interface FollowedEntity {
  id: string;
  name: string;
  type: WatchEntityType;
  handleOrAddress: string;
  tag: string;
  winRatePct: number;
  followedAt: number;
}

export interface FollowedTradeRecord {
  id: string;
  entityId: string;
  entityName: string;
  entityType: WatchEntityType;
  symbol: SymbolCode;
  coin: 'BTC' | 'ETH' | 'SOL';
  side: OrderSide;
  leverage: number;
  entryPrice: number;
  notionalUsd: number;
  unrealizedPnl: number;
  note: string;
  openedAt: number;
}

const NOW = Date.now();

const DEFAULT_FOLLOWED: FollowedEntity[] = [
  {
    id: 'kol-ansem',
    name: 'Ansem',
    type: 'KOL',
    handleOrAddress: '@blknoiz06',
    tag: 'SOL / 主流趋势',
    winRatePct: 68,
    followedAt: NOW - 3 * 3600_000,
  },
  {
    id: 'kol-machi',
    name: '0xMachi 鲸鱼',
    type: 'KOL',
    handleOrAddress: '0x020c…5872',
    tag: '大资金波段',
    winRatePct: 71,
    followedAt: NOW - 2 * 3600_000,
  },
  {
    id: 'kol-gcr',
    name: 'GCR 逆势猎手',
    type: 'KOL',
    handleOrAddress: '@GCRClassic',
    tag: '宏观空头/反转',
    winRatePct: 74,
    followedAt: NOW - 3600_000,
  },
];

const DEFAULT_KOL_TRADES: FollowedTradeRecord[] = [
  {
    id: 'tr-kol-1',
    entityId: 'kol-ansem',
    entityName: 'Ansem',
    entityType: 'KOL',
    symbol: 'BTCUSDT',
    coin: 'BTC',
    side: 'LONG',
    leverage: 10,
    entryPrice: 44420,
    notionalUsd: 680_000,
    unrealizedPnl: 12_400,
    note: '突破 15m 震荡上沿后顺势加仓多单',
    openedAt: NOW - 4 * 60_000,
  },
  {
    id: 'tr-kol-2',
    entityId: 'kol-machi',
    entityName: '0xMachi 鲸鱼',
    entityType: 'KOL',
    symbol: 'ETHUSDT',
    coin: 'ETH',
    side: 'LONG',
    leverage: 8,
    entryPrice: 2385,
    notionalUsd: 1_250_000,
    unrealizedPnl: 18_900,
    note: '回踩支撑位分批吸筹开多',
    openedAt: NOW - 11 * 60_000,
  },
  {
    id: 'tr-kol-3',
    entityId: 'kol-gcr',
    entityName: 'GCR 逆势猎手',
    entityType: 'KOL',
    symbol: 'SOLUSDT',
    coin: 'SOL',
    side: 'SHORT',
    leverage: 6,
    entryPrice: 112.4,
    notionalUsd: 420_000,
    unrealizedPnl: 6_320,
    note: '高位量价背离，左侧轻仓试空',
    openedAt: NOW - 23 * 60_000,
  },
];

interface WatchlistState {
  followed: FollowedEntity[];
  kolTrades: FollowedTradeRecord[];
  /** 当前同步至右侧 AI 决策引擎「一键执行」的跟单信号 */
  activeCopySignal: FollowedTradeRecord | null;
  followEntity: (entity: Omit<FollowedEntity, 'followedAt'>) => void;
  unfollowEntity: (id: string) => void;
  isFollowed: (id: string) => boolean;
  setActiveCopySignal: (signal: FollowedTradeRecord | null) => void;
  addSimulatedTrade: (entityId: string, priceMap: Record<SymbolCode, number>) => void;
}

export const useWatchlistStore = create<WatchlistState>()(
  persist(
    (set, get) => ({
      followed: DEFAULT_FOLLOWED,
      kolTrades: DEFAULT_KOL_TRADES,
      activeCopySignal: null,

      followEntity: (entity) => {
        const exists = get().followed.some((f) => f.id === entity.id);
        if (exists) return;
        set((state) => ({
          followed: [
            { ...entity, followedAt: Date.now() },
            ...state.followed,
          ],
        }));
      },

      unfollowEntity: (id) => {
        set((state) => ({
          followed: state.followed.filter((f) => f.id !== id),
          activeCopySignal:
            state.activeCopySignal?.entityId === id ? null : state.activeCopySignal,
        }));
      },

      isFollowed: (id) => get().followed.some((f) => f.id === id),

      setActiveCopySignal: (signal) => set({ activeCopySignal: signal }),

      addSimulatedTrade: (entityId, priceMap) => {
        const entity = get().followed.find((f) => f.id === entityId);
        if (!entity) return;
        const symbols: Array<{ symbol: SymbolCode; coin: 'BTC' | 'ETH' | 'SOL' }> = [
          { symbol: 'BTCUSDT', coin: 'BTC' },
          { symbol: 'ETHUSDT', coin: 'ETH' },
          { symbol: 'SOLUSDT', coin: 'SOL' },
        ];
        const pick = symbols[Math.floor(Math.random() * symbols.length)];
        const side: OrderSide = Math.random() > 0.45 ? 'LONG' : 'SHORT';
        const price = priceMap[pick.symbol] || (pick.coin === 'BTC' ? 44500 : pick.coin === 'ETH' ? 2400 : 110);
        const leverage = [5, 8, 10, 12][Math.floor(Math.random() * 4)];
        const notionalUsd = Math.round((150 + Math.random() * 750) * 1000);
        const newTrade: FollowedTradeRecord = {
          id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          entityId: entity.id,
          entityName: entity.name,
          entityType: entity.type,
          symbol: pick.symbol,
          coin: pick.coin,
          side,
          leverage,
          entryPrice: price,
          notionalUsd,
          unrealizedPnl: Math.round((Math.random() - 0.3) * 12000),
          note: side === 'LONG' ? '盘口买盘放量，顺势追多开单' : '关键阻力位受阻，开空对冲',
          openedAt: Date.now(),
        };
        set((state) => ({
          kolTrades: [newTrade, ...state.kolTrades].slice(0, 40),
        }));
      },
    }),
    {
      name: 'aiex-watchlist-v1',
      partialize: (state) => ({
        followed: state.followed,
        kolTrades: state.kolTrades,
      }),
    }
  )
);
