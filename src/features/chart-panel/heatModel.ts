import type { CandleBar } from '@/shared/binance/types';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';

export const durations: Record<BinanceChartInterval, number> = {
  '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400,
};

export interface HeatMap {
  step: number;
  first: number;
  columns: Uint8Array[];
  // Encoded as [first candle, exclusive end, row index, score].
  segments: [number, number, number, number][];
}

/**
 * Scenario model, not observed positions. Allocate candle volume evenly to
 * symmetric 10x / 20x / 50x / 100x moves. With no account or position data,
 * maintenance margin, cross-collateral, fees and early exits are unknown.
 * Scores are unitless and relative to the loaded window only.
 */
export function liquidationHeat(bars: readonly CandleBar[]): HeatMap | undefined {
  if (!bars.length) return;
  let low = Infinity, high = -Infinity;
  for (const bar of bars) {
    low = Math.min(low, bar.low);
    high = Math.max(high, bar.high);
  }
  if (!(low > 0 && Number.isFinite(high))) return;
  const step = Math.max((high - low) / 64, low * 0.00035);
  const first = Math.floor(low / step) - 14;
  const count = Math.ceil(high / step) + 15 - first;
  const longs = new Float64Array(count), shorts = new Float64Array(count);
  let peak = 0;
  const samples = bars.map(bar => {
    const weights = new Float64Array(count);
    for (let row = 0; row < count; row++) {
      const price = (first + row) * step;
      if (bar.low <= price) longs[row] = 0;
      if (bar.high >= price) shorts[row] = 0;
    }
    for (const leverage of [10, 20, 50, 100]) {
      const lower = Math.floor(bar.close * (1 - 1 / leverage) / step) - first;
      const upper = Math.ceil(bar.close * (1 + 1 / leverage) / step) - first;
      if (lower >= 0 && lower < count) longs[lower] += bar.volume / 8;
      if (upper >= 0 && upper < count) shorts[upper] += bar.volume / 8;
    }
    for (let row = 0; row < count; row++) {
      weights[row] = shorts[row] + longs[row];
      peak = Math.max(peak, weights[row]);
    }
    return weights;
  });
  if (!peak) return;
  const columns = samples.map(sample => Uint8Array.from(sample, weight =>
    Math.round(Math.sqrt(weight / peak) * 100)));
  // Horizontal runs are much cheaper than rendering a rectangle per tick.
  const segments: HeatMap['segments'] = [];
  for (let row = 0; row < count; row++) {
    let from = 0;
    for (let i = 1; i <= columns.length; i++) {
      const score = columns[from][row];
      if (score !== columns[i]?.[row]) {
        if (score > 0) segments.push([from, i, row, score]);
        from = i;
      }
    }
  }
  return { first, step, columns, segments };
}

// Estimate the distribution within each candle, conserving total base volume.
export function volumeProfile(bars: readonly CandleBar[], bins = 48) {
  if (!bars.length || bins < 1) return;
  const low = Math.min(...bars.map(b => b.low));
  const high = Math.max(...bars.map(b => b.high));
  const step = (high - low) / bins;
  if (step <= 0) return;
  const volumes = new Float64Array(bins);
  const at = (price: number) => Math.min(bins - 1, Math.floor((price - low) / step));
  for (const bar of bars) {
    if (bar.high === bar.low) {
      volumes[at(bar.high)] += bar.volume;
      continue;
    }
    for (let i = at(bar.low); i <= at(bar.high); i++) {
      const overlap = Math.min(bar.high, low + (i+1)*step) - Math.max(bar.low, low + i*step);
      volumes[i] += Math.max(0, overlap) / (bar.high - bar.low) * bar.volume;
    }
  }
  const peak = Math.max(...volumes);
  if (peak) return { low, step, volumes, peak };
}

export type Sample = { time: number; price: number; buy: number; sell: number };
export type Bucket = { price: number; buy: number; sell: number };

// Assign only to observed candles, leaving gaps unfilled. Order book snapshots
// are sampled once per candle. AggTrades in the same price bin are additive.
export function bucketSamples(samples: Iterable<Sample>, step: number, interval: BinanceChartInterval) {
  const columns = new Map<number, Map<number, Bucket>>();
  if (!(step > 0)) return columns;
  const period = durations[interval];
  for (const sample of samples) {
    const time = Math.floor(sample.time / period) * period;
    const index = Math.round(sample.price / step);
    const column = columns.get(time) ?? new Map<number, Bucket>();
    const bucket = column.get(index) ?? { price: index * step, buy: 0, sell: 0 };
    bucket.buy += sample.buy;
    bucket.sell += sample.sell;
    column.set(index, bucket);
    columns.set(time, column);
  }
  return columns;
}
