import { calcPositionSettlement, type Position } from '@/shared/paper-engine/paperStore';
import type { SymbolCode } from '@/shared/binance/types';
import { currentDayPnl, utcDay } from './paperSignal';
import type { AiRiskGuardrails, RiskCode, StrategyDeployment } from './types';

/** 用掉日亏损额度的这个比例后开始预警 */
export const LOSS_WARN_RATIO = 0.8;

export const RISK_LABEL: Record<RiskCode, string> = {
  DAILY_LOSS: '策略日亏损达上限',
  ACCOUNT_LOSS: '账户日亏损达上限',
  DAILY_ENTRIES: '当日开仓次数用完',
  COOLDOWN: '开仓冷却中',
  PRICE_DEVIATION: '价格偏离过大',
  ORDER_SIZE: '超出单笔限额',
  LEVERAGE: '超出杠杆上限',
  WHITELIST: '币种不在白名单',
  PERMISSION: '合约权限未开启',
};

export type PriceOf = (symbol: SymbolCode) => number | undefined;

export interface DayPnl {
  realized: number;
  floating: number;
  total: number;
}

/** 当日盈亏 = 当日已实现 + 当前浮动。浮动按现价平仓并扣双边手续费，与平仓后的已实现口径一致。 */
export function deploymentDayPnl(dep: StrategyDeployment, positions: Position[], priceOf: PriceOf, now = Date.now()): DayPnl {
  const realized = currentDayPnl(dep, now);
  let floating = 0;
  for (const p of positions) {
    if (p.deploymentId !== dep.id) continue;
    const price = priceOf(p.symbol);
    // 行情未就绪时不猜测浮亏
    if (price !== undefined && Number.isFinite(price) && price > 0) floating += calcPositionSettlement(p, price).netRealizedPnl;
  }
  return { realized, floating, total: realized + floating };
}

/** 全部策略实例合计，已停用实例当天的亏损仍计入，避免停用后重开绕过额度。 */
export function accountDayPnl(deps: StrategyDeployment[], positions: Position[], priceOf: PriceOf, now = Date.now()): DayPnl {
  const sum: DayPnl = { realized: 0, floating: 0, total: 0 };
  for (const dep of deps) {
    const d = deploymentDayPnl(dep, positions, priceOf, now);
    sum.realized += d.realized;
    sum.floating += d.floating;
    sum.total += d.total;
  }
  return sum;
}

export function lossLimitOf(dep: StrategyDeployment, guardrails: AiRiskGuardrails): number {
  return Math.min(dep.maxDailyLossUsd, guardrails.maxDailyLossUsd);
}

export interface FrequencyUsage {
  entriesToday: number;
  cooldownLeftMs: number;
}

/** 按策略而非实例统计：重新审批同一策略不会重置次数和冷却。 */
export function frequencyUsage(
  strategyId: string,
  deps: StrategyDeployment[],
  guardrails: AiRiskGuardrails,
  now = Date.now()
): FrequencyUsage {
  let entriesToday = 0;
  let lastTradeAt = 0;
  for (const d of deps) {
    if (d.strategyId !== strategyId) continue;
    if (d.dayEntriesDate === utcDay(now)) entriesToday += d.dayEntries ?? 0;
    lastTradeAt = Math.max(lastTradeAt, d.lastTradeAt ?? 0);
  }
  const cooldownLeftMs = lastTradeAt ? Math.max(0, lastTradeAt + guardrails.cooldownMinutes * 60_000 - now) : 0;
  return { entriesToday, cooldownLeftMs };
}

export interface RiskBlock {
  code: RiskCode;
  message: string;
}

/** 日亏损判断，账户级优先于策略级；审批、恢复、开仓与熔断共用。 */
export function dayLossBlock(
  dep: StrategyDeployment | null,
  ctx: { deployments: StrategyDeployment[]; positions: Position[]; priceOf: PriceOf; guardrails: AiRiskGuardrails; now?: number }
): RiskBlock | null {
  const { deployments, positions, priceOf, guardrails, now = Date.now() } = ctx;
  const account = accountDayPnl(deployments, positions, priceOf, now).total;
  if (account <= -guardrails.maxDailyLossUsd) {
    return { code: 'ACCOUNT_LOSS', message: `全部 AI 策略今日合计亏损 ${(-account).toFixed(2)} U，达到上限 ${guardrails.maxDailyLossUsd} U` };
  }
  if (!dep) return null;
  const own = deploymentDayPnl(dep, positions, priceOf, now).total;
  const limit = lossLimitOf(dep, guardrails);
  if (own <= -limit) {
    return { code: 'DAILY_LOSS', message: `该策略今日亏损 ${(-own).toFixed(2)} U（含浮亏），达到上限 ${limit} U` };
  }
  return null;
}

/** 开仓前的全部硬性校验，返回第一条不满足的规则。 */
export function entryBlock(
  dep: StrategyDeployment,
  ctx: {
    deployments: StrategyDeployment[];
    positions: Position[];
    priceOf: PriceOf;
    guardrails: AiRiskGuardrails;
    futuresAllowed: boolean;
    price: number;
    /** 触发信号的 K 线收盘价；手动开仓没有参考价，不校验偏离 */
    signalPrice?: number;
    now?: number;
  }
): RiskBlock | null {
  const { guardrails: g, price, signalPrice, now = Date.now() } = ctx;
  if (!ctx.futuresAllowed) return { code: 'PERMISSION', message: '全局或子账户未开启合约交易权限' };
  if (!g.symbolWhitelist.includes(dep.symbol)) return { code: 'WHITELIST', message: `${dep.symbol} 不在允许交易的币种白名单中` };
  if (dep.maxLeverage > g.maxLeverage) return { code: 'LEVERAGE', message: `杠杆 ${dep.maxLeverage}x 超出上限 ${g.maxLeverage}x` };
  if (dep.budgetUsd > g.maxSingleOrderUsd) return { code: 'ORDER_SIZE', message: `单笔 ${dep.budgetUsd} U 超出上限 ${g.maxSingleOrderUsd} U` };

  const loss = dayLossBlock(dep, ctx);
  if (loss) return loss;

  const { entriesToday, cooldownLeftMs } = frequencyUsage(dep.strategyId, ctx.deployments, g, now);
  if (g.maxDailyEntries > 0 && entriesToday >= g.maxDailyEntries) {
    return { code: 'DAILY_ENTRIES', message: `该策略今日已开仓 ${entriesToday} 次，达到上限 ${g.maxDailyEntries} 次` };
  }
  if (cooldownLeftMs > 0) {
    return { code: 'COOLDOWN', message: `距上次成交不足 ${g.cooldownMinutes} 分钟，还需等待 ${Math.ceil(cooldownLeftMs / 60_000)} 分钟` };
  }
  if (signalPrice && signalPrice > 0) {
    const deviation = Math.abs(price / signalPrice - 1) * 100;
    if (deviation > g.maxPriceDeviationPct) {
      return { code: 'PRICE_DEVIATION', message: `现价较信号收盘价偏离 ${deviation.toFixed(2)}%，超出上限 ${g.maxPriceDeviationPct}%` };
    }
  }
  return null;
}
