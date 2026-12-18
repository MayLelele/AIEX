import { useEffect, useState } from 'react';
import { SPOT_ASSETS, STOCK_ASSETS, type ChartAsset } from './chartAssets';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { cn } from '@/shared/lib/cn';
import { quotePrice } from './quotePrice';

type Snapshot = {
  lastPrice: number;
  high24h: number;
  low24h: number;
  priceChangePercent: number;
  volume24hUsd: number;
  time: number;
};
type Quotes = Record<string, Snapshot>;
const spotSymbols = SPOT_ASSETS.map((a) => a.id.slice(5));
async function spotQuotes(signal: AbortSignal) {
  const r = await fetch(
    '/binance-spot/api/v3/ticker/24hr?symbols=' + encodeURIComponent(JSON.stringify(spotSymbols)),
    { signal, cache: 'no-store' },
  );
  if (!r.ok) throw Error();
  const rows: Array<Record<string, string>> = await r.json();
  const quotes: Quotes = {};
  for (const row of rows) {
    if (!spotSymbols.includes(row.symbol) || !(+row.lastPrice > 0)) continue;
    quotes['SPOT:' + row.symbol] = {
      lastPrice: +row.lastPrice,
      high24h: +row.highPrice,
      low24h: +row.lowPrice,
      priceChangePercent: +row.priceChangePercent,
      volume24hUsd: +row.quoteVolume,
      time: Math.min(Date.now(), Number(row.closeTime)),
    };
  }
  return quotes;
}
async function stockQuotes(signal: AbortSignal, publish: (next: Quotes) => void) {
  const quotes: Quotes = {};
  await Promise.allSettled(
    STOCK_ASSETS.map(async ({ id }) => {
      const response = await fetch('/proxy-macro-futures/' + id + '?range=1d&interval=1d', { signal });
      const meta = (await response.json()).chart.result[0].meta;
      if (meta.symbol !== id || !(meta.regularMarketPrice > 0)) return;
      const lastPrice = meta.regularMarketPrice;
      quotes[id] = {
        lastPrice,
        high24h: meta.regularMarketDayHigh,
        low24h: meta.regularMarketDayLow,
        priceChangePercent: (lastPrice / meta.chartPreviousClose - 1) * 100,
        volume24hUsd: meta.regularMarketVolume,
        time: meta.regularMarketTime * 1000,
      };
      if (!signal.aborted) publish({ ...quotes });
    }),
  );
  return quotes;
}
export function useSnapshots(kind: 'stock' | 'spot', enabled: boolean) {
  const [quotes, set] = useState<Quotes>({});
  const [pending, setPending] = useState(true);
  useEffect(() => {
    if (!enabled) {
      set({});
      setPending(true);
      return;
    }
    const controller = new AbortController();
    let timer: number;
    async function load() {
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(kind === 'stock' ? 25000 : 10000),
      ]);
      const next = await (kind === 'spot' ? spotQuotes(signal) : stockQuotes(signal, partial => set(prev => ({...prev,...partial})))).catch(() => ({}));
      if (controller.signal.aborted) return;
      set(next);
      setPending(false);
      timer = window.setTimeout(load, kind === 'spot' ? 5000 : 60000);
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [kind, enabled]);
  return { quotes, pending };
}
export function MarketSummary({ asset, q }: { asset: ChartAsset; q?: Snapshot }) {
  const stock = asset.category === 'stock';
  return (
    <div className="p-4 text-xs font-tabular">
      <div className="flex items-baseline gap-2">
        <strong className="text-base">{asset.label}</strong>
        {asset.nameZh}
        <span className="ml-auto text-muted-foreground">
          {stock ? asset.tvSymbol.split(':')[0] : '币安现货'}
        </span>
      </div>
      <div className="my-3 text-xl font-semibold">
        {quotePrice(asset.id, q?.lastPrice)}{' '}
        <span className="text-xs text-muted-foreground">{stock ? 'USD' : 'USDT'}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 border-t border-border py-3">
        {[
          [stock ? '日高' : '24h 最高', q?.high24h],
          [stock ? '日低' : '24h 最低', q?.low24h],
        ].map(([label, n]) => (
          <div key={label}>
            <div className="mb-1 text-muted-foreground">{label}</div>
            {quotePrice(asset.id, n as number)}
          </div>
        ))}
      </div>
      <p className="text-muted-foreground">
        {stock ? 'Yahoo Finance · 行情可能延迟' : '现货行情 · 无杠杆'} ·{' '}
        {q?.time ? new Date(q.time).toLocaleString() : '报价暂不可用'}
      </p>
    </div>
  );
}
export function SpotPanel({
  asset,
  q,
  view,
}: {
  asset: ChartAsset;
  q?: Snapshot;
  view: 'trade' | 'holdings' | 'history';
}) {
  const spot = usePaperStore((s) => s.spot);
  const trade = usePaperStore((s) => s.tradeSpot);
  const [size, input] = useState('');
  const [message, set] = useState('');
  const symbol = asset.id.slice(5),
    coin = symbol.slice(0, -4);
  const held = spot.balances[symbol] ?? 0;
  const amount = Number(size) * (q?.lastPrice ?? 0);
  const fills = spot.fills.filter((f) => f.symbol === symbol);
  function submit(side: 'buy' | 'sell') {
    if (!q) return;
    const error = trade({ symbol, side, size: Number(size), price: q.lastPrice }, q.time);
    set(
      error ?? '模拟成交 · ' + (side === 'buy' ? '买入 ' : '卖出 ') + size + ' ' + coin + ' @ ' + q.lastPrice,
    );
    if (!error) input('');
  }
  return (
    <div className="space-y-3 p-3 text-xs font-tabular">
      <div className="flex justify-between font-semibold">
        <span>{asset.label} · 模拟现货</span>
        <span>{quotePrice(symbol, q?.lastPrice)}</span>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
        <span>可用 {spot.cash.toFixed(2)} USDT</span>
        <span>
          持有 {held} {coin}
        </span>
      </div>
      {view === 'trade' && (
        <>
          <label className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2.5">
            数量
            <input
              aria-label="现货数量"
              inputMode="decimal"
              placeholder="0.00"
              className="min-w-0 flex-1 bg-transparent text-right outline-none"
              value={size}
              onChange={(e) => {
                input(e.target.value);
                set('');
              }}
            />
            {coin}
          </label>
          <div className="text-muted-foreground">
            {q
              ? '市价估算 ' +
                (Number.isFinite(amount) && amount > 0 ? amount.toFixed(2) : '—') +
                ' USDT · 不计手续费'
              : '等待现货报价，暂不可交易'}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['buy', 'sell'] as const).map((side) => (
              <button
                key={side}
                disabled={!q || !(amount > 0)}
                onClick={() => submit(side)}
                className={cn(
                  'rounded-lg py-2 font-medium disabled:opacity-40',
                  side === 'buy' ? 'bg-buy/15 text-buy' : 'bg-sell/15 text-sell',
                )}
              >
                {side === 'buy' ? '市价买入' : '市价卖出'}
              </button>
            ))}
          </div>
          <p role="status">{message}</p>
        </>
      )}
      {view === 'holdings' &&
        Object.entries(spot.balances)
          .filter(([, n]) => n > 0)
          .map(([key, n]) => (
            <div className="flex justify-between" key={key}>
              <span>{key.slice(0, -4)}</span>
              {n}
            </div>
          ))}
      {view !== 'holdings' && (
        <>
          <h4 className="border-t border-border pt-3 text-muted-foreground">最近成交 · {coin}</h4>
          {!fills.length && '暂无现货成交'}
          {fills.slice(0, view === 'trade' ? 3 : 200).map((f) => (
            <div key={f.time} className="flex justify-between gap-1">
              <span>{new Date(f.time).toLocaleTimeString()}</span>
              <span className={f.side === 'buy' ? 'text-buy' : 'text-sell'}>
                {f.side === 'buy' ? '买入' : '卖出'} {f.size}
              </span>
              {f.price}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
