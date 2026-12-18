import type { CandleBar } from '@/shared/binance/types';

export interface GravityField {
  firstRow: number;
  rows: number;
  step: number;
  /** 每根 K 线对应的双极势能列：[-100..+100]，正值=多头承接/买方引力，负值=空头压盘/卖方引力 */
  columns: Int8Array[];
  /** 合并后的水平连续渲染段：[fromBar, toBar, rowIdx, signedScore] */
  segments: [number, number, number, number][];
  /** 每根 K 线的 AI 筹码引力中枢价（发光脊线） */
  ridge: number[];
}

/**
 * 独创「AI 资金引力云」2D 势能场模型：
 * 融合滚动量价核密度（Gaussian KDE）、未消化高低点流动性磁吸与主动动量衰减，
 * 在时间 × 价格二维平面上生成双极（多头承接 vs 空头压盘）连续势能场与筹码引力中枢脊线。
 */
export function computeGravityField(bars: readonly CandleBar[]): GravityField | undefined {
  const n = bars.length;
  if (n < 12) return undefined;

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  let totalVol = 0;
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    if (b.low < minPrice) minPrice = b.low;
    if (b.high > maxPrice) maxPrice = b.high;
    totalVol += b.volume > 0 ? b.volume : 1;
  }
  const span = maxPrice - minPrice;
  if (!Number.isFinite(span) || span <= 0) return undefined;

  const avgVol = totalVol / n;
  const targetRows = 56;
  const pad = span * 0.08;
  const lowBound = minPrice - pad;
  const highBound = maxPrice + pad;
  const step = (highBound - lowBound) / targetRows;
  if (!Number.isFinite(step) || step <= 0) return undefined;

  const firstRow = Math.floor(lowBound / step);
  const lastRow = Math.ceil(highBound / step);
  const rows = Math.max(20, Math.min(72, lastRow - firstRow + 1));

  // 维护随时间演化的多空势能累加器（带指数时间衰减 + 价格穿透消化）
  const bullEnergy = new Float32Array(rows);
  const bearEnergy = new Float32Array(rows);
  const rawSigned: Float32Array[] = new Array(n);
  const ridge = new Array<number>(n);

  const decay = 0.94;
  const sigmaRows = 1.45;
  const invTwoSigmaSq = 1 / (2 * sigmaRows * sigmaRows);

  let maxAbs = 1e-6;
  let runningCenter = bars[0].close;

  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const volWeight = Math.min(3.2, Math.max(0.35, (b.volume > 0 ? b.volume : avgVol) / avgVol));
    const range = Math.max(step * 0.5, b.high - b.low);
    const bodyBias = (b.close - b.open) / range; // -1 .. +1
    const isBullBar = b.close >= b.open;

    // 1. 历史势能自然衰减，且被当前 K 线实体直接扫过的价位发生部分流动性消化
    const barLowRow = Math.max(0, Math.floor(b.low / step) - firstRow);
    const barHighRow = Math.min(rows - 1, Math.ceil(b.high / step) - firstRow);
    for (let r = 0; r < rows; r++) {
      bullEnergy[r] *= decay;
      bearEnergy[r] *= decay;
      if (r >= barLowRow && r <= barHighRow) {
        // 价格扫过区间，快速消化该处未成交流动性，保持 K 线运行走廊干净透亮
        bullEnergy[r] *= 0.52;
        bearEnergy[r] *= 0.52;
      }
    }

    // 2. 在当前 K 线外侧注入多头承接/止损引力核，上方外侧注入空头压盘/止损引力核
    const bullAnchorPrice = b.low - range * (isBullBar ? 0.55 : 0.75);
    const bearAnchorPrice = b.high + range * (isBullBar ? 0.75 : 0.55);
    const bullCenterRow = bullAnchorPrice / step - firstRow;
    const bearCenterRow = bearAnchorPrice / step - firstRow;

    const bullInject = volWeight * (1.05 + Math.max(0, bodyBias) * 0.75);
    const bearInject = volWeight * (1.05 + Math.max(0, -bodyBias) * 0.75);

    const kRadius = 5;
    const bStart = Math.max(0, Math.floor(bullCenterRow - kRadius));
    const bEnd = Math.min(rows - 1, Math.ceil(bullCenterRow + kRadius));
    for (let r = bStart; r <= bEnd; r++) {
      const d = r - bullCenterRow;
      bullEnergy[r] += bullInject * Math.exp(-(d * d) * invTwoSigmaSq);
    }

    const sStart = Math.max(0, Math.floor(bearCenterRow - kRadius));
    const sEnd = Math.min(rows - 1, Math.ceil(bearCenterRow + kRadius));
    for (let r = sStart; r <= sEnd; r++) {
      const d = r - bearCenterRow;
      bearEnergy[r] += bearInject * Math.exp(-(d * d) * invTwoSigmaSq);
    }

    // 3. 计算该时间片的净双极势能（并同时计算势能重心作为引力中枢脊线）
    const col = new Float32Array(rows);
    let weightSum = 0;
    let weightedRowSum = 0;
    for (let r = 0; r < rows; r++) {
      const net = bullEnergy[r] - bearEnergy[r];
      col[r] = net;
      const absNet = Math.abs(net);
      if (absNet > maxAbs) maxAbs = absNet;
      const totalE = bullEnergy[r] + bearEnergy[r];
      if (totalE > 0.05) {
        weightSum += totalE;
        weightedRowSum += totalE * (firstRow + r + 0.5) * step;
      }
    }
    rawSigned[i] = col;

    const rawCenter = weightSum > 0 ? weightedRowSum / weightSum : b.close;
    // 平滑引力中枢脊线，避免剧烈抖动
    runningCenter = i === 0 ? rawCenter : runningCenter * 0.78 + rawCenter * 0.22;
    ridge[i] = runningCenter;
  }

  // 量化到 [-100..+100] 并过滤中低噪点，只在真正高密流动性台阶处发光，不遮挡 K 线
  const columns: Int8Array[] = new Array(n);
  const invMax = 100 / maxAbs;
  for (let i = 0; i < n; i++) {
    const src = rawSigned[i];
    const dst = new Int8Array(rows);
    for (let r = 0; r < rows; r++) {
      const v = src[r] * invMax;
      if (Math.abs(v) < 22) {
        dst[r] = 0;
      } else {
        const sign = v >= 0 ? 1 : -1;
        const norm = Math.min(1, (Math.abs(v) - 18) / 82);
        const boosted = Math.round(Math.pow(norm, 1.05) * 100);
        dst[r] = sign * Math.min(100, Math.round(boosted / 2) * 2);
      }
    }
    columns[i] = dst;
  }

  // 按行水平合并连续同分值网格为矩形渲染段
  const segments: [number, number, number, number][] = [];
  for (let r = 0; r < rows; r++) {
    let runStart = -1;
    let runVal = 0;
    for (let i = 0; i < n; i++) {
      const val = columns[i][r];
      if (val === runVal) continue;
      if (runVal !== 0 && runStart >= 0) {
        segments.push([runStart, i, r, runVal]);
      }
      runStart = val !== 0 ? i : -1;
      runVal = val;
    }
    if (runVal !== 0 && runStart >= 0) {
      segments.push([runStart, n, r, runVal]);
    }
  }

  return { firstRow, rows, step, columns, segments, ridge };
}
