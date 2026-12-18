import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const markNames = { entry: '持仓均价', breakEven: '保本价', profit: '止盈线', loss: '止损线' };
export type Mark = keyof typeof markNames;
export type MarkSettings = Record<Mark, boolean>;
export const defaults: MarkSettings = { entry: true, breakEven: true, profit: true, loss: true };
export const useMarkSettings = create<{ lines: MarkSettings; toggle: (key: Mark) => void }>()(
  persist(
    (set) => ({
      lines: defaults,
      toggle: (key) => set(({ lines }) => ({ lines: { ...lines, [key]: !lines[key] } })),
    }),
    { name: 'chart-position-lines-v1' },
  ),
);
