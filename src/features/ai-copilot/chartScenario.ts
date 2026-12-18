import { priceDigits } from '@/shared/binance/contracts';
import type { ChartPosition, ChartSnapshot } from '@/shared/layout/chartBridge';

export type ChartScenario = {
  position: ChartPosition;
  long: boolean;
  riskReward: number;
  // A chart drawing already has its own three anchors. Only range scenarios have a retest band.
  pivot?: number;
};

function scenario(position: ChartPosition, pivot?: number): ChartScenario | undefined {
  const { entry, stop, target } = position;
  if (![entry, stop, target].every((p) => Number.isFinite(p) && p > 0)) return;
  const long = target > entry;
  const risk = long ? entry - stop : stop - entry;
  const reward = Math.abs(target - entry);
  if (risk <= 0 || reward <= 0 || !Number.isFinite(reward / risk)) return;
  return { position, long, riskReward: reward / risk, pivot };
}

/** Reuse the chart's levels, never parse prices from model text or read the trading account. */
export function chartScenarios(s: ChartSnapshot): ChartScenario[] {
  if (s.position) {
    const drawn = scenario(s.position);
    return drawn ? [drawn] : [];
  }
  const { support, resistance, lastPrice, last20 } = s;
  if (!s.analyze && !(s.drawn?.includes('support') && s.drawn.includes('resistance'))) return [];
  if (!support || !resistance || !(support < lastPrice && lastPrice < resistance) || last20.length < 10) return [];
  if (last20.some((b) => !(b.low > 0 && b.high >= b.low && Number.isFinite(b.high)))) return [];

  const digits = priceDigits(s.symbol, lastPrice);
  const round = (price: number) => Number(price.toFixed(digits));
  const halfRange = last20.reduce((sum, b) => sum + (b.high - b.low), 0) / (2 * last20.length);
  const lower = round(support);
  const upper = round(resistance);
  const longEntry = round(lower + halfRange);
  const shortEntry = round(upper - halfRange);
  // If the two bands overlap, or collapse to one displayed tick, the comparison is meaningless.
  if (lower >= longEntry || longEntry >= shortEntry || shortEntry >= upper) return [];
  const long = scenario({ entry: longEntry, stop: round(lower - halfRange), target: upper }, lower);
  const short = scenario({ entry: shortEntry, stop: round(upper + halfRange), target: lower }, upper);
  return (lastPrice - lower <= upper - lastPrice ? [long, short] : [short, long]).filter(
    (item): item is ChartScenario => !!item,
  );
}

/** A single quote tells us where the price is, never which side it touched first. */
export function comparePrice(plan: ChartScenario, price: number) {
  const {
    position: { entry, target, stop },
    long,
  } = plan;
  const sign = long ? 1 : -1;
  const left = sign * (target - price);
  const risk = sign * (price - stop);
  if (left <= 0) return { state: 'target' } as const;
  if (risk <= 0) return { state: 'invalid' } as const;
  const state =
    plan.pivot === undefined
      ? 'drawing'
      : sign * (price - entry) > 0
        ? 'waiting'
        : sign * (price - plan.pivot) < 0
          ? 'outside'
          : 'testing';
  return { state, ratio: left / risk } as const;
}

export function ratioLabel(value: number) {
  return value < 0.01 ? '<0.01' : value.toFixed(2);
}

/** Count bars, not independent retests. The last live bar can still change. */
export function bandHistory(s: ChartSnapshot, plan: ChartScenario) {
  if (plan.pivot === undefined) return;
  const entry = plan.position.entry;
  const low = Math.min(entry, plan.pivot);
  const high = Math.max(entry, plan.pivot);
  const closed = s.replay ? s.last20 : s.last20.slice(0, -1);
  const touches = closed.filter((bar) => bar.high >= low && bar.low <= high);
  const returns = touches.filter((bar) => (plan.long ? bar.close > high : bar.close < low));
  return { low, high, count: closed.length, touches: touches.length, returns: returns.length };
}
