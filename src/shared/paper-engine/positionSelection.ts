import { create } from 'zustand';
import type { Position } from './paperStore';

type Selection = Pick<Position, 'id' | 'symbol'>;

export const usePositionSelection = create<{
  selected: Selection | null;
  entryFillId?: string;
  selectEntry: (id: string) => void;
  select: (position: Selection) => void;
}>((set) => ({
  selected: null,
  selectEntry: (entryFillId) => set({ entryFillId, selected: null }),
  select: ({ id, symbol }) => set({ entryFillId: undefined, selected: { id, symbol } }),
}));
