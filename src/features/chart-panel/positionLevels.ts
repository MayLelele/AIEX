import {defaults,type MarkSettings} from './markSettings';
import { BTC_DISPLAY_DIGITS } from '@/shared/lib/cn';
import type { IPrimitivePaneRenderer, IPrimitivePaneView } from 'lightweight-charts';
import { calcBreakevenStop, type Position } from '@/shared/paper-engine/paperStore';
import { spreadLabels } from './priceLabelLayout';
import type { ChartColors } from './useTradingViewChart';

export function positionLevels(pos: Position, colors: ChartColors, lines: MarkSettings=defaults) {
  const levels = lines.entry ? [{ label: '持仓均价', price: pos.entryPrice, color: colors.text }] : [];
  if(lines.breakEven && !pos.breakevenMoved)levels.push({label:pos.partialTpPrice&&!pos.partialTpTaken?'保本止损·待移':'保本价',price:calcBreakevenStop(pos),color:colors.text});
  if (lines.profit && pos.partialTpPrice && !pos.partialTpTaken) {
    levels.push({ label: '止盈平 50%', price: pos.partialTpPrice, color: colors.buy });
  }
  if (lines.profit && pos.takeProfit) levels.push({ label: '止盈平仓', price: pos.takeProfit, color: colors.buy });
  if (pos.stopLoss && (pos.breakevenMoved ? lines.breakEven : lines.loss)) levels.push({
    label: pos.breakevenMoved ? '保本止损' : '止损平仓',
    price: pos.stopLoss, color: pos.breakevenMoved ? colors.buy : colors.sell,
  });
  return levels;
}

function positionLabelRows(positions: Position[], lines: MarkSettings, colors: ChartColors, coordinate: (price: number) => number | null, height: number) {
  const rows = positions.flatMap(pos => positionLevels(pos, colors, lines).flatMap(level => {
    const y = coordinate(level.price);
    if (y === null || !Number.isFinite(y)) return [];
    const label = positions.length === 1 ? level.label : (pos.side === 'LONG' ? '多 · ' : '空 · ') + level.label;
    return [{ ...level, label, y }];
  })).sort((a, b) => a.y - b.y || b.price - a.price);
  if (!rows.length || !height) return [];
  // Reserve space for the OHLC legend and study labels on the main pane.
  const inset = Math.min(52, Math.max(0, height - rows.length * 22));
  const gap = Math.min(22, (height - inset) / rows.length);
  const half = gap / 2;
  const centers = spreadLabels(rows.map(row => row.y), inset + half, height - half, gap);
  return rows.map((row, i) => ({ ...row, center: centers[i], gap, half }));
}

export function positionPrimitive(positions: Position[], lines: MarkSettings, colors: ChartColors, coordinate: (price: number) => number | null) {
  const rowsAt = (height: number) => positionLabelRows(positions, lines, colors, coordinate, height);
  const pos=positions[0];
  let measureContext: CanvasRenderingContext2D | null | undefined;
  const font = (gap: number) => `500 ${Math.min(11, gap * 0.70)}px system-ui, sans-serif`;
  function caption(label: string, price: number, y: number, height: number) {
    const prefix = y < 0 ? '↑ ' : y >= height ? '↓ ' : '';
    const digits = pos.symbol === 'BTCUSDT' ? BTC_DISPLAY_DIGITS : pos.symbol === 'SOLUSDT' ? 3 : 2;
    return `${prefix}${price.toFixed(digits)}  ${label}`;
  }
  const captionWidth = (measure: CanvasRenderingContext2D, text: string, width: number) =>
    Math.min(width * 0.78, measure.measureText(text).width + 12);
  const renderer: IPrimitivePaneRenderer = {
    draw(target) {
      target.useMediaCoordinateSpace(({ context: ctx, mediaSize: { width, height } }) => {
        const rows = rowsAt(height);
        if (!rows.length || !width) return;
        ctx.save();
        ctx.font = font(rows[0].gap);
        ctx.textBaseline = 'middle';
        rows.forEach(({ label, price, color, y, center, gap, half }) => {
          const edge = Math.max(1, Math.min(height - 1, y));
          const outside = y < 0 || y >= height;
          const text = caption(label, price, y, height);
          const labelWidth = captionWidth(ctx, text, width);
          const end = Math.min(width, labelWidth + 30);
          ctx.strokeStyle = color;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(labelWidth, center);
          ctx.bezierCurveTo(end - 12, center, end - 12, edge, end, edge);
          ctx.stroke();
          if (!outside) {
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(end, edge);
            ctx.lineTo(width, edge);
            ctx.stroke();
          }
          ctx.fillStyle = colors.background;
          ctx.fillRect(0, center - half + 1, labelWidth, gap - 2);
          ctx.fillStyle = color;
          ctx.fillRect(0, center - half + 1, 2, gap - 2);
          ctx.fillText(text, 6, center, Math.max(1, labelWidth - 10));
        });
        ctx.restore();
      });
    },
  };
  const views: IPrimitivePaneView[] = [{ zOrder: () => 'top', renderer: () => renderer }];
  return {
    paneViews: () => views,
    labelBands(height: number, width: number) {
      measureContext ??= document.createElement('canvas').getContext('2d');
      const measure = measureContext;
      return rowsAt(height).map(({ center, half, gap, label, price, y }) => {
        if (measure) measure.font = font(gap);
        return {
          top: center - half,
          bottom: center + half,
          right: measure ? captionWidth(measure, caption(label, price, y, height), width) : 0,
        };
      });
    },
  };
}
