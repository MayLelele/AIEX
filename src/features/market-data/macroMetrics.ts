import { DAY_MS, isoDate, type FredId, type MacroId, type MacroSeries, type Observation } from './macroData';

const BASELINE = 252;
const MOMENTUM = 20;
const MAX_CARRY_DAYS = 10;

export const RISK_FACTORS = [
  { id: 'SP500', label: '标普动量', weight: 0.25, input: 'return', direction: 1, unit: '%' },
  { id: 'VIXCLS', label: 'VIX 波动率', weight: 0.25, input: 'level', direction: -1, unit: '' },
  { id: 'BAMLH0A0HYM2', label: '信用利差', weight: 0.20, input: 'level', direction: -1, unit: 'bp', scale: 100 },
  { id: 'DTWEXBGS', label: '美元动量', weight: 0.15, input: 'return', direction: -1, unit: '%' },
  { id: 'DFII10', label: '实际利率变化', weight: 0.15, input: 'change', direction: -1, unit: 'bp', scale: 100 },
] as const;

type Factor = typeof RISK_FACTORS[number];
export interface FactorScore extends Observation {
  factor: Factor;
  score: number;
}

export interface RiskPoint extends Observation {
  factors: FactorScore[];
  updated: number;
}

export function returnPercent(end: number, start: number) {
  return start > 0 ? (end / start - 1) * 100 : undefined;
}

export function percentile(value: number, sample: number[]) {
  let rank = 0;
  for (const item of sample) rank += item < value ? 1 : item === value ? 0.5 : 0;
  return (rank / sample.length) * 100;
}

function scoreSeries(data: Observation[], factor: Factor): FactorScore[] {
  const raw = data.flatMap((point, index): Observation[] => {
    const older = data[index - MOMENTUM]?.value;
    const value = factor.input === 'level' ? point.value : older === undefined ? undefined :
      factor.input === 'change' ? point.value - older : returnPercent(point.value, older);
    return value === undefined ? [] : [{ date: point.date, value }];
  });
  return raw.slice(BASELINE).map((point, index) => {
    const rank = percentile(point.value, raw.slice(index, index + BASELINE).map((item) => item.value));
    return {
      date: point.date,
      value: point.value * ('scale' in factor ? factor.scale : 1),
      score: factor.direction > 0 ? rank : 100 - rank,
      factor,
    };
  });
}

export function riskSeries(series: MacroSeries): RiskPoint[] {
  const factors = RISK_FACTORS.map((factor) => ({ rows: scoreSeries(series[factor.id] ?? [], factor), index: 0 }));
  if (factors.some(({ rows }) => !rows.length)) return [];
  const output: RiskPoint[] = [];
  for (const { date } of series.SP500 ?? []) {
    const earliest = isoDate(Date.parse(date) - MAX_CARRY_DAYS * DAY_MS);
    const current: FactorScore[] = [];
    for (const source of factors) {
      while (source.rows[source.index + 1]?.date <= date) source.index++;
      const row = source.rows[source.index];
      if (row.date >= earliest && row.date <= date) current.push(row);
    }
    if (current.length === factors.length) {
      output.push({
        date,
        value: current.reduce((sum, row) => sum + row.score * row.factor.weight, 0),
        factors: current,
        updated: current.filter((row) => row.date === date).length,
      });
    }
  }
  return output;
}

export function riskBand(value: number) {
  if (value < 20) return { name: '极度避险', tone: 'text-sell' };
  if (value < 40) return { name: '偏避险', tone: 'text-warning' };
  if (value < 60) return { name: '中性', tone: 'text-muted-foreground' };
  if (value < 80) return { name: '偏好风险', tone: 'text-ai' };
  return { name: '高度偏好风险', tone: 'text-buy' };
}

export function attribution(current: RiskPoint, previous: RiskPoint) {
  return current.factors.map((row, index) => {
    const before = previous.factors[index];
    return { row, before, change: (row.score - before.score) * row.factor.weight };
  }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

export interface ComparisonLine {
  id: MacroId;
  label: string;
  tone: string;
  points: Observation[];
}

export function comparePerformance(series: MacroSeries, days: number, observations?: number): ComparisonLine[] {
  const assets: Omit<ComparisonLine, 'points'>[] = [
    { id: 'SP500', label: '标普 500', tone: 'buy' },
    { id: 'NASDAQCOM', label: '纳斯达克综合', tone: 'ai' },
    { id: 'CBBTCUSD', label: 'BTC', tone: 'foreground' },
    { id: 'GOLD', label: '黄金期货', tone: 'warning' },
    series.OIL?.length
      ? { id: 'OIL', label: 'WTI 原油期货', tone: 'sell' }
      : { id: 'DCOILWTICO', label: 'WTI 现货', tone: 'sell' },
  ];
  const available = assets.flatMap((asset) => {
    const rows = series[asset.id];
    return rows?.length ? [{ ...asset, values: new Map(rows.map((row) => [row.date, row.value])) }] : [];
  });
  if (available.length < 2) return [];
  const common = [...available[0].values.keys()].filter((date) => available.every(({ values }) => values.has(date) && values.get(date)! > 0));
  const end = common.at(-1);
  if (!end) return [];
  const start = isoDate(Date.parse(end) - days * DAY_MS);
  const dates = observations === undefined ? common.filter((date) => date >= start) : common.slice(-1 - observations);
  if (dates.length < 2) return [];
  return available.map(({ values, ...asset }) => ({
    ...asset,
    points: dates.map((date) => ({ date, value: returnPercent(values.get(date)!, values.get(dates[0])!)! })),
  }));
}

export function latestMove(data: Observation[] = [], steps = 1) {
  const last = data.at(-1);
  const past = data.at(-1 - steps);
  return last && past ? returnPercent(last.value, past.value) : undefined;
}

export function liquidityEstimate(series: MacroSeries): Observation[] {
  const reserves = new Map(series.RRPONTSYD?.map((row) => [row.date, row.value]));
  const treasury = new Map(series.WTREGEN?.map((row) => [row.date, row.value]));
  return (series.WALCL ?? []).flatMap((row) => {
    const rrp = reserves.get(row.date);
    const tga = treasury.get(row.date);
    return rrp === undefined || tga === undefined ? [] : [{ date: row.date, value: (row.value - tga - rrp * 1000) / 1_000_000 }];
  });
}

export function sameDaySpread(series: MacroSeries): Observation[] {
  const short = new Map(series.DGS2?.map((row) => [row.date, row.value]));
  return (series.DGS10 ?? []).flatMap((row) => {
    const twoYear = short.get(row.date);
    return twoYear === undefined ? [] : [{ date: row.date, value: (row.value - twoYear) * 100 }];
  });
}

export function latestCpi(series: MacroSeries, id: Extract<FredId, 'CPIAUCSL' | 'CPILFESL'>) {
  const rows = series[id] ?? [];
  const row = rows.at(-1);
  const previous = rows.at(-2);
  const yearAgo = rows.at(-13);
  return row ? {
    date: row.date,
    monthly: previous ? returnPercent(row.value, previous.value) : undefined,
    yearly: yearAgo ? returnPercent(row.value, yearAgo.value) : undefined,
  } : undefined;
}
