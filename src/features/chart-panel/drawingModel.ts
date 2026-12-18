import type { CandleBar } from '@/shared/binance/types';
import type { ChartPosition } from '@/shared/layout/chartBridge';

export type DrawingCommand = {
  id: number;
  action:
    | 'support'
    | 'resistance'
    | 'levels'
    | 'trend'
    | 'clear'
    | 'clearAuto'
    | 'undo'
    | 'objects'
    | 'fib'
    | 'fibExt'
    | 'horizontal'
    | 'evidence'
    | 'longPos'
    | 'shortPos'
    | 'avwap'
    | 'zone';
  actions?: DrawingCommand['action'][];
  price?: number;
  position?: ChartPosition;
  snapshotBars?: readonly CandleBar[];
  evidence?: { start: Anchor; end: Anchor; label: string };
};

export const toolNames = {
  segment: '趋势线',
  horizontal: '水平线',
  channel: '平行通道',
  longPos: '多头盈亏比',
  shortPos: '空头盈亏比',
  avwap: '锚定 VWAP',
  zone: '供需区 / 订单块',
  fib: '斐波那契回撤',
  fibExt: '斐波那契扩展',
  rangeStats: '量价区间测算',
  box: '矩形',
  text: '文字标注',
  brush: '画笔',
  // 兼容已有存档图形
  ray: '射线',
  infinite: '延长线',
  vertical: '垂直线',
  ellipse: '椭圆',
  arrow: '箭头',
  measure: '测量',
};
export type Shape = keyof typeof toolNames;
export const hues = ['ai', 'buy', 'sell', 'warning', 'foreground'] as const;
export type Hue = typeof hues[number];
export type Anchor = { time: number; price: number };
export type Drawing = {
  id: string;
  shape: Shape;
  anchors: Anchor[];
  hue: Hue;
  title?: string;
  dashed?: boolean;
  thick?: boolean;
  locked?: boolean;
  hidden?: boolean;
  through?: number;
  auto?:
    | 'support'
    | 'resistance'
    | 'trend'
    | 'fib'
    | 'fibExt'
    | 'horizontal'
    | 'evidence'
    | 'longPos'
    | 'shortPos'
    | 'avwap'
    | 'zone';
};

export function anchorsNeeded(shape: Shape) {
  if (shape === 'horizontal' || shape === 'vertical' || shape === 'text' || shape === 'avwap') return 1;
  if (shape === 'channel' || shape === 'fibExt') return 3;
  return 2;
}

/** 根据入场与止盈锚点补全默认 1:2 盈亏比的止损锚点（兼容 1 点预览态，绝不返回空锚点） */
export function ensurePositionAnchors(
  shape: 'longPos' | 'shortPos',
  anchors: Anchor[],
  seconds = 900,
): Anchor[] {
  if (anchors.length >= 3) return anchors.slice(0, 3);
  const entry = anchors[0];
  if (!entry) return [];
  const target =
    anchors[1] ?? {
      time: entry.time + seconds * 12,
      price: shape === 'longPos' ? entry.price * 1.016 : Math.max(0.0001, entry.price * 0.984),
    };
  const rawDelta = Math.abs(target.price - entry.price);
  const fallbackDelta = Math.max(0.0001, entry.price * 0.016);
  const tpDist = rawDelta > entry.price * 0.0005 ? rawDelta : fallbackDelta;
  const slDist = tpDist * 0.5;
  const tpPrice = shape === 'longPos' ? entry.price + tpDist : Math.max(0.0001, entry.price - tpDist);
  const slPrice = shape === 'longPos' ? Math.max(0.0001, entry.price - slDist) : entry.price + slDist;
  const endTime = target.time === entry.time ? entry.time + seconds * 12 : target.time;
  return [entry, { time: endTime, price: tpPrice }, { time: endTime, price: slPrice }];
}

export function decodeDrawings(json: string | null): Drawing[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item: Drawing) => item && typeof item.id === 'string'
      && Object.hasOwn(toolNames, item.shape) && hues.includes(item.hue)
      && (!item.title || typeof item.title === 'string')
      && Array.isArray(item.anchors) && item.anchors.length >= anchorsNeeded(item.shape)
      && item.anchors.every(p => p && Number.isFinite(p.time) && Number.isFinite(p.price)))
      .map((item: Drawing) => item.auto === 'horizontal' && item.dashed === undefined ? { ...item, dashed: true } : item);
  } catch { return []; }
}

export function snapPrice(bar: CandleBar, price: number) {
  return [bar.open, bar.high, bar.low, bar.close].reduce((nearest, p) =>
    Math.abs(price - p) < Math.abs(price - nearest) ? p : nearest);
}

// Only local extrema with two observed neighbours on either side count as confirmed pivots.
function pivot(bars: readonly CandleBar[], direction: 'support' | 'resistance'): Anchor | null {
  const field = direction === 'support' ? 'low' : 'high';
  const sign = direction === 'support' ? -1 : 1;
  const last = bars[bars.length - 1].close;
  const tolerance = bars.reduce((n,b) => n + b.high - b.low, 0) / bars.length * 0.4;
  const suitable = (b: CandleBar) => (b[field] - last) * sign > 0;
  const peaks = bars.filter((bar, i) => suitable(bar) && i > 1 && i < bars.length - 2
    && bars.slice(i-2, i+3).every(b => sign * (bar[field] - b[field]) >= 0));
  const ranked = peaks.map(bar => ({
    bar, hits: peaks.filter(b => Math.abs(b[field] - bar[field]) <= tolerance).length,
  })).sort((a,b) => b.hits - a.hits || Math.abs(a.bar[field]-last) - Math.abs(b.bar[field]-last));
  const best = ranked[0]?.bar ?? bars.filter(suitable).sort((a,b) => sign * (b[field] - a[field]))[0];
  return best ? { time: best.time, price: best[field] } : null;
}

export function positionSide({entry, stop, target}: ChartPosition) {
  if (![entry, stop, target].every(value => Number.isFinite(value) && value > 0)) return;
  if (stop < entry && entry < target) return 'longPos';
  if (target < entry && entry < stop) return 'shortPos';
}

export function generateDrawings(command: DrawingCommand, available: readonly CandleBar[]): Drawing[] {
  // Async analysis and the resulting overlays must share the same completed price sample.
  const bars = (command.snapshotBars ?? available).slice(-80);
  const last = bars.at(-1);
  if (!last || !available.length || last.time > available.at(-1)!.time) return [];
  const { action, id, price } = command;
  if (action === 'evidence') {
    if (!command.evidence) return [];
    const { start, end, label } = command.evidence;
    if (last.time < end.time || bars[0].time > start.time) return [];
    return [{ id:'evidence-'+id, shape:'segment', anchors:[start,end], title:label, hue:'ai', auto:action, dashed:true }];
  }
  if (action === 'horizontal') {
    if (!price || !Number.isFinite(price) || price <= 0) return [];
    return [{ id: 'price-'+id, shape: 'horizontal', anchors: [{time:last.time, price}], hue: 'ai', auto: action, dashed: true }];
  }
  if (bars.length < 10) return [];
  if (action === 'trend') {
    const sample = bars.slice(-50);
    // 优先连接真实波段高低拐点（上升趋势连 Higher Lows，下降趋势连 Lower Highs），贴合 K 线极值结构
    const lows: { idx: number; time: number; price: number }[] = [];
    const highs: { idx: number; time: number; price: number }[] = [];
    for (let i = 2; i < sample.length - 2; i++) {
      const b = sample[i];
      if (
        b.low <= sample[i - 1].low &&
        b.low <= sample[i - 2].low &&
        b.low <= sample[i + 1].low &&
        b.low <= sample[i + 2].low &&
        (b.low < sample[i - 1].low || b.low < sample[i + 1].low)
      ) {
        lows.push({ idx: i, time: b.time, price: b.low });
      }
      if (
        b.high >= sample[i - 1].high &&
        b.high >= sample[i - 2].high &&
        b.high >= sample[i + 1].high &&
        b.high >= sample[i + 2].high &&
        (b.high > sample[i - 1].high || b.high > sample[i + 1].high)
      ) {
        highs.push({ idx: i, time: b.time, price: b.high });
      }
    }

    const bullishBias = last.close >= sample[0].open;
    const pickSwingLine = (side: 'up' | 'down'): Drawing | null => {
      const pts = side === 'up' ? lows : highs;
      if (pts.length < 2) return null;
      // 选前半段极值拐点与后半段顺势次拐点
      const firstHalf = pts.filter((p) => p.idx <= sample.length * 0.6);
      const anchor1 = (firstHalf.length ? firstHalf : pts.slice(0, -1)).reduce((best, p) =>
        side === 'up' ? (p.price < best.price ? p : best) : (p.price > best.price ? p : best),
      );
      const candidates = pts.filter(
        (p) =>
          p.idx >= anchor1.idx + 4 &&
          (side === 'up' ? p.price > anchor1.price : p.price < anchor1.price),
      );
      const anchor2 = candidates.at(-1);
      if (!anchor2) return null;
      const slopePerBar = (anchor2.price - anchor1.price) / (anchor2.idx - anchor1.idx);
      const endPrice = anchor1.price + slopePerBar * (sample.length - 1 - anchor1.idx);
      if (!Number.isFinite(endPrice) || endPrice <= 0) return null;
      return {
        id: 'trend-' + id,
        shape: 'segment',
        title: side === 'up' ? '上升支撑趋势线' : '下降压力趋势线',
        auto: action,
        hue: side === 'up' ? 'buy' : 'sell',
        anchors: [
          { time: anchor1.time, price: anchor1.price },
          { time: last.time, price: endPrice },
        ],
      };
    };

    const swingDrawing = bullishBias
      ? (pickSwingLine('up') ?? pickSwingLine('down'))
      : (pickSwingLine('down') ?? pickSwingLine('up'));
    if (swingDrawing) return [swingDrawing];

    // 单调无局部拐点时回退至线性回归趋势线
    const middle = (sample.length - 1) / 2;
    const mean = sample.reduce((sum, b) => sum + b.close, 0) / sample.length;
    const slope =
      sample.reduce((s, b, i) => s + (i - middle) * (b.close - mean), 0) /
      sample.reduce((s, _, i) => s + (i - middle) ** 2, 0);
    return [
      {
        id: 'trend-' + id,
        shape: 'segment',
        title: sample.length + ' 根线性趋势',
        auto: action,
        hue: 'ai',
        anchors: [
          { time: sample[0].time, price: mean - middle * slope },
          { time: last.time, price: mean + middle * slope },
        ],
      },
    ];
  }
  if (action === 'fib') {
    const low = bars.reduce((a,b) => a.low < b.low ? a : b);
    const high = bars.reduce((a,b) => a.high > b.high ? a : b);
    if (high.time === low.time || high.high === low.low) return [];
    return [{
      id: 'fib-'+id, shape: 'fib', auto: action, hue: 'warning',
      anchors: [{time: low.time, price: low.low}, {time: high.time, price: high.high}].sort((a,b) => a.time-b.time),
    }];
  }
  if (action === 'fibExt') {
    const low = bars.reduce((a, b) => (a.low < b.low ? a : b));
    const high = bars.reduce((a, b) => (a.high > b.high ? a : b));
    if (high.time === low.time || high.high === low.low) return [];
    const [p1, p2] = [
      { time: low.time, price: low.low },
      { time: high.time, price: high.high },
    ].sort((a, b) => a.time - b.time);
    const after = bars.filter((b) => b.time > p2.time);
    const retraceBar = after.length
      ? after.reduce((best, b) =>
          p2.price > p1.price ? (b.low < best.low ? b : best) : (b.high > best.high ? b : best),
        )
      : last;
    const p3 = { time: retraceBar.time, price: p2.price > p1.price ? retraceBar.low : retraceBar.high };
    return [{ id: 'fibExt-' + id, shape: 'fibExt', auto: action, hue: 'warning', anchors: [p1, p2, p3] }];
  }
  if (action === 'avwap') {
    const pivotBar = bars.reduce((a, b) => (a.low < b.low ? a : b));
    return [{ id: 'avwap-' + id, shape: 'avwap', auto: action, hue: 'ai', title: '锚定 VWAP', anchors: [{ time: pivotBar.time, price: pivotBar.low }] }];
  }
  if (action === 'zone') {
    const p = pivot(bars, 'support') ?? pivot(bars, 'resistance');
    if (!p) return [];
    const avgRange = bars.reduce((sum, b) => sum + (b.high - b.low), 0) / bars.length;
    const half = Math.max(p.price * 0.0025, avgRange * 0.45);
    const isSupply = p.price > last.close;
    return [{
      id: 'zone-' + id,
      shape: 'zone',
      auto: action,
      hue: isSupply ? 'sell' : 'buy',
      title: isSupply ? '供给区' : '需求区',
      anchors: [
        { time: p.time, price: p.price + half },
        { time: last.time, price: Math.max(0.0001, p.price - half) },
      ],
    }];
  }
  if (action === 'longPos' || action === 'shortPos') {
    const step = bars.length > 1 ? Math.max(60, last.time - bars[bars.length - 2].time) : 900;
    const avgRange = bars.reduce((sum, b) => sum + (b.high - b.low), 0) / bars.length;
    const slDist = Math.max(last.close * 0.008, avgRange * 1.4);
    const tpDist = slDist * 2.2;
    const endTime = last.time + step * 14;
    const position = command.position ?? {
      entry: last.close,
      target: action === 'longPos' ? last.close + tpDist : last.close - tpDist,
      stop: action === 'longPos' ? last.close - slDist : last.close + slDist,
    };
    if (positionSide(position) !== action) return [];
    return [{
      id: action + '-' + id,
      shape: action,
      auto: action,
      hue: action === 'longPos' ? 'buy' : 'sell',
      anchors: [
        { time: last.time, price: position.entry },
        { time: endTime, price: position.target },
        { time: endTime, price: position.stop },
      ],
    }];
  }
  const result: Drawing[] = [];
  for (const side of ['support','resistance'] as const) {
    if (action !== 'levels' && action !== side) continue;
    const point = pivot(bars, side);
    if (point) result.push({
      id: side+'-'+id, shape:'horizontal', anchors:[point], auto: side, dashed:true,
      title: side === 'support' ? '支撑' : '压力', hue: side === 'support' ? 'buy' : 'sell',
    });
  }
  return result;
}

export function mergeDrawings(existing: Drawing[], next: Drawing[]) {
  // Repeated price/plan clicks should neither stack copies nor consume undo steps.
  if (next.length === 1) {
    const fresh = next[0];
    if (existing.some(item => !item.hidden && item.through === fresh.through && (
      (fresh.auto === 'horizontal' && item.shape === 'horizontal' && item.anchors[0].price === fresh.anchors[0].price) ||
      ((fresh.auto === 'longPos' || fresh.auto === 'shortPos') && item.auto === fresh.auto &&
        fresh.anchors.every((a,i) => a.price === item.anchors[i]?.price && a.time === item.anchors[i]?.time))
    ))) return existing;
  }
  // Re-running analysis refreshes only its own unlocked overlays.
  return [...existing.filter(item => item.locked || !item.auto || !next.some(fresh =>
    item.auto === fresh.auto && (item.auto !== 'horizontal' || item.anchors[0].price === fresh.anchors[0].price))),
    ...next.filter(fresh => !existing.some(old => old.id === fresh.id && old.locked))];
}

export type Journal = { past: Drawing[][]; present: Drawing[]; future: Drawing[][] };
export type Change = 'undo' | 'redo' | ((items: Drawing[]) => Drawing[]);

export function changeJournal(current: Journal, change: Change): Journal {
  const {past, present, future} = current;
  if (change === 'undo') return past.length
    ? { past:past.slice(0,-1), present:past[past.length-1], future:[present,...future] } : current;
  if (change === 'redo') return future.length
    ? { past:[...past,present], present:future[0], future:future.slice(1) } : current;
  const next = change(present);
  if (next.length === present.length && next.every((item,i) => item === present[i])) return current;
  return { past:[...past.slice(-39),present], present:next, future:[] };
}
