import type { CandleBar } from '@/shared/binance/types';

const day = 86400;
export function summarize(bars: CandleBar[]) {
  const latest = bars.at(-1);
  if (!latest) return;
  const date = new Date(latest.time * 1000);
  const year = date.getUTCFullYear();
  const closed = bars.slice(0, -1);
  const byTime = new Map(bars.map(b => [b.time, b]));
  const past = (months: number) => {
    const month = date.getUTCMonth() - months;
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Date.UTC(year, month, Math.min(last, date.getUTCDate())) / 1000;
  };
  const bases = [
    ['1W', latest.time - 7 * day], ['1M', past(1)], ['3M', past(3)],
    ['6M', past(6)], ['YTD', Date.UTC(year, 0, 1) / 1000], ['1Y', past(12)],
  ] as const;
  const performance = bases.map(([name, time]) => ({ name, base: byTime.get(time)?.open }));
  const annual = bars.slice(-364);
  const avg = (n: number, field: 'volume' | 'close') => closed.length >= n
    ? closed.slice(-n).reduce((sum,b) => sum + b[field], 0) / n : undefined;
  const signals = [5, 10, 20, 50, 100].map(n => ({ n, value: avg(n, 'close') }));
  const lines = [year, year-1, year-2].flatMap(y => {
    const start = Date.UTC(y,0,1)/1000;
    const base = byTime.get(start)?.open;
    if (!base) return [];
    const points = bars.filter(b => b.time >= start && b.time < Date.UTC(y+1,0,1)/1000)
      .map(b => ({ x: (b.time-start)/day, y: (b.close/base-1)*100 }));
    return [{ year: y, points }];
  });
  return { latest, recent: bars.slice(-30).map(bar => bar.close), performance, signals, lines, average: avg(30,'volume'),
    low: annual.length === 364 ? Math.min(...annual.map(b => b.low)) : undefined,
    high: annual.length === 364 ? Math.max(...annual.map(b => b.high)) : undefined };
}
