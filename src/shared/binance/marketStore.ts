import { defaults, readContracts } from './contracts';
import { create } from 'zustand';
import type {
  CandleBar,
  FeedConnectionStatus,
  MarketTrade,
  OrderbookLevel,
  SymbolCode,
  SymbolTicker,
} from './types';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { fetchBinancePublicJson, restDelay } from './publicRest';
import { applyCandleTrades, refreshCandles, setFeedConnected, setTradeSync, subscribeCandles, watchCandleSymbols } from './candleFeed';
import { createTradeSequence, parseAggregate, type TradeCursor } from './tradeSequence';

interface MarketState {
  contracts: string[];
  activeSymbol: SymbolCode;
  status: FeedConnectionStatus;
  reconnectNonce: number;
  tickers: Record<SymbolCode, SymbolTicker>;
  candles: CandleBar[];
  /** 每次全量载入币安历史 K 线快照时递增，通知图表执行全量 setData */
  candlesVersion: number;
  bids: OrderbookLevel[];
  asks: OrderbookLevel[];
  recentTrades: MarketTrade[];

  setActiveSymbol: (symbol: SymbolCode) => void;
  triggerReconnect: () => void;
}

const ALL_SYMBOLS: SymbolCode[] = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];

function isUsdtContract(symbol: string): symbol is SymbolCode {
  return symbol.endsWith("USDT");
}

function createEmptyTicker(symbol: SymbolCode): SymbolTicker {
  return {
    symbol,
    lastPrice: Number.NaN,
    markPrice: Number.NaN,
    priceChangePercent: 0,
    high24h: Number.NaN,
    low24h: Number.NaN,
    volume24hUsd: 0,
    fundingRate: 0,
  };
}

export const useMarketStore = create<MarketState>((set) => ({
  contracts: defaults,
  activeSymbol: 'BTCUSDT',
  status: 'connecting',
  reconnectNonce: 0,
  tickers: {
    BTCUSDT: createEmptyTicker('BTCUSDT'),
    ETHUSDT: createEmptyTicker('ETHUSDT'),
    SOLUSDT: createEmptyTicker('SOLUSDT'),
  },
  candles: [],
  candlesVersion: 0,
  bids: [],
  asks: [],
  recentTrades: [],

  setActiveSymbol: (symbol) =>
    set((s) => s.activeSymbol === symbol ? s : {
      activeSymbol: symbol,
      tickers: s.tickers[symbol] ? s.tickers : { ...s.tickers, [symbol]: createEmptyTicker(symbol) },
      candles: [],
      candlesVersion: s.candlesVersion + 1,
      bids: [],
      asks: [],
      recentTrades: [],
    }),

  triggerReconnect: () =>
    set((s) => ({
      status: 'connecting',
      reconnectNonce: s.reconnectNonce + 1,
    })),
}));

type Levels = Array<[string, string]>;
function depth(levels: Levels): OrderbookLevel[] {
  let total = 0;
  return levels.slice(0, 10).map(([p,q]) => {
    const qty = Number(q);
    total = +(total + qty).toFixed(3);
    return { price: Number(p), qty, total };
  });
}

async function loadQuote(symbol: SymbolCode, signal: AbortSignal) {
  const ticker = await fetchBinancePublicJson<Record<string, string>>(
    '/fapi/v1/ticker/24hr?symbol=' + symbol, signal);
  if (signal.aborted) return;
  useMarketStore.setState(({ tickers }) => {
    const prev = tickers[symbol];
    return { tickers: { ...tickers, [symbol]: {
      ...prev,
      lastPrice: Number.isFinite(prev.lastPrice) ? prev.lastPrice : Number(ticker.lastPrice),
      priceChangePercent: Number(ticker.priceChangePercent),
      high24h: Number(ticker.highPrice),
      low24h: Number(ticker.lowPrice),
      volume24hUsd: Number(ticker.quoteVolume),
    } } };
  });
}

async function loadDepth(symbol: SymbolCode, signal: AbortSignal) {
  const data = await fetchBinancePublicJson<{ bids: Levels; asks: Levels }>(
    '/fapi/v1/depth?symbol=' + symbol + '&limit=10', signal);
  if (signal.aborted || useMarketStore.getState().bids.length) return;
  useMarketStore.setState({ bids: depth(data.bids), asks: depth(data.asks) });
}

// Only the ordered stream may enter the engine. Never feed it candle extrema, mark
// prices or 24h snapshots. Recovered prices are not live quotes for new HUD orders.
function deliver(symbol: string, trades: MarketTrade[]) {
  if (isUsdtContract(symbol)) {
    const { onPriceTick } = usePaperStore.getState();
    for (const trade of trades) onPriceTick(symbol, trade.price, trade.time);
    const price = trades[trades.length - 1].price;
    useMarketStore.setState(({ tickers, recentTrades, activeSymbol }) => ({
      tickers: { ...tickers, [symbol]: { ...tickers[symbol], lastPrice: price } },
      recentTrades: symbol !== activeSymbol ? recentTrades
        : [...trades.slice(-24).reverse(), ...recentTrades].slice(0, 24),
    }));
  }
  applyCandleTrades(symbol, trades);
}

const CURSOR_KEY = 'ai-futures-aggregate-cursors-v1';

function savedCursor(symbol: SymbolCode): TradeCursor | undefined {
  // Chart history comes from klines. Only pending paper executions need replay on reload.
  const { positions, openOrders } = usePaperStore.getState();
  if (![...positions, ...openOrders].some(p => p.symbol === symbol)) return;
  try {
    const entry = JSON.parse(sessionStorage.getItem(CURSOR_KEY) ?? '{}')[symbol];
    if (Number.isSafeInteger(entry?.id) && entry.id > 0 && Number.isSafeInteger(entry.time)
        && entry.time > 0 && entry.time <= Date.now() + 60000) return entry;
  } catch { /* Session storage may be disabled. */ }
}

export function startMarketFeed(): () => void {
  let disposed = false;
  let market: WebSocket | undefined;
  let book: WebSocket | undefined;
  let marketRetry: ReturnType<typeof setTimeout> | undefined;
  let bookRetry: ReturnType<typeof setTimeout> | undefined;
  let marketActivity = 0;
  let bookActivity = 0;
  const lastTrades = new Map<SymbolCode, number>();
  let snapshot = new AbortController();
  let stopMinute: (() => void) | undefined;
  const sequences = new Map<string, ReturnType<typeof createTradeSequence>>();
  const syncing = new Set<string>();
  let extra = new Set<string>();
  let messageId = 0;

  function connectionStatus() {
    const live = market?.readyState === WebSocket.OPEN && !syncing.size;
    useMarketStore.setState({ status: live ? 'binance-live' : 'reconnecting' });
  }

  function subscribe(symbol: string) {
    const initial = isUsdtContract(symbol) ? savedCursor(symbol) : undefined;
    const seq = createTradeSequence(symbol, initial,
      trades => deliver(symbol, trades),
      state => {
        if (isUsdtContract(symbol)) {
          if (state === 'syncing') syncing.add(symbol);
          else syncing.delete(symbol);
          connectionStatus();
        }
        setTradeSync(symbol, state);
      });
    sequences.set(symbol, seq);
  }
  ALL_SYMBOLS.forEach(subscribe);

  function save() {
    const cursors = Object.fromEntries([...sequences.keys()].map(s => [s, sequences.get(s)?.cursor()]));
    try { sessionStorage.setItem(CURSOR_KEY, JSON.stringify(cursors)); } catch { /* in-memory only */ }
  }

  function change(symbol: string, method: 'SUBSCRIBE' | 'UNSUBSCRIBE') {
    if (market?.readyState === WebSocket.OPEN) {
      market.send(JSON.stringify({ method, params: [symbol.toLowerCase() + '@aggTrade', symbol.toLowerCase() + '@markPrice@1s'], id: ++messageId }));
    }
  }

  let watched = new Set<string>();
  function syncSubscriptions() {
    const { positions, openOrders } = usePaperStore.getState();
    const next = new Set([...watched, useMarketStore.getState().activeSymbol,
      ...positions.map(p => p.symbol), ...openOrders.map(o => o.symbol)]);
    ALL_SYMBOLS.forEach(s => next.delete(s));
    for (const s of extra) if (!next.has(s)) {
      change(s, 'UNSUBSCRIBE');
      sequences.get(s)?.dispose();
      sequences.delete(s);
      syncing.delete(s);
      lastTrades.delete(s);
      useMarketStore.setState(({ tickers }) => ({ tickers: { ...tickers, [s]: createEmptyTicker(s) } }));
      setTradeSync(s, 'ready');
    }
    for (const s of next) if (!extra.has(s)) {
      lastTrades.set(s, Date.now());
      if (!useMarketStore.getState().tickers[s]) {
        useMarketStore.setState(({ tickers }) => ({ tickers: { ...tickers, [s]: createEmptyTicker(s) } }));
      }
      subscribe(s);
      change(s, 'SUBSCRIBE');
    }
    extra = next;
  }
  const unwatch = watchCandleSymbols(symbols => {
    watched = symbols;
    syncSubscriptions();
  });
  const unpaper = usePaperStore.subscribe((state, prev) => {
    if (state.positions !== prev.positions || state.openOrders !== prev.openOrders) syncSubscriptions();
  });
  const catalog = new AbortController();
  let catalogRetry: ReturnType<typeof setTimeout>;
  function loadContracts() {
    clearTimeout(catalogRetry);
    void fetchBinancePublicJson<Parameters<typeof readContracts>[0]>('/fapi/v1/exchangeInfo', catalog.signal)
      .then(readContracts).then(contracts => {
        if (!disposed && contracts.length) useMarketStore.setState({ contracts });
      }).catch(() => {
        const delay = restDelay();
        if (!disposed && delay) catalogRetry = setTimeout(loadContracts, delay + 500);
      });
  }
  loadContracts();
  const refreshContracts = setInterval(loadContracts, 15 * 60_000);

  function receive(raw: string) {
    let packet: { stream?: string; data?: Record<string, unknown> };
    try { packet = JSON.parse(raw); } catch { return; }
    if (typeof packet?.stream !== 'string' || !packet.data) return;
    const [name, topic] = packet.stream.split('@');
    const symbol = name.toUpperCase();
    const data = packet.data;
    if (data.s && data.s !== symbol) return;
    if (topic === 'aggTrade') {
      const trade = parseAggregate(data);
      if (!trade) return;
      if (isUsdtContract(symbol)) lastTrades.set(symbol, Date.now());
      sequences.get(symbol)?.push(trade);
    } else if (topic === 'markPrice' && isUsdtContract(symbol)) {
      const markPrice = Number(data.p);
      const fundingRate = Number(data.r);
      if (!Number.isFinite(markPrice) || markPrice <= 0 || !Number.isFinite(fundingRate)) return;
      useMarketStore.setState(({ tickers }) => ({
        tickers: { ...tickers, [symbol]: { ...tickers[symbol], markPrice, fundingRate } },
      }));
    } else if (topic === 'depth10' && symbol === useMarketStore.getState().activeSymbol
        && Array.isArray(data.b) && Array.isArray(data.a)) {
      useMarketStore.setState({ bids: depth(data.b), asks: depth(data.a) });
    }
  }

  function close(ws?: WebSocket) {
    if (!ws) return;
    ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null;
    ws.close();
  }

  function connectMarket() {
    if (disposed) return;
    clearTimeout(marketRetry);
    close(market);
    setFeedConnected(false);
    const openingExtra = new Set(extra);
    const streams = [
      ...ALL_SYMBOLS.flatMap(s => [s.toLowerCase() + '@aggTrade', s.toLowerCase() + '@markPrice@1s']),
      ...[...extra].flatMap(s => [s.toLowerCase() + '@aggTrade', s.toLowerCase() + '@markPrice@1s']),
    ];
    const ws = market = new WebSocket('wss://fstream.binance.com/market/stream?streams=' + streams.join('/'));
    marketActivity = Date.now();
    sequences.forEach((_, s) => lastTrades.set(s, marketActivity));
    ws.onopen = () => {
      // A symbol picker can change while the initial handshake is in flight.
      for (const s of openingExtra) if (!extra.has(s)) change(s, 'UNSUBSCRIBE');
      for (const s of extra) if (!openingExtra.has(s)) change(s, 'SUBSCRIBE');
      connectionStatus();
      setFeedConnected(true);
      refreshCandles();
    };
    ws.onmessage = e => { marketActivity = Date.now(); receive(e.data); };
    ws.onerror = () => ws.close();
    ws.onclose = () => {
      market = undefined;
      setFeedConnected(false);
      connectionStatus();
      marketRetry = setTimeout(connectMarket, 2000);
    };
  }

  // The depth socket belongs to a different Binance endpoint. Switching instruments
  // replaces only this subscription and the active snapshot, never the trading stream.
  function connectBook() {
    if (disposed) return;
    clearTimeout(bookRetry);
    close(book);
    const lower = useMarketStore.getState().activeSymbol.toLowerCase();
    const ws = book = new WebSocket('wss://fstream.binance.com/public/stream?streams=' + lower + '@depth10@100ms');
    bookActivity = Date.now();
    ws.onmessage = e => { bookActivity = Date.now(); receive(e.data); };
    ws.onerror = () => ws.close();
    ws.onclose = () => { book = undefined; bookRetry = setTimeout(connectBook, 2000); };
  }

  function select(symbol: SymbolCode) {
    snapshot.abort();
    snapshot = new AbortController();
    stopMinute?.();
    stopMinute = subscribeCandles(symbol, '1m', (candles, kind) => {
      if (useMarketStore.getState().activeSymbol !== symbol || !candles.length) return;
      useMarketStore.setState(s => ({
        candles, candlesVersion: s.candlesVersion + Number(kind !== 'update'),
      }));
    });
    connectBook();
    void loadDepth(symbol, snapshot.signal).catch(() => { /* live depth supersedes snapshot */ });
    void loadQuote(symbol, snapshot.signal).catch(() => { /* periodic refresh below */ });
  }

  function recover(force = false) {
    if (disposed || !navigator.onLine) return;
    const now = Date.now();
    // A live mark-price stream alone must not mask a stalled trade subscription.
    const { positions, openOrders } = usePaperStore.getState();
    const stalled = [...positions, ...openOrders].some(p => now - (lastTrades.get(p.symbol) ?? now) >= 20_000);
    if (force || !market || stalled || now - marketActivity >= 20_000) {
      useMarketStore.setState({ status: 'reconnecting' });
      connectMarket();
    }
    if (force || !book || now - bookActivity >= 20_000) connectBook();
  }

  const unsubscribe = useMarketStore.subscribe((state, prev) => {
    if (state.activeSymbol !== prev.activeSymbol) select(state.activeSymbol);
    if (state.reconnectNonce !== prev.reconnectNonce) recover(true);
  });
  const resume = () => {
    save();
    if (!document.hidden) { recover(); refreshCandles(); }
  };
  const onOnline = () => recover(true);
  const watchdog = setInterval(() => { save(); recover(); }, 5000);
  const poll = setInterval(() => {
    if (!document.hidden) {
      refreshCandles();
      void loadQuote(useMarketStore.getState().activeSymbol, snapshot.signal).catch(() => {});
    }
  }, 30_000);
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('pagehide', save);
  window.addEventListener('pageshow', resume);
  window.addEventListener('focus', resume);
  window.addEventListener('online', onOnline);
  select(useMarketStore.getState().activeSymbol);
  connectMarket();

  return () => {
    disposed = true;
    save();
    clearInterval(watchdog);
    clearInterval(poll);
    clearTimeout(bookRetry);
    clearTimeout(marketRetry);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('pagehide', save);
    window.removeEventListener('pageshow', resume);
    window.removeEventListener('focus', resume);
    window.removeEventListener('online', onOnline);
    catalog.abort();
    clearTimeout(catalogRetry);
    clearInterval(refreshContracts);
    unpaper();
    unsubscribe();
    stopMinute?.();
    unwatch();
    snapshot.abort();
    close(book);
    close(market);
    sequences.forEach(seq => seq.dispose());
    setFeedConnected(false);
  };
}
