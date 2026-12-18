export interface EtfFundFlow {
  ticker: string;
  issuer: string;
  dayFlow: number;
  cumulativeFlow: number;
}

export interface EtfSession {
  date: string;
  grossInflow: number; // 当日所有正流入基金之和（>= 0）
  grossOutflow: number; // 当日所有负流出基金绝对值之和（>= 0）
  netFlow: number; // 净流入 = grossInflow - grossOutflow
  turnover: number; // 当日双向换手规模 = grossInflow + grossOutflow
  totalNetAssetsUsd?: number;
  btcCloseUsd?: number;
  perEtfUsd: Record<string, number>;
}

export interface EtfDataset {
  sessions: EtfSession[];
  funds: EtfFundFlow[];
  latestDate: string;
  streakDays: number; // 正数为连续净流入天数，负数为连续净流出天数
  updatedAt: number;
}

export const ETF_ISSUERS: Record<string, string> = {
  IBIT: '贝莱德 BlackRock',
  FBTC: '富达 Fidelity',
  GBTC: '灰度 Grayscale',
  BTC: '灰度迷你 Mini',
  BITB: 'Bitwise',
  ARKB: '方舟 ARK 21Shares',
  HODL: 'VanEck',
  BRRR: 'Valkyrie',
  EZBC: '富兰克林 Franklin',
  BTCO: '景顺 Invesco',
  BTCW: 'WisdomTree',
  DEFI: 'Hashdex',
  MSBT: '摩根士丹利',
  TBIT: 'TBIT',
};

type RawSession = {
  date?: string;
  netFlowUsd?: number;
  vendorNetFlowUsd?: number;
  totalNetAssetsUsd?: number;
  btcCloseUsd?: number;
  perEtfUsd?: Record<string, number | null>;
};

let memoryCache: EtfDataset | null = null;

function parseRawSessions(rows: RawSession[]): EtfDataset {
  const cumulativeByTicker = new Map<string, number>();
  const sessions: EtfSession[] = [];

  for (const row of rows) {
    if (!row?.date) continue;
    const perEtfUsd: Record<string, number> = {};
    let grossInflow = 0;
    let grossOutflow = 0;
    let hasBreakdown = false;

    for (const [ticker, rawVal] of Object.entries(row.perEtfUsd ?? {})) {
      if (typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
      hasBreakdown = true;
      perEtfUsd[ticker] = rawVal;
      if (rawVal > 0) grossInflow += rawVal;
      else if (rawVal < 0) grossOutflow += Math.abs(rawVal);
      cumulativeByTicker.set(ticker, (cumulativeByTicker.get(ticker) ?? 0) + rawVal);
    }

    const netFlow =
      typeof row.netFlowUsd === 'number' && Number.isFinite(row.netFlowUsd)
        ? row.netFlowUsd
        : typeof row.vendorNetFlowUsd === 'number' && Number.isFinite(row.vendorNetFlowUsd)
          ? row.vendorNetFlowUsd
          : grossInflow - grossOutflow;

    if (!hasBreakdown) {
      if (netFlow > 0) grossInflow = netFlow;
      else if (netFlow < 0) grossOutflow = Math.abs(netFlow);
    }

    sessions.push({
      date: row.date,
      grossInflow,
      grossOutflow,
      netFlow,
      turnover: grossInflow + grossOutflow,
      totalNetAssetsUsd:
        typeof row.totalNetAssetsUsd === 'number' && Number.isFinite(row.totalNetAssetsUsd)
          ? row.totalNetAssetsUsd
          : undefined,
      btcCloseUsd:
        typeof row.btcCloseUsd === 'number' && Number.isFinite(row.btcCloseUsd)
          ? row.btcCloseUsd
          : undefined,
      perEtfUsd,
    });
  }

  sessions.sort((a, b) => a.date.localeCompare(b.date));
  const latest = sessions.at(-1);

  // 计算连续净流入/净流出天数
  let streakDays = 0;
  for (let i = sessions.length - 1; i >= 0; i--) {
    const nf = sessions[i].netFlow;
    if (nf === 0) break;
    if (streakDays === 0) {
      streakDays = nf > 0 ? 1 : -1;
    } else if ((streakDays > 0 && nf > 0) || (streakDays < 0 && nf < 0)) {
      streakDays += streakDays > 0 ? 1 : -1;
    } else {
      break;
    }
  }

  const latestMap = latest?.perEtfUsd ?? {};
  const tickers = new Set([...cumulativeByTicker.keys(), ...Object.keys(latestMap)]);
  const funds: EtfFundFlow[] = [...tickers]
    .map((ticker) => ({
      ticker,
      issuer: ETF_ISSUERS[ticker] ?? ticker,
      dayFlow: latestMap[ticker] ?? 0,
      cumulativeFlow: cumulativeByTicker.get(ticker) ?? 0,
    }))
    .sort((a, b) => Math.abs(b.dayFlow) - Math.abs(a.dayFlow) || Math.abs(b.cumulativeFlow) - Math.abs(a.cumulativeFlow));

  return {
    sessions,
    funds,
    latestDate: latest?.date ?? '',
    streakDays,
    updatedAt: Date.now(),
  };
}

export function getCachedEtfDataset(): EtfDataset | null {
  return memoryCache;
}

type RawPayload = {
  days?: RawSession[];
  sessions?: RawSession[];
  data?: RawSession[];
  latestSession?: RawSession;
  recentSessions?: RawSession[];
};

const ETF_ENDPOINTS = [
  'https://www.tftc.io/bitcoin-etf-flows/data.json',
  '/proxy-etf-series',
  '/proxy-bitcoin-etf',
];

function extractRows(payload: RawPayload | RawSession[]): RawSession[] {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.days) && payload.days.length) return payload.days;
  if (Array.isArray(payload.sessions) && payload.sessions.length) return payload.sessions;
  if (Array.isArray(payload.data) && payload.data.length) return payload.data;
  if (payload.latestSession) {
    const map = new Map<string, RawSession>();
    for (const r of payload.recentSessions ?? []) {
      if (r?.date) map.set(r.date, r);
    }
    if (payload.latestSession.date) {
      map.set(payload.latestSession.date, payload.latestSession);
    }
    return [...map.values()];
  }
  return [];
}

export async function fetchEtfDataset(signal?: AbortSignal, force = false): Promise<EtfDataset> {
  if (!force && memoryCache && Date.now() - memoryCache.updatedAt < 5 * 60_000) {
    return memoryCache;
  }

  let lastErr: unknown;
  for (const url of ETF_ENDPOINTS) {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) continue;
      const ct = response.headers.get('content-type') ?? '';
      // 跳过未重启旧开发服务返回的 SPA HTML fallback
      if (ct.includes('text/html')) continue;
      const payload = (await response.json()) as RawPayload | RawSession[];
      const rows = extractRows(payload);
      if (!rows.length) continue;
      const parsed = parseRawSessions(rows);
      if (!parsed.sessions.length) continue;
      memoryCache = parsed;
      return parsed;
    } catch (err) {
      if (signal?.aborted) throw err;
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('ETF dataset unavailable');
}

export function formatUsdCompact(value: number, signed = false): string {
  const abs = Math.abs(value);
  const prefix = value < 0 ? '-$' : signed && value > 0 ? '+$' : '$';
  if (abs >= 1e9) return `${prefix}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${prefix}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${prefix}${(abs / 1e3).toFixed(1)}K`;
  return `${prefix}${abs.toFixed(0)}`;
}
