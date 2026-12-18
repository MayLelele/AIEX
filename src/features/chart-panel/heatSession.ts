import { useMarketStore } from '@/shared/binance/marketStore';
import { fetchBinancePublicJson } from '@/shared/binance/publicRest';
import { parseAggregate } from '@/shared/binance/tradeSequence';
import type { MarketTrade } from '@/shared/binance/types';
import { durations, type Sample } from './heatModel';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';

export type SampleKind = 'depth' | 'footprint';
type Book = { T?: number; E?: number; bids: [string, string][]; asks: [string, string][] };
type Listener = (samples: Sample[], stale: boolean) => void;
const rooms = new Map<string, ReturnType<typeof collect>>();

function collect(symbol: string, kind: SampleKind) {
  const books: Sample[][] = [];
  const trades = new Map<string, Sample>();
  const listeners = new Set<() => void>();
  const controller = new AbortController();
  let failed = false, dirty = false, pending = false;
  function add(trade: MarketTrade) {
    if (trades.has(trade.id)) return;
    trades.set(trade.id, {
      time: Math.floor(trade.time / 1000), price: trade.price,
      buy: trade.isBuyerMaker ? 0 : trade.qty, sell: trade.isBuyerMaker ? trade.qty : 0,
    });
    failed = false;
    dirty = true;
  }
  function emit() {
    if (!dirty) return;
    dirty = false;
    while (trades.size > 12000) trades.delete(trades.keys().next().value!);
    for (const listener of listeners) listener();
  }
  async function poll() {
    if (document.hidden || pending || controller.signal.aborted) return;
    pending = true;
    try {
      if (kind === 'depth') {
        const result = await fetchBinancePublicJson<Book>('/fapi/v1/depth?symbol='+symbol+'&limit=100', controller.signal);
        const time = Math.floor(Number(result.T ?? result.E) / 1000);
        if (!Number.isFinite(time) || !time) throw new Error('No exchange timestamp');
        const rows = [
          ...result.bids.map(([p,q]) => ({ time, price: +p, buy: +q, sell: 0 })),
          ...result.asks.map(([p,q]) => ({ time, price: +p, sell: +q, buy: 0 })),
        ].filter(s => s.price > 0 && s.buy+s.sell > 0);
        if (!rows.length) throw new Error('No book');
        books.push(rows);
        if (books.length > 240) books.shift();
      } else {
        const result = await fetchBinancePublicJson<Record<string, unknown>[]>(
          '/fapi/v1/aggTrades?symbol='+symbol+'&limit=500', controller.signal,
        );
        if (!Array.isArray(result) || !result.length) throw new Error('No trades');
        for (const row of result) {
          const trade = parseAggregate(row);
          if (trade) add(trade);
        }
      }
      failed = false;
    } catch { failed = true; }
    pending = false;
    dirty = true;
    if (!controller.signal.aborted) emit();
  }

  const stop = kind === 'footprint' && useMarketStore.subscribe((state, previous) => {
    if (state.activeSymbol === symbol && state.recentTrades !== previous.recentTrades) {
      state.recentTrades.forEach(add);
    }
  });
  const flush = kind === 'footprint' ? window.setInterval(emit, 600) : undefined;
  const timer = window.setInterval(poll, 15000);
  void poll();
  return {
    listeners,
    stale: () => failed,
    samples(interval: BinanceChartInterval) {
      if (kind === 'footprint') return Array.from(trades.values());
      // Keep the last snapshot in each candle. Summing snapshots would count
      // standing limit orders repeatedly and exaggerate liquidity.
      const selected = new Map<number, Sample[]>();
      for (const rows of books) selected.set(Math.floor(rows[0].time / durations[interval]), rows);
      return [...selected.values()].flat();
    },
    dispose() {
      controller.abort();
      if (stop) stop();
      clearInterval(flush);
      clearInterval(timer);
    },
  };
}

// All simultaneous chart panes share one sampler per contract and layer.
export function watchSamples(symbol: string, interval: BinanceChartInterval, kind: SampleKind, onData: Listener) {
  const key = symbol + ':' + kind;
  const room = rooms.get(key) ?? collect(symbol, kind);
  rooms.set(key, room);
  const deliver = () => onData(room.samples(interval), room.stale());
  room.listeners.add(deliver);
  deliver();
  return () => {
    room.listeners.delete(deliver);
    if (!room.listeners.size) {
      room.dispose();
      rooms.delete(key);
    }
  };
}
