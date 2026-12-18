import { useEffect, useState } from 'react';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';

export interface Observation {
  date: string;
  value: number;
}

export const DAY_MS = 86_400_000;
export const FRED_SERIES = {
  SP500: '标普 500',
  NASDAQCOM: '纳斯达克综合',
  CBBTCUSD: 'BTC',
  VIXCLS: 'VIX 波动率',
  DTWEXBGS: '广义美元指数',
  BAMLH0A0HYM2: '高收益债信用利差',
  DFII10: '美债 10Y 实际收益率',
  DGS2: '美债 2Y',
  DGS10: '美债 10Y',
  DCOILWTICO: 'WTI 现货',
  WALCL: '美联储总资产',
  WTREGEN: '财政部一般账户周均值',
  RRPONTSYD: '隔夜逆回购',
  CPIAUCSL: '美国 CPI',
  CPILFESL: '美国核心 CPI',
} as const;

export type FredId = keyof typeof FRED_SERIES;
export type MacroId = FredId | 'GOLD' | 'OIL' | 'STABLE';
export type MacroSeries = Partial<Record<MacroId, Observation[]>>;

export interface EtfFlow {
  date: string;
  value: number;
  funds: [string, number][];
}

export function isoDate(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function fredLink(id: FredId) {
  return `https://fred.stlouisfed.org/series/${id}`;
}

function isDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date));
}

function readNumber(input: unknown) {
  if (typeof input === 'number') return Number.isFinite(input) ? input : undefined;
  if (typeof input !== 'string' || !input.trim()) return undefined;
  const number = Number(input);
  return Number.isFinite(number) ? number : undefined;
}

function parseFredCsv(csv: string, output: MacroSeries, start: string) {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const columns = header?.split(',').map((label) => label.trim().replaceAll('"', '')) ?? [];
  const ids = columns.map((name) => Object.hasOwn(FRED_SERIES, name) ? name as FredId : undefined);
  const points = new Map<FredId, Map<string, number>>();
  for (const row of rows) {
    const [date, ...values] = row.split(',');
    if (!isDate(date) || date < start) continue;
    values.forEach((raw, index) => {
      const id = ids[index + 1];
      const value = readNumber(raw);
      if (!id || value === undefined) return;
      let series = points.get(id);
      if (!series) {
        series = new Map();
        points.set(id, series);
      }
      series.set(date, value);
    });
  }
  for (const [id, values] of points) {
    output[id] = [...values].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
  }
}

async function request(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
  if (!response.ok) throw new Error(`Macro source unavailable (${response.status})`);
  return response;
}

async function loadFred(signal: AbortSignal) {
  const start = isoDate(Date.now() - 4 * 365 * DAY_MS);
  const ids = Object.keys(FRED_SERIES).filter((id) => !['RRPONTSYD', 'CPIAUCSL', 'CPILFESL'].includes(id));
  const response = await request(`/proxy-fred-series?id=${ids.join(',')}&cosd=${start}`, signal);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const decoder = new TextDecoder();
  const output: MacroSeries = {};
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(bytes, { filter: (file) => file.name.endsWith('.csv') && file.originalSize < 8_000_000 });
    Object.values(files).forEach((file) => parseFredCsv(decoder.decode(file), output, start));
  } else {
    parseFredCsv(decoder.decode(bytes), output, start);
  }
  if (!Object.keys(output).length) throw new Error('No FRED observations');
  return output;
}

async function loadFredSupplement(signal: AbortSignal) {
  const start = isoDate(Date.now() - 3 * 365 * DAY_MS);
  const output: MacroSeries = {};
  const ids = ['RRPONTSYD', 'CPIAUCSL', 'CPILFESL'] as const;
  await Promise.allSettled(ids.map(async (id) => {
    const response = await request(`/proxy-fred-series?id=${id}&cosd=${start}`, signal);
    parseFredCsv(await response.text(), output, start);
  }));
  return output;
}

async function loadFuture(ticker: 'GC=F' | 'CL=F', signal: AbortSignal): Promise<Observation[]> {
  const response = await request(`/proxy-macro-futures/${encodeURIComponent(ticker)}?range=5y&interval=1d`, signal);
  const payload = await response.json() as {
    chart?: { result?: { timestamp?: number[]; indicators?: { quote?: { close?: (number | null)[] }[] } }[] };
  };
  const data = payload.chart?.result?.[0];
  const values = data?.indicators?.quote?.[0]?.close;
  const output = new Map<string, number>();
  const exchangeDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
  data?.timestamp?.forEach((time, index) => {
    const value = values?.[index];
    if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isFinite(time)) return;
    // 延迟期货接口的同日 K 线可能还在交易，保留交易所日之前已结束的记录。
    const date = exchangeDate.format(time * 1000);
    if (isDate(date) && date < exchangeDate.format(Date.now())) output.set(date, value);
  });
  if (!output.size) throw new Error('No settled futures quotes');
  return [...output].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}

async function loadStablecoins(signal: AbortSignal) {
  const response = await request('/proxy-stablecoins-history', signal);
  const rows = await response.json() as { date: string | number; totalCirculating?: { peggedUSD?: number } }[];
  const days = new Map<string, number>();
  for (const row of rows.slice(-120)) {
    const time = readNumber(row.date);
    const value = readNumber(row.totalCirculating?.peggedUSD);
    if (time !== undefined && time > 0 && value !== undefined && value > 0) days.set(isoDate(time * 1000), value);
  }
  if (!days.size) throw new Error('No stablecoin observations');
  return [...days].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}

async function loadEtf(signal: AbortSignal): Promise<EtfFlow> {
  const response = await request('/proxy-bitcoin-etf', signal);
  const payload = await response.json() as { date?: string; netFlowUsd?: number; perEtfUsd?: Record<string, number | null>; latestSession?: unknown };
  const row = (payload.latestSession ?? payload) as typeof payload;
  const value = readNumber(row.netFlowUsd);
  if (!row.date || !isDate(row.date) || value === undefined) throw new Error('No published ETF total');
  const funds = Object.entries(row.perEtfUsd ?? {}).flatMap(([name, flow]): [string, number][] =>
    typeof flow === 'number' && Number.isFinite(flow) ? [[name, flow]] : []);
  return { date: row.date, value, funds };
}

type Source = 'fred' | 'gold' | 'oil' | 'stable' | 'etf';
interface MacroState {
  series: MacroSeries;
  etf?: EtfFlow;
  loading: boolean;
  failed: Source[];
  checkedAt?: number;
}

export function useMacroData(refresh: number) {
  const [state, setState] = useState<MacroState>({ series: {}, loading: true, failed: [] });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setState((current) => ({ ...current, loading: true }));
    const load = async () => {
      const sources: [Source, Promise<{ series?: MacroSeries; etf?: EtfFlow }>][] = [
        ['fred', loadFred(signal).then((series) => ({ series }))],
        ['gold', loadFuture('GC=F', signal).then((rows) => ({ series: { GOLD: rows } }))],
        ['oil', loadFuture('CL=F', signal).then((rows) => ({ series: { OIL: rows } }))],
        ['stable', loadStablecoins(signal).then((rows) => ({ series: { STABLE: rows } }))],
        ['etf', loadEtf(signal).then((etf) => ({ etf }))],
      ];
      const failed: Source[] = [];
      await Promise.all([
        ...sources.map(async ([name, pending]) => {
          try {
            const result = await pending;
            if (!signal.aborted) setState((current) => ({
              ...current, series: { ...current.series, ...result.series }, etf: result.etf ?? current.etf,
            }));
          } catch {
            failed.push(name);
          }
        }),
        loadFredSupplement(signal).then((series) => {
          if (!signal.aborted) setState((current) => ({ ...current, series: { ...current.series, ...series } }));
        }),
      ]);
      if (!signal.aborted) setState((current) => ({ ...current, checkedAt: Date.now(), loading: false, failed }));
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 15 * 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [refresh]);

  return state;
}
