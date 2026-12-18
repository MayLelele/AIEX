import { createStore } from 'zustand';

export type DeskTarget = 'riskCenter' | 'positions' | 'chart';
export const deskNavigation = createStore<{ target?: DeskTarget }>(() => ({}));
export function openDesk(target: DeskTarget) {
  deskNavigation.setState({ target });
}
