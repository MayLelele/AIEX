import {
  AreaSeries, HistogramSeries, LineSeries, LineType, type IChartApi, type UTCTimestamp,
} from 'lightweight-charts';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';
import type { CandleBar } from '@/shared/binance/types';
import type { ChartColors } from './useTradingViewChart';
import { alignFlow, type AlignedSample, type FlowId } from './flowData';
import { subscribeFlow, type FlowState } from './flowFeed';

export type { FlowId };
export type FlowLegend = { id: FlowId; label: string; value: string; note?: string; pane: number };

const compact = Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const labels = {
  oi: '持仓量', funding: '资金费率', cvd: '主动买卖 CVD', ratio: '大户持仓比', liquidations: '强平采样',
};

function unit(id: FlowId, interval: BinanceChartInterval, asset: string) {
  switch (id) {
    case 'liquidations': return 'USDT · 历史与实时采样';
    case 'funding': return interval === '1d' ? '日内最后一次结算' : '沿用最近结算值';
    case 'ratio': return '多 / 空 · ' + (interval === '1m' ? '5m' : interval);
    case 'oi': return asset + ' · ' + (interval === '1m' ? '5m' : interval);
    case 'cvd': return asset + ' · 图内累计 · 15s';
  }
}

function format(id: FlowId, n: number) {
  if (id === 'funding') return n.toFixed(4) + '%';
  if (id === 'ratio') return n.toFixed(3);
  return compact.format(n);
}

function createPlot(chart: IChartApi, id: FlowId, pane: number, colors: ChartColors) {
  const base = {
    priceLineVisible: false,
    lastValueVisible: true,
    priceFormat: {
      type: 'custom' as const, minMove: id === 'funding' ? 0.000001 : 0.0001,
      formatter: (n: number) => format(id, n),
    },
  };
  const up = id === 'liquidations'
    ? chart.addSeries(HistogramSeries, { ...base, color: colors.buy, lastValueVisible: false }, pane)
    : undefined;
  const series = id === 'liquidations' || id === 'funding'
    ? chart.addSeries(HistogramSeries, { ...base, lastValueVisible: id === 'funding' }, pane)
    : id === 'oi'
      ? chart.addSeries(AreaSeries, {
        ...base, lineWidth: 2, lineType: LineType.WithSteps, crosshairMarkerRadius: 3,
      }, pane)
      : chart.addSeries(LineSeries, {
        ...base, lineWidth: 2, crosshairMarkerRadius: 3,
        lineType: id === 'ratio' ? LineType.WithSteps : LineType.Simple,
      }, pane);
  series.priceScale().applyOptions({ scaleMargins: { top: 0.28, bottom: 0.09 } });

  function recolor(next: ChartColors) {
    colors = next;
    if (id === 'oi') {
      series.applyOptions({ lineColor: colors.ai, topColor: colors.ai + '50', bottomColor: colors.ai + '04' });
    } else if (id === 'liquidations') {
      series.applyOptions({ color: colors.sell });
      up?.applyOptions({ color: colors.buy });
    } else {
      series.applyOptions({ color: id === 'ratio' ? colors.warning : colors.buy });
    }
  }
  recolor(colors);

  return {
    recolor,
    draw(times: number[], points: ReadonlyMap<number, AlignedSample>) {
      series.setData(times.map(t => {
        const time = t as UTCTimestamp;
        const point = points.get(t);
        if (!point) return { time };
        const value = point.long ?? point.value;
        return id === 'funding'
          ? { time, value, color: value >= 0 ? colors.buy : colors.sell }
          : { time, value };
      }));
      up?.setData(times.map(t => {
        const time = t as UTCTimestamp;
        const short = points.get(t)?.short;
        return short === undefined ? { time } : { time, value: -short };
      }));
    },
    dispose() {
      chart.removeSeries(series);
      if (up) chart.removeSeries(up);
    },
  };
}

export function createFlow(
  chart: IChartApi,
  symbol: string,
  interval: BinanceChartInterval,
  enabled: readonly FlowId[],
  startPane: number,
  notify: (legend: FlowLegend[]) => void,
  colors: ChartColors,
) {
  let times: number[] = [];
  let cursor: number | undefined;
  let hasForces: boolean | undefined;
  let disposed = false;
  const panes = enabled.map((id, i) => ({
    id, pane: i + startPane, plot: createPlot(chart, id, i + startPane, colors),
    source: { status: 'loading', samples: [] } as FlowState,
    points: new Map<number, AlignedSample>(),
  }));

  function draw(pane: typeof panes[number]) {
    pane.points = alignFlow(pane.id, interval, times, pane.source.samples);
    pane.plot.draw(times, pane.points);
    if (pane.id==='liquidations' && hasForces !== !!pane.points.size) {
      // Keep the empty session strip compact until the first observed event.
      hasForces = !!pane.points.size;
      chart.panes()[pane.pane]?.setStretchFactor(hasForces ? 1 : 0.46);
    }
  }

  function publish() {
    if (disposed) return;
    const selected = cursor ?? times.at(-1);
    notify(panes.map(({ id, pane, points, source }) => {
      const point = selected === undefined ? undefined : points.get(selected);
      let note = unit(id, interval, symbol.replace(/USDT$/, ''));
      if (source.status === 'loading') note = '连接中…';
      else if (source.status === 'error') note = (points.size ? '保留旧值 · ' : '') + '连接失败，重试中';
      else if (!point) {
        if (id === 'liquidations') note = '该时段无样本';
        else note = '该时段无数据 · ' + note;
      }
      const value = !point ? '—' : id === 'liquidations'
        ? '多 ' + compact.format(point.long!) + ' / 空 ' + compact.format(point.short!)
        : format(id, point.value);
      return { id, pane, label: labels[id], value, note };
    }));
  }

  const stops = panes.map(pane => subscribeFlow(symbol, interval, pane.id, source => {
    if (disposed) return;
    const changed = pane.source.samples !== source.samples;
    pane.source = source;
    if (changed && times.length) draw(pane);
    publish();
  }));

  return {
    update(bars: readonly CandleBar[]) {
      if (disposed || !panes.length || (bars.length === times.length && bars.every((bar, i) => bar.time === times[i]))) return;
      times = bars.map(bar => bar.time);
      panes.forEach(draw);
      publish();
    },
    hover(time?: number) {
      if (time === cursor) return;
      cursor = time;
      publish();
    },
    recolor(next: ChartColors) {
      if (disposed) return;
      panes.forEach(({ id, plot, points }) => {
        plot.recolor(next);
        if (id === 'funding') plot.draw(times, points);
      });
    },
    latest() {
      const values: Partial<Record<FlowId, number[]>> = {};
      for (const { id, points, source } of panes) {
        if (source.status !== 'ready') continue;
        const data = times.slice(-20).flatMap(t => points.has(t) ? [points.get(t)!.value] : []);
        if (data.length) values[id] = data;
      }
      return values;
    },
    forceTotals() {
      const flow = panes.find(p=>p.id==='liquidations');
      if (flow?.source.status!=='ready') return;
      const samples = times.slice(-20).flatMap(t=>flow.points.get(t) ?? []);
      if (!samples.length) return;
      return samples.reduce((sum,p)=>({
        long:sum.long+(p.long??0), short:sum.short+(p.short??0),
      }),{long:0,short:0});
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stops.forEach(stop => stop());
      for (const pane of panes.reverse()) pane.plot.dispose();
    },
  };
}
