import type { CandleBar } from '@/shared/binance/types';

export function aggregate(source: CandleBar[], minutes: number) {
  if (minutes === 1) return source;
  const bars: CandleBar[] = [];
  for (const bar of source) {
    const time = Math.floor(bar.time / (minutes * 60)) * minutes * 60;
    const last = bars.at(-1);
    if (last?.time === time) {
      last.high = Math.max(last.high, bar.high);
      last.low = Math.min(last.low, bar.low);
      last.close = bar.close;
      last.volume += bar.volume;
    } else {
      bars.push({ ...bar, time });
    }
  }
  if (bars[0]?.time < source[0]?.time) bars.shift();
  return bars;
}

function ema(values: number[], period: number) {
  let avg = values[0];
  return values.map(value => (avg += (value - avg) * 2 / (period + 1)));
}

export function indicators(bars: CandleBar[]) {
  const closes = bars.map(bar => bar.close);
  const fast = ema(closes, 12);
  const slow = ema(closes, 26);
  const dif = fast.map((value, i) => value - slow[i]);
  const dea = ema(dif, 9);
  const hist = dif.map((value, i) => 2 * (value - dea[i]));
  let gain = 0;
  let loss = 0;
  const rsi = closes.map((value, i) => {
    if (!i) return null;
    const delta = value - closes[i - 1];
    const period = Math.min(i, 14);
    gain += (Math.max(0, delta) - gain) / period;
    loss += (Math.max(0, -delta) - loss) / period;
    if (i < 14) return null;
    return gain + loss ? gain / (gain + loss) * 100 : 50;
  });
  return { fast, slow, dif, dea, hist, rsi };
}

export const timeLabel = (time: number) => new Date(time * 1000).toISOString().slice(11, 16);
const prices = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const price = (value: number) => Math.abs(value) < 1 ? value.toLocaleString('en-US', { maximumSignificantDigits: 6 }) : prices.format(value);
