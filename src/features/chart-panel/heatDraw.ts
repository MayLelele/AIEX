import type { IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import type { CandleBar } from '@/shared/binance/types';
import { type HeatMap, type Bucket, volumeProfile } from './heatModel';

export function heatPalette() {
  const root = getComputedStyle(document.documentElement);
  const get = (token: string) => root.getPropertyValue('--'+token).trim();
  const ai = get('ai'), warning = get('warning'), sell = get('sell');
  const dark = document.documentElement.classList.contains('dark');
  const mix = (left: string, right: string, ratio: number) =>
    'color-mix(in oklab, '+left+', '+right+' '+Math.round(ratio*100)+'%)';
  const colors = Array.from({ length: 101 }, (_, score) => {
    const hue = score < 76 ? mix(ai, sell, (score / 76)**2) : mix(sell, warning, (score - 76) / 24);
    const ink = hue.replace('in oklab', 'in oklch');
    return mix(get('card'), ink, (dark ? 0.88 : 0.44) * (score/100)**1.75 + 0.03);
  });
  return { colors, ai, warning, sell, buy: get('buy'), text:get('foreground'), card:get('card') };
}

const quantityFormat = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4, notation: 'compact' });

export interface LayerFrame {
  coin: string;
  bars: readonly CandleBar[];
  heat?: HeatMap;
  palette: ReturnType<typeof heatPalette>;
  profile: boolean;
  book: Map<number, Map<number, Bucket>>;
  prints: Map<number, Map<number, Bucket>>;
  step: number;
  notes: string[];
}

export interface HitBox {
  left: number;
  right: number;
  label: string;
  y: number;
  center: number;
  radius: number;
  quantity?: number;
  bucket?: Bucket;
}

export function paintFrame(
  ctx: CanvasRenderingContext2D, width: number, height: number, chart: IChartApi,
  series: ISeriesApi<'Candlestick'>, frame: LayerFrame,
) {
  const { bars, heat, palette, book, prints, step } = frame;
  const hits: HitBox[] = [];
  if (!bars.length || !width || !height) return hits;
  const yFor = (price: number) => series.priceToCoordinate(price) ?? NaN;
  const time = chart.timeScale();
  const spacing = time.options().barSpacing;
  const centers = bars.map(bar => time.timeToCoordinate(bar.time as UTCTimestamp) ?? NaN);
  const visible = bars.filter((_,i) => centers[i] >= -spacing/2 && centers[i] <= width+spacing/2);
  const notes = [...frame.notes];
  ctx.save();
  if (heat) {
    const { first, step: stride, columns, segments } = heat;
    const rows = Array.from({ length: columns[0].length+1 }, (_,i) => Math.round(yFor((first+i-0.5)*stride)));
    const edges = centers.map(x => Math.round(x-spacing/2));
    edges.push(Math.round(centers[centers.length-1]+spacing/2));
    let drawn = false;
    for (const [from, to, index, score] of segments) {
      const y = rows[index+1], bottom = rows[index];
      if (bottom <= 0 || y >= height || edges[to] <= 0 || edges[from] >= width || y === bottom) continue;
      ctx.fillStyle = palette.colors[score];
      ctx.fillRect(edges[from], y, edges[to]-edges[from], bottom-y);
      drawn = true;
    }
    if (!drawn && visible.length) notes.push('可视范围内无估算热区');
  }
  if (frame.profile && visible.length) {
    const profile = volumeProfile(visible);
    if (profile) {
      const { low, step, peak, volumes } = profile;
      volumes.forEach((quantity,i) => {
        if (!quantity) return;
        const price = low+step*(i+0.5);
        const y = yFor(price), radius = Math.max(1, Math.abs(yFor(price+step/2)-y));
        const length = quantity / peak * Math.min(154, width*0.18);
        ctx.fillStyle = quantity === peak ? palette.warning : palette.ai;
        ctx.globalAlpha = quantity === peak ? 0.87 : 0.46;
        ctx.fillRect(width-length, y-radius, length, Math.max(1, radius*2-1));
        hits.push({ left:width-length, right:width, y, radius, quantity, center:price,
          label:quantity === peak ? '成交量分布 · 峰值价位' : '成交量分布 · 可视区' });
      });
    }
  }
  // Bid/ask liquidity and aggressive buy/sell prints use separate half-columns.
  function paintSamples(columns: LayerFrame['book'], footprint: boolean) {
    if (!columns.size) return;
    const peak = [...columns.values()].reduce((max,column) => {
      for (const row of column.values()) max = Math.max(max,row.buy,row.sell);
      return max;
    },0);
    if (!peak) return;
    for (const [i,bar] of bars.entries()) {
      const column = columns.get(bar.time);
      if (!column || !Number.isFinite(centers[i])) continue;
      const x = centers[i];
      const left = x-spacing/2;
      const right = !footprint && i === bars.length-1 ? width : x+spacing/2;
      if (left >= width || right <= 0) continue;
      for (const row of column.values()) {
        const y = yFor(row.price);
        const radius = Math.max(1.5,Math.abs(yFor(row.price+step/2)-y));
        if (y+radius < 0 || y-radius > height) continue;
        const mid = (right+left)/2;
        for (const side of ['sell','buy'] as const) {
          if (!row[side]) continue;
          const weight = Math.sqrt(row[side]/peak);
          const isBuy = side === 'buy';
          ctx.globalAlpha = 0.33 + 0.57 * weight;
          ctx.fillStyle = palette[side];
          if (footprint) {
            const length = Math.max(1,weight*spacing/2);
            ctx.fillRect(isBuy ? mid : mid-length, y-radius, length, Math.max(1, radius*2-0.5));
          } else {
            const both = row.buy && row.sell;
            ctx.fillRect(left, both && isBuy ? y : y-radius, right-left, both ? radius : 2*radius);
          }
        }
        hits.push({ left,right,y,radius,bucket:row,center:row.price,label:footprint?'成交足迹 · 采样':'盘口热力 · 快照' });
      }
    }
  }
  paintSamples(book, false);
  paintSamples(prints, true);
  // A whole 100-level book can cover less than a pixel at multi-day zoom.
  // Only summarize the last candle when it is visible and genuinely sampled.
  const last = bars[bars.length-1];
  const lastVisible = visible.at(-1) === last;
  let baseline = height-9;
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.globalAlpha = 0.95;
  function sampleSummary(columns: LayerFrame['book'], name: string) {
    if (!columns.size) return;
    const column = columns.get(last.time);
    if (!column || !lastVisible || width < 320 || height < 145) {
      notes.push(name);
      return;
    }
    let buy = 0, sell = 0;
    for (const level of column.values()) { buy += level.buy; sell += level.sell; }
    const right = width-9;
    const w = Math.min(265,width-48);
    const left = right-w;
    const mid = left + w*buy/(buy+sell);
    ctx.fillStyle = palette.card;
    ctx.fillRect(left-4, baseline-13, w+8, 22);
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.text;
    ctx.fillText(name+' · '+frame.coin,left,baseline,w-139);
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.buy;
    ctx.fillRect(left, baseline+4, mid-left, 2);
    ctx.fillText('买 '+quantityFormat.format(buy),right-70,baseline,67);
    ctx.fillStyle = palette.sell;
    ctx.fillRect(mid, baseline+4, right-mid, 2);
    ctx.fillText('卖 '+quantityFormat.format(sell),right,baseline,67);
    baseline -= 25;
  }
  sampleSummary(book, '盘口 100 档快照');
  sampleSummary(prints, '本根成交采样');
  for (const text of notes) {
    const w = Math.min(width-20,ctx.measureText(text).width);
    ctx.fillStyle = palette.card;
    ctx.fillRect(width-w-14, baseline-12, w+10, 17);
    ctx.fillStyle = palette.text;
    ctx.fillText(text, width-9, baseline, w);
    baseline -= 18;
  }
  ctx.restore();
  return hits;
}
