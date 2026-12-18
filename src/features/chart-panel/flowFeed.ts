import { retention, loadEvents, mergeEvents, recentEvents, saveEvents } from './liquidationHistory';
import { fetchBinancePublicJson, type BinanceChartInterval } from '@/shared/binance/publicRest';
import { alignFlow, parseFlow, parseForceOrder, sourceFor, type FlowId, type Sample } from './flowData';

export type FlowState = { samples: readonly Sample[]; status: 'loading' | 'ready' | 'error' };
type Listener = (state: FlowState) => void;
type Channel = {
  listeners: Set<Listener>;
  state: FlowState;
  updated: number;
  stop?: () => void;
};

// Source keys (not pane IDs) let linked charts share the REST requests and liquidation socket.
const channels = new Map<string, Channel>();

// An analysis may need OI and CVD without either pane being open. Reuse in-flight
// requests and detach immediately after reading the requested, bounded candle window.
export async function readFlowWindow(
  symbol: string, interval: BinanceChartInterval, id: 'oi' | 'cvd', times: number[], signal: AbortSignal,
) {
  if (signal.aborted || !times.length) return;
  let release: (() => void) | undefined;
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(4500)]);
  try {
    const state = await new Promise<FlowState | undefined>(resolve => {
      timeout.addEventListener('abort', () => resolve(undefined), { once: true });
      release = subscribeFlow(symbol, interval, id, value => {
        if (value.status !== 'loading') resolve(value);
      });
    });
    if (state?.status !== 'ready') return;
    const points = alignFlow(id, interval, times, state.samples);
    if (points.size === times.length) return [...points.values()].map(p => p.value);
  } finally {
    release?.();
  }
}

function publish(channel: Channel, status: FlowState['status'], samples = channel.state.samples) {
  channel.state = { samples, status };
  if (status === 'ready') channel.updated = Date.now();
  channel.listeners.forEach(listener => listener(channel.state));
}

function poll(channel: Channel, id: Exclude<FlowId, 'liquidations'>, path: string) {
  const controller = new AbortController();
  const refreshMs = id === 'cvd' ? 15_000 : 60_000;
  let pending = false;
  let retries = 0;
  let retryTimer: number | undefined;
  async function refresh() {
    if (pending || document.hidden || controller.signal.aborted) return;
    pending = true;
    try {
      const data = await fetchBinancePublicJson<unknown>(path, controller.signal);
      if (!controller.signal.aborted) {
        retries = 0;
        window.clearTimeout(retryTimer);
        publish(channel, 'ready', parseFlow(id, data));
      }
    } catch {
      if (!controller.signal.aborted) {
        publish(channel, 'error');
        const delay = Math.min(15_000, 2000 * 2 ** retries++);
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => void refresh(), delay);
      }
    } finally {
      pending = false;
    }
  }
  const resume = () => {
    if (channel.state.status === 'error' || Date.now() - channel.updated >= refreshMs) void refresh();
  };
  if (channel.state.status !== 'ready' || Date.now() - channel.updated >= refreshMs) void refresh();
  const timer = window.setInterval(refresh, refreshMs);
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  return () => {
    controller.abort();
    window.clearTimeout(retryTimer);
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
  };
}

function stream(channel: Channel, symbol: string, path: string) {
  let socket: WebSocket | undefined;
  let timer: number | undefined;
  let retries = 0;
  let stopped = false;

  function persist(samples: readonly Sample[]) {
    void saveEvents(symbol, samples).catch(() => {
      // A blocked or full browser database must not interrupt the live subscription.
    });
  }
  function restore(events: Sample[], remote: boolean) {
    if (stopped || !events.length) return;
    const current = channel.state.samples;
    const merged = mergeEvents(events, current);
    if (remote) {
      const existing = new Set(current);
      persist(merged.filter(point => !existing.has(point)));
    }
    publish(channel, channel.state.status, merged);
  }
  function backfill() {
    void recentEvents(symbol).then(events => restore(events, true));
  }

  function reconnect() {
    if (stopped) return;
    publish(channel, 'error');
    timer = window.setTimeout(connect, Math.min(30_000, 2000 * 2 ** retries++));
  }

  function connect() {
    if (stopped) return;
    try {
      socket = new WebSocket(path);
    } catch {
      reconnect();
      return;
    }
    socket.onopen = () => {
      if (stopped) return;
      if (retries) backfill();
      retries = 0;
      publish(channel, 'ready');
    };
    socket.onmessage = ({ data }) => {
      if (stopped) return;
      const point = parseForceOrder(data, symbol);
      if (!point) return;
      const { samples } = channel.state;
      const last = samples.at(-1);
      if (last?.time === point.time && last.value === point.value) return;
      const now = Date.now()/1000;
      if (point.time < now-retention || point.time > now+60) return;
      persist([point]);
      let first = 0;
      while (first < samples.length && samples[first].time < now-retention) first++;
      const next = !last || point.time > last.time
        ? [...samples.slice(first), point]
        : mergeEvents(samples, [point]);
      publish(channel, 'ready', next);
    };
    socket.onclose = reconnect;
  }
  publish(channel, 'loading');
  void loadEvents(symbol).then(events => restore(events, false)).catch(() => {});
  backfill();
  connect();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    socket?.close();
  };
}

export function subscribeFlow(symbol: string, interval: BinanceChartInterval, id: FlowId, listener: Listener) {
  const path = sourceFor(id, symbol, interval);
  const channel: Channel = channels.get(path) ?? {
    listeners: new Set(), state: { samples: [], status: 'loading' }, updated: 0,
  };
  channels.set(path, channel);
  channel.listeners.add(listener);
  if (!channel.stop) {
    channel.stop = id === 'liquidations' ? stream(channel, symbol, path) : poll(channel, id, path);
  }
  listener(channel.state);
  return () => {
    channel.listeners.delete(listener);
    if (channel.listeners.size) return;
    channel.stop?.();
    channel.stop = undefined;
    // Keep recent data for pane switches, but bound the number of inactive channels.
    if (channels.size > 32) {
      for (const [key, cached] of channels) {
        if (!cached.listeners.size) channels.delete(key);
        if (channels.size <= 32) break;
      }
    }
  };
}
