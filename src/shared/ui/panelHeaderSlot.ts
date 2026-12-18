import { createContext } from 'react';

/** Docked panels can portal their controls into the active tab strip. */
export const PanelHeaderSlot = createContext<HTMLElement | null>(null);
