import { create } from 'zustand';
import type { CandleBar } from '@/shared/binance/types';

export type ChartStreamChunk = { content: string; reasoning?: string };
export type ChartPosition = { entry: number; stop: number; target: number };
export type ChartMark = number | ChartPosition;
export type ChartSnapshot = {
  workspaceId: string;
  symbol: string;
  period: string;
  interval: string;
  lastPrice: number;
  barTime: number; // Unix seconds
  capturedAt: number; // Unix milliseconds
  replay: boolean;
  status: string;
  analyze: boolean;
  source: 'local' | 'model';
  last20: readonly CandleBar[];
  support?: number;
  resistance?: number;
  oiChangePct?: number;
  cvdDelta?: number;
  drawn?: ('support' | 'resistance' | 'longPos' | 'shortPos')[];
  position?: ChartPosition;
  receipt?: string;
  fallback?: boolean;
};

// Only the active crypto workspace registers a chart target. No trading callbacks here.
export const useChartBridge = create<{
  run?: (
    question: string,
    signal: AbortSignal,
    onChunk?: (chunk: ChartStreamChunk) => void,
    onSnapshot?: (snapshot: ChartSnapshot) => void,
  ) => Promise<string | undefined>;
  mark?: (snapshot: ChartSnapshot, mark: ChartMark) => boolean;
  check?: (snapshot: ChartSnapshot) => number | undefined;
  openAssistant?: () => void;
}>(() => ({}));
