import { useCallback, useEffect, useState } from 'react';
import { fetchBinanceCandles, fetchBinancePublicJson } from '@/shared/binance/publicRest';

export const RESEARCH_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'HYPEUSDT'] as const;
export type ResearchSymbol = typeof RESEARCH_SYMBOLS[number];
export const RESEARCH_INTERVALS = ['15m', '1h', '4h', '1d'] as const;
export type ResearchInterval = typeof RESEARCH_INTERVALS[number];

interface MarketQuote {
  lastPrice: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  quoteVolume: number;
}

interface Sample {
  time: number;
  value: number;
}

function readNumber(value: string | number) {
  const number = Number(value);
  if (value === '' || value == null || !Number.isFinite(number)) throw new Error('Invalid market data');
  return number;
}

function newestFirst<T extends { time: number }>(values: T[]) {
  if (values.length === 0) throw new Error('Empty market data');
  return values.sort((a, b) => b.time - a.time);
}

async function readQuote(symbol: ResearchSymbol, signal: AbortSignal): Promise<MarketQuote> {
  const quote = await fetchBinancePublicJson<Record<keyof MarketQuote, string>>(
    `/fapi/v1/ticker/24hr?symbol=${symbol}`, signal,
  );
  return {
    lastPrice: readNumber(quote.lastPrice),
    priceChangePercent: readNumber(quote.priceChangePercent),
    highPrice: readNumber(quote.highPrice),
    lowPrice: readNumber(quote.lowPrice),
    quoteVolume: readNumber(quote.quoteVolume),
  };
}

async function readOpenInterest(symbol: ResearchSymbol, signal: AbortSignal): Promise<Sample[]> {
  const rows = await fetchBinancePublicJson<{ timestamp: number; sumOpenInterestValue: string }[]>(
    `/futures/data/openInterestHist?symbol=${symbol}&period=1h&limit=25`, signal,
  );
  return newestFirst(rows.map((row) => ({ time: readNumber(row.timestamp), value: readNumber(row.sumOpenInterestValue) })));
}

async function readAccountPositioning(symbol: ResearchSymbol, signal: AbortSignal) {
  const rows = await fetchBinancePublicJson<{ timestamp: number; longAccount: string; shortAccount: string }[]>(
    `/futures/data/globalLongShortAccountRatio?symbol=${symbol}&period=5m&limit=1`, signal,
  );
  const row = rows[0];
  if (!row) throw new Error('Empty positioning data');
  const long = readNumber(row.longAccount);
  const short = readNumber(row.shortAccount);
  if (long < 0 || short < 0 || long + short <= 0) throw new Error('Invalid positioning data');
  return { time: readNumber(row.timestamp), long, short };
}

async function readFundingHistory(symbol: ResearchSymbol, signal: AbortSignal) {
  const rows = await fetchBinancePublicJson<{ fundingTime: number; fundingRate: string }[]>(
    `/fapi/v1/fundingRate?symbol=${symbol}&limit=8`, signal,
  );
  return newestFirst(rows.map((row) => ({ time: readNumber(row.fundingTime), value: readNumber(row.fundingRate) })));
}

export interface ResearchResource<T> {
  data?: T;
  updatedAt?: number;
  failed?: boolean;
}

const REFRESH_MS = 60_000;

function useResearchResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>, refresh: number) {
  const [results, setResults] = useState<Record<string, ResearchResource<T>>>({});

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;
    const run = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) {
          const updatedAt = Date.now();
          setResults((current) => ({ ...current, [key]: { data, updatedAt } }));
        }
      } catch {
        if (!controller.signal.aborted) {
          setResults((current) => ({ ...current, [key]: { ...current[key], failed: true } }));
        }
      } finally {
        inFlight = false;
      }
    };

    void run();
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void run();
    }, REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(poll);
    };
  }, [key, load, refresh]);

  return results[key] ?? {};
}

async function readQuotes(signal: AbortSignal) {
  const entries = await Promise.all(RESEARCH_SYMBOLS.map(async (pair) => {
    const data = await readQuote(pair, signal).catch(() => undefined);
    return { pair, data };
  }));
  if (entries.every(({ data }) => !data)) throw new Error('Market quotes unavailable');
  return entries;
}

const INTERVAL_SECONDS: Record<ResearchInterval, number> = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

export function useMarketResearch(symbol: ResearchSymbol, interval: ResearchInterval, refresh: number) {
  const loadCandles = useCallback(async (signal: AbortSignal) => {
    const bars = await fetchBinanceCandles(symbol, interval, 121, signal);
    const now = Date.now() / 1000;
    return bars.filter((bar) => bar.time + INTERVAL_SECONDS[interval] <= now).slice(-120);
  }, [symbol, interval]);
  const loadInterest = useCallback((signal: AbortSignal) => readOpenInterest(symbol, signal), [symbol]);
  const loadPositioning = useCallback((signal: AbortSignal) => readAccountPositioning(symbol, signal), [symbol]);
  const loadFunding = useCallback((signal: AbortSignal) => readFundingHistory(symbol, signal), [symbol]);
  const quotes = useResearchResource('quotes', readQuotes, refresh);
  const candles = useResearchResource(`${symbol}:${interval}`, loadCandles, refresh);
  const interest = useResearchResource(symbol, loadInterest, refresh);
  const positioning = useResearchResource(symbol, loadPositioning, refresh);
  const funding = useResearchResource(symbol, loadFunding, refresh);
  return { quotes, candles, interest, positioning, funding };
}
