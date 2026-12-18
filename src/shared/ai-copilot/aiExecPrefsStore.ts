import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AiTradePreference = 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE';
export type AiSizingMode = 'MARGIN' | 'NOTIONAL';

export interface AiExecPrefs {
  /** AI 交易偏好：稳健保守 / 均衡顺势 / 激进追击 */
  preference: AiTradePreference;
  /** 仓位计算模式：按保证金(USDT) 或 按开仓名义金额(USDT) */
  sizingMode: AiSizingMode;
  /** 单笔保证金 (USDT) */
  marginUsd: number;
  /** 单笔开仓名义金额 (USDT) */
  notionalUsd: number;
  /** 自定义杠杆 (1 - 20x) */
  leverage: number;
  /** AI 一键执行时是否跟进「我的关注」中的 KOL/聪明钱开仓 */
  followWatchlist: boolean;
}

const DEFAULT_PREFS: AiExecPrefs = {
  preference: 'BALANCED',
  sizingMode: 'MARGIN',
  marginUsd: 300,
  notionalUsd: 2400,
  leverage: 8,
  followWatchlist: true,
};

interface AiExecPrefsState {
  prefs: AiExecPrefs;
  updatePrefs: (patch: Partial<AiExecPrefs>) => void;
  resetPrefs: () => void;
}

export const useAiExecPrefsStore = create<AiExecPrefsState>()(
  persist(
    (set) => ({
      prefs: DEFAULT_PREFS,
      updatePrefs: (patch) =>
        set((s) => ({
          prefs: {
            ...s.prefs,
            ...patch,
          },
        })),
      resetPrefs: () => set({ prefs: DEFAULT_PREFS }),
    }),
    {
      name: 'ai-futures-exec-prefs-v1',
    }
  )
);
