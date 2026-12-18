import { fetchBinancePublicJson } from './publicRest';
import type { MarketTrade } from './types';

export type TradeSync = 'ready' | 'syncing' | 'gap';
export type TradeCursor = { id: number; time: number };
const PAGE_SIZE = 1000;
const MAX_BUFFER = 20 * PAGE_SIZE;

export function parseAggregate(data: Record<string, unknown>): MarketTrade | undefined {
  const id = Number(data.a);
  const price = Number(data.p);
  const qty = Number(data.q);
  const time = Number(data.T);
  if (!Number.isSafeInteger(id) || id < 0 || !Number.isFinite(price) || price <= 0 ||
      !Number.isFinite(qty) || qty <= 0 || !Number.isSafeInteger(time) || time <= 0) return;
  return { id: String(id), price, qty, time, isBuyerMaker: Boolean(data.m) };
}

// One sequencer per symbol. REST pages may overlap late socket messages. Hold the
// rebound until we can publish the entire missing range in aggregate-ID order.
export function createTradeSequence(
  symbol: string,
  initial: TradeCursor | undefined,
  deliver: (trades: MarketTrade[]) => void,
  status: (state: TradeSync) => void,
) {
  let cursor = initial;
  let request: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let disposed = false;
  let incomplete = false;
  const pending = new Map<number, MarketTrade>();
  let next = 0;
  let highest = 0;

  function commit(rows: MarketTrade[]) {
    const last = rows[rows.length - 1];
    deliver(rows);
    cursor = { id: Number(last.id), time: last.time };
  }

  function cancel() {
    request?.abort();
    request = undefined;
    clearTimeout(retry);
    retry = undefined;
  }

  function flush(gap: boolean) {
    cancel();
    // If recovery is exhausted, continue live protection with a visible warning.
    // Never substitute historical candle extrema for missing trades.
    incomplete ||= gap;
    failures = 0;
    const rows = [...pending.values()].sort((a,b) => Number(a.id) - Number(b.id));
    pending.clear();
    commit(rows);
    status(incomplete ? 'gap' : 'ready');
  }

  function drain() {
    while (pending.has(next)) next++;
    if (next > highest) flush(false);
    else if (!request && !retry) void recover(next);
  }

  async function recover(fromId: number) {
    const controller = new AbortController();
    request = controller;
    let limit = Math.min(PAGE_SIZE, highest - fromId);
    for (let i = 1; i < limit; i++) if (pending.has(fromId + i)) { limit = i; break; }
    try {
      const rows = await fetchBinancePublicJson<Record<string, unknown>[]>(
        `/fapi/v1/aggTrades?symbol=${symbol}&fromId=${fromId}&limit=${limit}`,
        AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
      );
      if (controller.signal.aborted) return;
      if (!Array.isArray(rows)) throw new Error('Invalid aggregate trades');
      for (const data of rows) {
        const trade = data && parseAggregate(data);
        if (trade && Number(trade.id) >= fromId && Number(trade.id) < fromId + limit) {
          pending.set(Number(trade.id), trade);
        }
      }
      if (!pending.has(fromId)) throw new Error('Missing aggregate trade');
    } catch {
      if (controller.signal.aborted) return;
      request = undefined;
      if (++failures >= 3) return flush(true);
      retry = setTimeout(() => { retry = undefined; drain(); }, failures * 600);
      return;
    }
    failures = 0;
    request = undefined;
    drain();
  }

  function push(trade: MarketTrade) {
    const id = Number(trade.id);
    if (disposed || (cursor && id <= cursor.id)) return;
    if (!cursor || (id === cursor.id + 1 && !pending.size)) {
      commit([trade]);
      return;
    }
    if (!pending.size) {
      status('syncing');
      next = cursor.id + 1;
    }
    highest = Math.max(highest, id);
    pending.set(id, trade);
    if (highest - cursor.id > MAX_BUFFER) return flush(true);
    drain();
  }

  return {
    push,
    cursor: () => cursor,
    dispose() { disposed = true; cancel(); pending.clear(); },
  };
}
