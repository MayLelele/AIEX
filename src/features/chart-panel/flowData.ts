import type { BinanceChartInterval } from '@/shared/binance/publicRest';

export type FlowId = 'oi' | 'funding' | 'cvd' | 'ratio' | 'liquidations';
export type Sample = { time: number; value: number };
export type AlignedSample = Sample & { long?: number; short?: number };

const seconds: Record<BinanceChartInterval, number> = {
  '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400,
};

// Open interest and position ratios have a minimum period of five minutes.
export function sourceFor(id: FlowId, symbol: string, interval: BinanceChartInterval) {
  const period = interval === '1m' ? '5m' : interval;
  const pair = encodeURIComponent(symbol);
  switch (id) {
    case 'funding':
      return '/fapi/v1/fundingRate?symbol=' + pair + '&limit=1000';
    case 'cvd':
      return '/fapi/v1/klines?symbol=' + pair + '&interval=' + interval + '&limit=250';
    case 'oi':
      return '/futures/data/openInterestHist?symbol=' + pair + '&period=' + period + '&limit=250';
    case 'ratio':
      return '/futures/data/topLongShortPositionRatio?symbol=' + pair + '&period=' + period + '&limit=250';
    case 'liquidations':
      return 'wss://fstream.binance.com/market/ws/' + pair.toLowerCase() + '@forceOrder';
  }
}

function read(raw: unknown) {
  return typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
}

export function parseFlow(id: Exclude<FlowId, 'liquidations'>, rows: unknown): Sample[] {
  if (!Array.isArray(rows)) throw new TypeError('Invalid derivative data');
  const points = new Map<number, number>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    let ms: number;
    let value: number;
    if (id === 'cvd') {
      ms = read(row[0]);
      const total = read(row[5]);
      const takerBuy = read(row[9]);
      if (takerBuy < 0 || total < takerBuy) continue;
      value = 2 * takerBuy - total;
    } else if (id === 'funding') {
      ms = read(row.fundingTime);
      value = read(row.fundingRate) * 100;
    } else {
      ms = read(row.timestamp);
      value = read(id === 'oi' ? row.sumOpenInterest : row.longShortRatio);
      if (value < 0) continue;
    }
    if (Number.isFinite(ms) && ms > 0 && Number.isFinite(value)) {
      points.set(Math.floor(ms / 1000), value);
    }
  }
  return Array.from(points, ([time, value]) => ({ time, value })).sort((a, b) => a.time - b.time);
}

// One snapshot per second at most. S is the liquidation order's side, not the position side.
export function parseForceOrder(message: string, symbol: string): Sample | undefined {
  try {
    const { e, o } = JSON.parse(message);
    if (e !== 'forceOrder' || o?.s !== symbol || !['BUY', 'SELL'].includes(o.S)) return;
    const time = read(o.T) / 1000;
    const average = read(o.ap);
    const filled = read(o.z);
    if (!Number.isFinite(time) || time <= 0 || average <= 0 || filled <= 0 || !Number.isFinite(average * filled)) return;
    return { time, value: (o.S === 'SELL' ? 1 : -1) * average * filled };
  } catch {
    return;
  }
}

export function alignFlow(id: FlowId, interval: BinanceChartInterval, times: readonly number[], samples: readonly Sample[]) {
  const output = new Map<number, AlignedSample>();
  const duration = seconds[interval];
  if (!times.length || !samples.length) return output;
  if (id === 'liquidations') {
    const allowed = new Set(times);
    for (const { time, value } of samples) {
      const start = Math.floor(time / duration) * duration;
      if (!allowed.has(start)) continue;
      const bucket = output.get(start);
      const long = (bucket?.long ?? 0) + Math.max(0, value);
      const short = (bucket?.short ?? 0) + Math.max(0, -value);
      output.set(start, { time: start, value: long - short, long, short });
    }
    return output;
  }

  let index = -1;
  let cvd = 0;
  for (const time of times) {
    // Historical candles represent completed intervals, including all settlements within them.
    while (index + 1 < samples.length && samples[index + 1].time < time + duration) index++;
    const point = samples[index];
    if (!point) continue;
    if (id === 'cvd') {
      if (point.time !== time) continue;
      cvd += point.value;
      output.set(time, { time, value: cvd });
    } else {
      // Carry one known funding period and 5m sub-samples, never fill an extended outage.
      const maxAge = id === 'funding' ? 8 * 3600 : Math.max(300, duration);
      if (time - point.time >= maxAge) continue;
      output.set(time, { time, value: point.value });
    }
  }
  return output;
}
