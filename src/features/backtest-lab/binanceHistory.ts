import type { CandleBar, SymbolCode } from '@/shared/binance/types';

export type BacktestInterval = '15m' | '1h' | '4h';
export interface HistoricalFundingPoint {
  fundingTime: number;
  fundingRate: number;
  markPrice?: number;
}
export interface HistoricalDataset {
  symbol: SymbolCode;
  interval: BacktestInterval;
  candles: CandleBar[];
  fundingRates: HistoricalFundingPoint[];
}

export const WARMUP = 200;
export const INTERVAL_MS = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000 };
export const closedBoundary = (interval: BacktestInterval) =>
  Math.floor(Date.now() / INTERVAL_MS[interval]) * INTERVAL_MS[interval];

async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  for (const base of ['/binance-fapi', 'https://fapi.binance.com']) {
    try {
      const response = await fetch(base + path, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('数据格式异常');
      return data as T;
    } catch (error) {
      signal.throwIfAborted();
      if (base !== '/binance-fapi') throw error;
    }
  }
  throw new Error('行情源暂不可用');
}

export async function fetchBinanceHistoricalDataset(
  symbol: SymbolCode,
  interval: BacktestInterval,
  days: number,
  onProgress: (pct: number, label: string) => void,
  signal: AbortSignal,
  end = closedBoundary(interval)
): Promise<HistoricalDataset> {
  const step = INTERVAL_MS[interval];
  const count = (days * 86400000) / step + WARMUP;
  const start = end - count * step;
  const pages = Math.ceil(count / 1000);
  const candles: CandleBar[] = [];
  let next = 0;
  let done = 0;
  async function readPages() {
    while (next < pages) {
      const offset = next++ * 1000;
      const from = start + offset * step;
      const limit = Math.min(count - offset, 1000);
      const to = from + limit * step - 1;
      const rows = await request<(string | number)[][]>(
        `/fapi/v1/klines?symbol=${symbol}&interval=${interval}&startTime=${from}&endTime=${to}&limit=${limit}`,
        signal
      );
      if (rows.length !== limit) throw new Error('历史 K 线数量不足，请重新加载');
      rows.forEach((row, i) => {
        const [time, open, high, low, close, volume] = row.slice(0, 6).map(Number);
        if (
          time !== from + i * step ||
          ![open, high, low, close, volume].every(Number.isFinite) ||
          low <= 0 ||
          high < Math.max(open, close) ||
          low > Math.min(open, close) ||
          volume < 0
        ) {
          throw new Error('历史 K 线存在缺口或异常值，请重新加载');
        }
        candles[offset + i] = { time: time / 1000, open, high, low, close, volume };
      });
      onProgress(Math.round((++done / pages) * 90), done === pages ? '核对资金费率' : '加载历史行情');
    }
  }
  async function readFunding() {
    const rates: HistoricalFundingPoint[] = [];
    let cursor = start + WARMUP * step - 86400000;
    while (cursor < end) {
      const rows = await request<{ fundingTime: number; fundingRate: string; markPrice?: string }[]>(
        `/fapi/v1/fundingRate?symbol=${symbol}&startTime=${cursor}&endTime=${end - 1}&limit=1000`,
        signal
      );
      for (const row of rows) {
        const fundingTime = Number(row.fundingTime);
        if (
          !Number.isFinite(fundingTime) ||
          fundingTime < cursor ||
          fundingTime >= end ||
          !row.fundingRate ||
          !Number.isFinite(Number(row.fundingRate))
        )
          return [];
        rates.push({
          fundingTime,
          fundingRate: Number(row.fundingRate),
          markPrice: Number(row.markPrice) || undefined,
        });
        cursor = fundingTime + 1;
      }
      if (rows.length < 1000) break;
    }
    const maxGap = 9 * 3600000;
    if (
      !rates.length ||
      rates[0].fundingTime > start + WARMUP * step ||
      end - rates[rates.length - 1].fundingTime > maxGap ||
      rates.some((r, i) => i > 0 && r.fundingTime - rates[i - 1].fundingTime > maxGap)
    )
      return [];
    return rates;
  }
  const [fundingRates] = await Promise.all([
    readFunding().catch(() => []),
    ...Array.from({ length: Math.min(3, pages) }, readPages),
  ]);
  signal.throwIfAborted();
  return { symbol, interval, candles, fundingRates };
}
