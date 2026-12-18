import type { Sample } from './flowData';

export const retention = 14 * 86400;
const store = 'events';
let database: Promise<IDBDatabase> | undefined;
function openCache() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('chart-liquidations-v1', 1);
    request.onupgradeneeded = () => {
      const events = request.result.createObjectStore(store, { keyPath: ['symbol', 'time', 'side'] });
      events.createIndex('time', 'time');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

export async function loadEvents(symbol: string): Promise<Sample[]> {
  const db = await openCache();
  const cutoff = Date.now() / 1000 - retention;
  return new Promise((resolve, reject) => {
    const events = db.transaction(store, 'readwrite').objectStore(store);
    const expired = events.index('time').openKeyCursor(IDBKeyRange.upperBound(cutoff, true));
    expired.onsuccess = () => {
      const cursor = expired.result;
      if (!cursor) return;
      events.delete(cursor.primaryKey);
      cursor.continue();
    };
    const rows = events.getAll(IDBKeyRange.bound([symbol, cutoff], [symbol, Infinity]));
    rows.onsuccess = () => resolve(rows.result.map(({ time, value }) => ({ time, value })));
    rows.onerror = () => reject(rows.error);
  });
}

export async function saveEvents(symbol: string, samples: readonly Sample[]) {
  if (!samples.length) return;
  const db = await openCache();
  const tx = db.transaction(store, 'readwrite');
  const events = tx.objectStore(store);
  for (const { time, value } of samples) events.put({ symbol, time, value, side: Math.sign(value) });
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

// The two feeds may round the same notional differently. Match on execution ms and direction.
export function mergeEvents(old: readonly Sample[], incoming: readonly Sample[], now = Date.now()) {
  const unique = new Map<string, Sample>();
  for (const sample of [...old, ...incoming]) {
    const { time, value } = sample;
    if (
      !Number.isFinite(time) ||
      !Number.isFinite(value) ||
      !value ||
      time < now / 1000 - retention ||
      time > now / 1000 + 60
    )
      continue;
    unique.set(Math.round(time * 1000) + ':' + Math.sign(value), sample);
  }
  return [...unique.values()].sort((a, b) => a.time - b.time);
}

export function parseRecent(payload: unknown, symbol: string): Sample[] {
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('ok' in payload) ||
    payload.ok !== true ||
    !('data' in payload) ||
    !Array.isArray(payload.data)
  )
    return [];
  return payload.data.flatMap((row) => {
    if (
      row?.exchange !== 'Binance' ||
      row.symbol !== symbol ||
      !['LONG', 'SHORT'].includes(row.side) ||
      !Number.isSafeInteger(row.time) ||
      !Number.isFinite(row.usd) ||
      row.usd <= 0
    )
      return [];
    return [{ time: row.time / 1000, value: row.side === 'LONG' ? row.usd : -row.usd }];
  });
}

// Shared across symbols and rapid timeframe changes. No account data is sent.
let latest: { at: number; request: Promise<unknown> } | undefined;
export async function recentEvents(symbol: string) {
  if (!latest || Date.now() - latest.at > 30000) {
    latest = {
      at: Date.now(),
      request: fetch('https://liquidation.lol/api/feed?exchange=Binance', {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(10000),
      })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null),
    };
  }
  return parseRecent(await latest.request, symbol);
}
