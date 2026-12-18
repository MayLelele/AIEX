import { runWalkForwardOptimizer, type BacktestConfig } from './backtestEngine';
import type { HistoricalDataset } from './binanceHistory';

self.onmessage = ({ data }: MessageEvent<{ dataset: HistoricalDataset; config: BacktestConfig }>) => {
  const {
    dataset: { symbol, candles, fundingRates },
    config,
  } = data;
  self.postMessage(runWalkForwardOptimizer(symbol, candles, fundingRates, config));
};
