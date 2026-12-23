import { closedBars, ema, intervalSeconds, type PaperRule, type SignalSide } from './paperSignal';

export interface TriggerState {
  /** 下一次交叉会产生的方向 */
  side: SignalSide;
  /** 当前 K 线以该价格收盘时恰好触发交叉 */
  triggerPrice: number;
  lastPrice: number;
  /** 现价到触发价的带符号距离，单位 % */
  distancePct: number;
  /** 0–100：按近期单根 K 线的平均波动衡量，现在有多接近触发 */
  proximity: number;
  /** 若当前 K 线以现价收盘就会触发 */
  crossing: boolean;
  nextCloseAt: number;
}

type RuleShape = Pick<PaperRule, 'interval' | 'fast' | 'slow'>;

/**
 * 反解触发价。EMA' = P·w + EMA·(1-w)，令快线等于慢线即可解出收盘价 P，
 * 与运行引擎使用同一套 EMA 和已收盘 K 线，因此不是估算。
 */
export function triggerState(
  bars: Array<{ time: number; close: number }>,
  rule: RuleShape,
  livePrice: number | undefined,
  now = Date.now()
): TriggerState | null {
  const closed = closedBars(bars, rule.interval, now);
  const last = closed.at(-1);
  if (!last || closed.length <= rule.slow) return null;

  const closes = closed.map((b) => b.close);
  const fast = ema(closes, rule.fast);
  const slow = ema(closes, rule.slow);
  const i = closes.length - 1;
  const wf = 2 / (rule.fast + 1);
  const ws = 2 / (rule.slow + 1);
  const triggerPrice = (slow[i] * (1 - ws) - fast[i] * (1 - wf)) / (wf - ws);
  const lastPrice =
    livePrice !== undefined && Number.isFinite(livePrice) && livePrice > 0 ? livePrice : bars[bars.length - 1].close;
  if (!Number.isFinite(triggerPrice) || triggerPrice <= 0) return null;

  const side: SignalSide = fast[i] > slow[i] ? 'SHORT' : 'LONG';
  const distancePct = ((triggerPrice - lastPrice) / lastPrice) * 100;
  const crossing = side === 'LONG' ? lastPrice > triggerPrice : lastPrice < triggerPrice;

  // 以近 50 根的平均单根波动为尺度：同样 1% 的距离，对波动小的标的更远
  let moves = 0;
  for (let k = i - Math.min(50, i) + 1; k <= i; k++) moves += Math.abs(closes[k] / closes[k - 1] - 1) * 100;
  const typicalMove = moves / Math.min(50, i);
  const proximity = crossing
    ? 100
    : typicalMove > 0
      ? Math.round(100 / (1 + Math.abs(distancePct) / (4 * typicalMove)))
      : 0;

  return {
    side,
    triggerPrice,
    lastPrice,
    distancePct,
    proximity,
    crossing,
    nextCloseAt: (last.time + 2 * intervalSeconds[rule.interval]) * 1000,
  };
}
