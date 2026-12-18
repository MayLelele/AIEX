import { TAKER_FEE_RATE, TRADE_HISTORY_LIMIT, type Position, type OpenOrder, type TradeRecord } from '@/shared/paper-engine/paperStore';

export type TradingGoal = { profit: number; loss: number; perTrade: number };
export const defaultGoal: TradingGoal = { profit: 100, loss: 50, perTrade: 10 };
export function validGoal(goal: TradingGoal) {
  return !!goal && [goal.profit, goal.loss, goal.perTrade].every(n =>
    Number.isFinite(n) && n >= 0.01 && n <= 1e9 && Math.abs(n * 100 - Math.round(n * 100)) < 0.0001)
    && goal.perTrade <= goal.loss;
}

export function dayBounds(now: number) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 1);
  return { start: +start, end: +end };
}

type Book = { positions: Position[]; openOrders: OpenOrder[]; tradeHistory: TradeRecord[] };
type Limits = { dailyLossLimit: number; riskPerTradeUsd: number };

export function goalStatus(goal: TradingGoal, config: Limits, book: Book, day = Date.now()) {
  const { start, end } = dayBounds(day);
  let net = 0, wins = 0, losses = 0, reserved = 0;
  for (const r of book.tradeHistory) {
    if (r.source !== 'AI_AGENT' || r.timestamp < start || r.timestamp >= end || r.realizedPnl === undefined) continue;
    net += r.realizedPnl;
    if (r.realizedPnl > 0) wins++;
    if (r.realizedPnl < 0) losses++;
  }
  net = +net.toFixed(4);
  for (const item of [...book.positions, ...book.openOrders]) {
    if (item.source !== 'AI_AGENT') continue;
    const entry = 'entryPrice' in item ? item.entryPrice : item.price;
    const stop = item.stopLoss;
    if (!stop || stop <= 0 || !Number.isFinite(entry + stop + item.size)) {
      reserved = Infinity;
      break;
    }
    const loss = item.side === 'LONG' ? entry - stop : stop - entry;
    reserved += Math.max(0, loss + (entry + stop) * TAKER_FEE_RATE) * item.size + 0.0001;
  }
  const cap = Math.min(goal.loss, config.dailyLossLimit);
  const remaining = Math.max(0, cap + Math.min(0, net) - reserved);
  const budget = Math.floor(Math.min(goal.perTrade, config.riskPerTradeUsd, remaining) * 100 + 1e-9) / 100;
  const incomplete = book.tradeHistory.length >= TRADE_HISTORY_LIMIT && book.tradeHistory.every(r => r.timestamp >= start);
  const reason = incomplete ? '今日流水达到保留上限，无法核对全天盈亏' : !validGoal(goal) || !(cap > 0) || !Number.isFinite(net + budget) ? '目标参数无效'
    : net >= goal.profit ? '今日盈利已达标' : net <= -cap ? '触及今日亏损上限' : '';
  return { net, wins, losses, remaining, reserved, cap, budget: reason ? 0 : budget, reason, start, end };
}

export function parseGoal(text: string) {
  const q = text.normalize('NFKC').replace(/\s+/g, '').replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1');
  if (!/赚|盈利目标|目标盈利|目标交易|设置目标|交易目标|目标[为是:]?\d/.test(q) || !/\d/.test(q)) return;
  if (/赚了|已赚|复盘|赚多少|赚到没|赚过|赚没/.test(q)) return;
  if (/明天|本周|每周|本月|昨天|昨日|每天|每日|%|万|千|人民币|元|BTC|ETH|SOL|不要|别设置|取消/.test(q)) return null;
  const profit = q.match(/(?:赚取?|盈利目标|目标盈利|设置目标|交易目标|目标交易|盈利|目标)(?:为|是|到|个|设为|[:=])?(\d+(?:\.\d+)?)/);
  const single = q.match(/单笔(?:最大|最多)?(?:亏损?|风险|止损)?(?:为|[:=])?(\d+(?:\.\d+)?)/);
  const loss = q.replace(single?.[0] ?? '', '').match(/(?:亏损?|止损|亏损上限|风险预算|日亏损上限)(?:为|是|[:=])?(\d+(?:\.\d+)?)/);
  if (profit && !loss && q.match(/\d+(?:\.\d+)?/g)?.length === 1 && !/亏|止损|风险/.test(q)) {
    return { profit: +profit[1], loss: 0, perTrade: 0 };
  }
  if (!profit || !loss || (q.match(/\d+(?:\.\d+)?/g)?.length ?? 0) !== (single ? 3 : 2)) return null;
  const goal = { profit: +profit[1], loss: +loss[1], perTrade: single ? +single[1] : Math.min(10, +loss[1]) };
  return validGoal(goal) ? goal : null;
}
