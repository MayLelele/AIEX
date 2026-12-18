import { priceDigits } from '../binance/contracts';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SymbolCode } from '@/shared/binance/types';

export type OrderSide = 'LONG' | 'SHORT';
export type OrderType = 'MARKET' | 'LIMIT';
export type OrderSource = 'MANUAL' | 'AI_AGENT';
export type TransferDirection = 'MAIN_TO_AI' | 'AI_TO_MAIN';

/** User-facing explanation captured from the strategy that produced an opening order. */
export interface AiEntryDecision {
  planLabel: string;
  directionEvidence: string[];
  confidence: number;
  plannedEntry: number;
  atrSwingPct: number;
  stopAtrMultiple: number;
  targetR: number;
  invalidation: string;
  sizing: { method: 'hedge'; matchedLeverage: number } | {
    method: 'risk';
    riskBudgetUsd: number;
    marginCapped: boolean;
    baseLeverage: number;
    baseFromModel: boolean;
    tierLeverage: number;
    tierCap: number;
    stopCap: number;
    userCap: number;
  };
  plannedLeverage: number;
}

export interface AccountTransferRecord {
  id: string;
  direction: TransferDirection;
  amount: number;
  timestamp: number;
}

export interface Position {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  size: number; // 币种数量，如 0.5 BTC
  entryPrice: number;
  leverage: number;
  margin: number; // 占用保证金 (USDT)
  takeProfit?: number;
  stopLoss?: number;
  /** 第一阶段分批落袋价（触及后自动平 50% 并将剩余止损移至开仓成本价） */
  partialTpPrice?: number;
  /** 是否已完成分批落袋 50% */
  partialTpTaken?: boolean;
  /** 止损是否已移至保本价（含手续费/资金费率缓冲） */
  breakevenMoved?: boolean;
  /** 触发 1R 落袋保本时的详细数据快照 */
  breakevenInfo?: {
    triggeredAt: number;
    triggerPrice: number;
    closedSize: number;
    closeRatio: number;
    initialMargin: number;
    releasedMargin: number;
    realizedPnl: number;
    fee: number;
  };
  /** 开仓已支付手续费 (USDT)，用于平仓结算净盈亏 */
  openFee?: number;
  source: OrderSource;
  aiReason?: string;
  triggerTitle?: string;
  deploymentId?: string;
  strategyName?: string;
  openedAt: number;
  /** 当前仓位及保护价开始生效的时间（开仓、加仓或移保本）。 */
  effectiveAt?: number;
}

export interface OpenOrder {
  goalExpiresAt?: number;
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  type: 'LIMIT';
  price: number;
  size: number;
  leverage: number;
  takeProfit?: number;
  stopLoss?: number;
  partialTpPrice?: number;
  source: OrderSource;
  aiReason?: string;
  aiDecision?: AiEntryDecision;
  triggerTitle?: string;
  deploymentId?: string;
  strategyName?: string;
  createdAt: number;
}

export interface TradeRecord {
  id: string;
  symbol: SymbolCode;
  action:
    | 'OPEN_LONG'
    | 'OPEN_SHORT'
    | 'PARTIAL_CLOSE_LONG'
    | 'PARTIAL_CLOSE_SHORT'
    | 'CLOSE_LONG'
    | 'CLOSE_SHORT';
  price: number;
  size: number;
  realizedPnl?: number;
  /** 本次成交产生的手续费 (USDT) */
  fee?: number;
  source: OrderSource;
  note?: string;
  timestamp: number;
  /** 可选扩展字段：用于节点流视图串联开仓与平仓链路（向后兼容旧数据） */
  positionId?: string;
  leverage?: number;
  takeProfit?: number;
  stopLoss?: number;
  partialTpPrice?: number;
  aiDecision?: AiEntryDecision;
  triggerTitle?: string;
  deploymentId?: string;
  strategyName?: string;
}

export interface PlaceOrderInput {
  goalExpiresAt?: number;
  symbol: SymbolCode;
  side: OrderSide;
  type: OrderType;
  size: number;
  leverage: number;
  executionPrice: number; // 市价单传入当前市场买一/卖一价，限价单传入委托价
  takeProfit?: number;
  stopLoss?: number;
  partialTpPrice?: number;
  source?: OrderSource;
  aiReason?: string;
  aiDecision?: AiEntryDecision;
  triggerTitle?: string;
  deploymentId?: string;
  strategyName?: string;
  /** 内部标记：限价挂单触价成交按 Maker 费率计费 */
  isMakerFill?: boolean;
}

export type SpotFill = {
  symbol:string; side:'buy'|'sell'; size:number; price:number; time:number;
};
const emptySpot = () => ({cash:10_000, balances:{} as Record<string,number>, fills:[] as SpotFill[]});
interface PaperTradingState {
  aiHalted: boolean;
  spot: ReturnType<typeof emptySpot>;
  tradeSpot: (order: Omit<SpotFill,'time'>, quotedAt:number)=>string | null;
  /** 主账户（资金账户）余额 (USDT)，不直接参与合约撮合，可划转至 AI 交易账户 */
  mainBalance: number;
  /** AI 交易账户可用保证金余额 (USDT)，所有手动与 AI 交易均使用该账户资金 */
  availableBalance: number;
  /** AI 交易账户累计净投入本金基准 (初始 100,000 + 净划入)，用于精确核算收益曲线 */
  aiCapitalBase: number;
  positions: Position[];
  openOrders: OpenOrder[];
  tradeHistory: TradeRecord[];
  transfers: AccountTransferRecord[];
  lastToast: { id: string; message: string; tone: 'emerald' | 'rose' | 'indigo' } | null;

  placeOrder: (input: PlaceOrderInput, filledAt?: number) => { ok: boolean; error?: string };
  partialCloseAndBreakeven: (positionId: string, markPrice: number, ratio?: number, triggeredAt?: number) => void;
  closePosition: (positionId: string, markPrice: number, reason?: string, filledAt?: number) => void;
  cancelOrder: (orderId: string) => void;
  transferFunds: (direction: TransferDirection, amount: number) => { ok: boolean; error?: string };
  onPriceTick: (symbol: SymbolCode, currentPrice: number, tradeTimeMs?: number) => void;
  resetDemoAccount: () => void;
  clearToast: () => void;
}

const INITIAL_MAIN_BALANCE = 500_000;
const INITIAL_BALANCE = 100_000;
export const TRADE_HISTORY_LIMIT = 1_000;
/** 币安 U 本位合约标准费率：吃单 (市价/止损) 0.05%，挂单 (限价) 0.02% */
export const TAKER_FEE_RATE = 0.0005;
export const MAKER_FEE_RATE = 0.0002;
/** 保本止损缓冲：0.12%（覆盖开平双边 0.10% 手续费 + 约 0.02% 资金费率/滑点预留） */
export const BREAKEVEN_BUFFER_RATE = 0.0012;

export function calcBreakevenStop(pos: Pick<Position, 'symbol' | 'side' | 'entryPrice'>) {
  const decimals = priceDigits(pos.symbol, pos.entryPrice);
  const direction = pos.side === 'LONG' ? 1 : -1;
  return +(pos.entryPrice * (1 + direction * BREAKEVEN_BUFFER_RATE)).toFixed(decimals);
}

export function calcOrderMargin(order: Pick<OpenOrder, 'price' | 'size' | 'leverage'>) {
  return (order.price * order.size) / order.leverage;
}

export function calcPositionMetrics(pos: Position, markPrice: number) {
  const effectivePrice = Number.isFinite(markPrice) && markPrice > 0 ? markPrice : pos.entryPrice;
  const direction = pos.side === 'LONG' ? 1 : -1;
  const unrealizedPnl = (effectivePrice - pos.entryPrice) * pos.size * direction;
  const roePercent = pos.margin > 0 ? (unrealizedPnl / pos.margin) * 100 : 0;
  // 简化维持保证金强平估算 (维持保证金率约 0.5%)
  const liqPrice =
    pos.side === 'LONG'
      ? Math.max(0, pos.entryPrice * (1 - 1 / pos.leverage + 0.005))
      : pos.entryPrice * (1 + 1 / pos.leverage - 0.005);

  return { unrealizedPnl, roePercent, liqPrice };
}

export function calcPositionSettlement(position: Position, exitPrice: number) {
  const { unrealizedPnl: grossPnl } = calcPositionMetrics(position, exitPrice);
  const closeFee = +(exitPrice * position.size * TAKER_FEE_RATE).toFixed(4);
  const openFee = position.openFee ?? 0;
  const netRealizedPnl = +(grossPnl - closeFee - openFee).toFixed(4);
  return { grossPnl, closeFee, openFee, netRealizedPnl };
}

export const usePaperStore = create<PaperTradingState>()(
  persist(
    (set, get) => ({
      mainBalance: INITIAL_MAIN_BALANCE,
      spot:emptySpot(),
      availableBalance: INITIAL_BALANCE,
      aiCapitalBase: INITIAL_BALANCE,
      positions: [],
      openOrders: [],
      tradeHistory: [],
      transfers: [],
      aiHalted: false,
      lastToast: null,

      tradeSpot: (order,quotedAt) => {
        const {symbol,side,size,price}=order;
        const time=Date.now();
        if(!Number.isFinite(quotedAt)||time-quotedAt>15000||quotedAt>time) return '现货报价已过期';
        if(!/^[A-Z0-9]+USDT$/.test(symbol)||!['buy','sell'].includes(side)||
          !Number.isFinite(size*price)||price<=0||size<=0||+size.toFixed(8)!==size) return '请输入有效数量，最多 8 位小数';
        const spot=get().spot;
        const held=spot.balances[symbol]??0;
        const amount=+(size*price).toFixed(8);
        if(amount<=0)return '成交金额过小';
        if(side==='buy'&&amount>spot.cash)return '现货可用余额不足';
        if(side==='sell'&&held<size)return '可卖数量不足';
        const sign=side==='buy'?1:-1;
        set({spot:{
          cash:+(spot.cash-sign*amount).toFixed(8),
          balances:{...spot.balances,[symbol]:+(held+sign*size).toFixed(8)},
          fills:[{...order,time},...spot.fills].slice(0,200),
        }});
        return null;
      },

      placeOrder: (input, filledAt = Date.now()) => {
        const {
          symbol,
          side,
          type,
          size,
          leverage,
          executionPrice,
          takeProfit,
          stopLoss,
          partialTpPrice,
          source = 'MANUAL',
          aiReason,
          aiDecision,
          triggerTitle,
          deploymentId,
          strategyName,
          isMakerFill = false,
        } = input;

        if (source === 'AI_AGENT' && get().aiHalted) {
          return { ok: false, error: '账户风控已熔断，无法提交 AI 委托' };
        }
        if (![size, executionPrice, leverage].every(n => Number.isFinite(n) && n > 0)) {
          return { ok: false, error: '请输入有效的委托数量与价格' };
        }

        const notional = size * executionPrice;
        const requiredMargin = notional / leverage;
        const openFee = type === 'LIMIT' ? 0 : +(notional * (isMakerFill ? MAKER_FEE_RATE : TAKER_FEE_RATE)).toFixed(4);
        const state = get();

        if (requiredMargin + openFee > state.availableBalance) {
          return { ok: false, error: '可用演示保证金不足' };
        }

        if (type === 'LIMIT') {
          const newOrder: OpenOrder = {
            id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            symbol,
            side,
            type: 'LIMIT',
            price: executionPrice,
            size,
            leverage,
            takeProfit,
            stopLoss,
            partialTpPrice,
            source,
            aiReason,
            aiDecision,
            triggerTitle,
            deploymentId,
            strategyName,
            goalExpiresAt: input.goalExpiresAt,
            createdAt: Date.now(),
          };
          set({
            availableBalance: state.availableBalance - requiredMargin,
            openOrders: [newOrder, ...state.openOrders],
            lastToast: {
              id: newOrder.id,
              message: `${source === 'AI_AGENT' ? '🤖 AI 挂单' : '限价挂单已提交'} · ${symbol} ${side === 'LONG' ? '开多' : '开空'} @ ${executionPrice}`,
              tone: 'indigo',
            },
          });
          return { ok: true };
        }

        // 市价单立即撮合成交（支持同币种同方向合并均价）
        const existingIdx = state.positions.findIndex(
          (p) => p.symbol === symbol && p.side === side && p.source === source && p.deploymentId === deploymentId
        );

        let nextPositions = [...state.positions];
        let posId: string;
        let resolvedTp = takeProfit;
        let resolvedSl = stopLoss;
        let resolvedTrigger = triggerTitle;

        if (existingIdx >= 0) {
          const prev = nextPositions[existingIdx];
          posId = prev.id;
          resolvedTp = takeProfit ?? prev.takeProfit;
          resolvedSl = stopLoss ?? prev.stopLoss;
          resolvedTrigger = triggerTitle ?? prev.triggerTitle;
          const totalSize = prev.size + size;
          const avgEntry = (prev.entryPrice * prev.size + executionPrice * size) / totalSize;
          nextPositions[existingIdx] = {
            ...prev,
            effectiveAt: filledAt,
            size: totalSize,
            entryPrice: avgEntry,
            margin: prev.margin + requiredMargin,
            openFee: +((prev.openFee ?? 0) + openFee).toFixed(4),
            leverage,
            takeProfit: resolvedTp,
            stopLoss: resolvedSl,
            partialTpPrice: partialTpPrice ?? prev.partialTpPrice,
            source,
            aiReason: aiReason ?? prev.aiReason,
            triggerTitle: resolvedTrigger,
            deploymentId,
            strategyName,
          };
        } else {
          posId = `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          nextPositions = [
            {
              id: posId,
              symbol,
              side,
              size,
              entryPrice: executionPrice,
              leverage,
              margin: requiredMargin,
              openFee,
              takeProfit,
              stopLoss,
              partialTpPrice,
              source,
              aiReason,
              triggerTitle,
              deploymentId,
              strategyName,
              openedAt: filledAt,
              effectiveAt: filledAt,
            },
            ...nextPositions,
          ];
        }

        const record: TradeRecord = {
          id: `trd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          symbol,
          action: side === 'LONG' ? 'OPEN_LONG' : 'OPEN_SHORT',
          price: executionPrice,
          size,
          fee: openFee,
          source,
          note: aiReason,
          aiDecision,
          partialTpPrice,
          timestamp: filledAt,
          positionId: posId,
          leverage,
          takeProfit: resolvedTp,
          stopLoss: resolvedSl,
          triggerTitle: resolvedTrigger,
          deploymentId,
          strategyName,
        };

        set({
          availableBalance: state.availableBalance - requiredMargin - openFee,
          positions: nextPositions,
          tradeHistory: [record, ...state.tradeHistory].slice(0, TRADE_HISTORY_LIMIT),
          lastToast: {
            id: record.id,
            message: `${source === 'AI_AGENT' ? '🤖 AI 策略已成交' : '市价委托已成交'} · ${symbol} ${side === 'LONG' ? '做多' : '做空'} ${size} @ ${executionPrice}`,
            tone: side === 'LONG' ? 'emerald' : 'rose',
          },
        });

        return { ok: true };
      },

      partialCloseAndBreakeven: (positionId, markPrice, ratio = 0.5, triggeredAt = Date.now()) => {
        const state = get();
        const target = state.positions.find((p) => p.id === positionId);
        if (!target || target.partialTpTaken) return;

        const closeRatio = Math.min(0.8, Math.max(0.2, ratio));
        const closedSize = +(target.size * closeRatio).toFixed(6);
        const remainSize = +(target.size - closedSize).toFixed(6);
        if (closedSize <= 0 || remainSize <= 0) return;

        const direction = target.side === 'LONG' ? 1 : -1;
        const grossPnl = (markPrice - target.entryPrice) * closedSize * direction;
        const closeFee = +(markPrice * closedSize * TAKER_FEE_RATE).toFixed(4);
        const totalOpenFee = target.openFee ?? 0;
        const allocatedOpenFee = +(totalOpenFee * closeRatio).toFixed(4);
        const remainOpenFee = +(totalOpenFee - allocatedOpenFee).toFixed(4);
        const realizedPnl = +(grossPnl - closeFee - allocatedOpenFee).toFixed(4);
        const releasedMargin = target.margin * closeRatio;
        const remainMargin = target.margin - releasedMargin;
        const returnedCash = Math.max(0, releasedMargin + grossPnl - closeFee);

        const breakevenStop = calcBreakevenStop(target);

        const record: TradeRecord = {
          id: `trd-${triggeredAt}-${Math.random().toString(36).slice(2, 6)}`,
          symbol: target.symbol,
          action: target.side === 'LONG' ? 'PARTIAL_CLOSE_LONG' : 'PARTIAL_CLOSE_SHORT',
          price: markPrice,
          size: closedSize,
          realizedPnl,
          fee: closeFee,
          source: target.source,
          note: `🛡️ 利润守护者 · 浮盈落袋 ${Math.round(closeRatio * 100)}%（净盈亏含手续费 -${(closeFee + allocatedOpenFee).toFixed(2)}U），剩余止损移至真保本价 ${breakevenStop}`,
          timestamp: triggeredAt,
          positionId: target.id,
          leverage: target.leverage,
          takeProfit: target.takeProfit,
          stopLoss: breakevenStop,
          triggerTitle: target.triggerTitle,
          deploymentId: target.deploymentId,
          strategyName: target.strategyName,
        };

        set({
          availableBalance: state.availableBalance + returnedCash,
          positions: state.positions.map((p) =>
            p.id === positionId
              ? {
                  ...p,
                  effectiveAt: triggeredAt,
                  size: remainSize,
                  margin: remainMargin,
                  openFee: remainOpenFee,
                  stopLoss: breakevenStop,
                  partialTpTaken: true,
                  breakevenMoved: true,
                  breakevenInfo: {
                    triggeredAt,
                    triggerPrice: markPrice,
                    closedSize,
                    closeRatio,
                    initialMargin: target.margin,
                    releasedMargin,
                    realizedPnl,
                    fee: +(closeFee + allocatedOpenFee).toFixed(4),
                  },
                }
              : p
          ),
          tradeHistory: [record, ...state.tradeHistory].slice(0, TRADE_HISTORY_LIMIT),
          lastToast: {
            id: record.id,
            message: `🛡️ 利润守护者 · ${target.symbol} 先落袋 50% (+${realizedPnl.toFixed(2)} U 净利)，剩余已移至真保本`,
            tone: 'emerald',
          },
        });
      },

      closePosition: (positionId, markPrice, reason, filledAt = Date.now()) => {
        const state = get();
        const target = state.positions.find((p) => p.id === positionId);
        if (!target) return;

        const { grossPnl, closeFee, openFee, netRealizedPnl } = calcPositionSettlement(target, markPrice);
        const returnedCash = Math.max(0, target.margin + grossPnl - closeFee);

        const record: TradeRecord = {
          id: `trd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          symbol: target.symbol,
          action: target.side === 'LONG' ? 'CLOSE_LONG' : 'CLOSE_SHORT',
          price: markPrice,
          size: target.size,
          realizedPnl: netRealizedPnl,
          fee: closeFee,
          source: target.source,
          note: `${reason ?? '手动市价平仓'}（双边手续费 -${(closeFee + openFee).toFixed(2)}U）`,
          timestamp: filledAt,
          positionId: target.id,
          leverage: target.leverage,
          takeProfit: target.takeProfit,
          stopLoss: target.stopLoss,
          triggerTitle: target.triggerTitle,
          deploymentId: target.deploymentId,
          strategyName: target.strategyName,
        };

        set({
          availableBalance: state.availableBalance + returnedCash,
          positions: state.positions.filter((p) => p.id !== positionId),
          tradeHistory: [record, ...state.tradeHistory].slice(0, TRADE_HISTORY_LIMIT),
          lastToast: {
            id: record.id,
            message: `${reason ?? '平仓已结算'} · ${target.symbol} 净盈亏 ${netRealizedPnl >= 0 ? '+' : ''}${netRealizedPnl.toFixed(2)} USDT`,
            tone: netRealizedPnl >= 0 ? 'emerald' : 'rose',
          },
        });
      },

      cancelOrder: (orderId) => {
        const state = get();
        const order = state.openOrders.find((o) => o.id === orderId);
        if (!order) return;
        const refundedMargin = calcOrderMargin(order);
        set({
          availableBalance: state.availableBalance + refundedMargin,
          openOrders: state.openOrders.filter((o) => o.id !== orderId),
        });
      },

      transferFunds: (direction, rawAmount) => {
        const amount = +Number(rawAmount).toFixed(2);
        if (!Number.isFinite(amount) || amount <= 0) {
          return { ok: false, error: '请输入大于 0 的划转金额' };
        }
        const state = get();
        if (direction === 'MAIN_TO_AI') {
          if (amount > state.mainBalance) {
            return { ok: false, error: '主账户可用余额不足' };
          }
          const rec: AccountTransferRecord = {
            id: `trf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            direction,
            amount,
            timestamp: Date.now(),
          };
          set({
            mainBalance: +(state.mainBalance - amount).toFixed(2),
            availableBalance: +(state.availableBalance + amount).toFixed(2),
            aiCapitalBase: +(state.aiCapitalBase + amount).toFixed(2),
            transfers: [rec, ...state.transfers].slice(0, 30),
            lastToast: {
              id: rec.id,
              message: `已从主账户划入 ${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT 至 AI 交易账户`,
              tone: 'emerald',
            },
          });
          return { ok: true };
        }

        if (amount > state.availableBalance) {
          return { ok: false, error: 'AI 交易账户空闲可用余额不足（持仓保证金不可划出）' };
        }
        const rec: AccountTransferRecord = {
          id: `trf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          direction,
          amount,
          timestamp: Date.now(),
        };
        set({
          mainBalance: +(state.mainBalance + amount).toFixed(2),
          availableBalance: +(state.availableBalance - amount).toFixed(2),
          aiCapitalBase: +(state.aiCapitalBase - amount).toFixed(2),
          transfers: [rec, ...state.transfers].slice(0, 30),
          lastToast: {
            id: rec.id,
            message: `已从 AI 交易账户划回 ${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT 至主账户`,
            tone: 'indigo',
          },
        });
        return { ok: true };
      },

      onPriceTick: (symbol, currentPrice, tradeTimeMs) => {
        if (!Number.isFinite(currentPrice) || currentPrice <= 0) return;
        if (tradeTimeMs !== undefined && (!Number.isSafeInteger(tradeTimeMs) || tradeTimeMs <= 0)) return;
        const state = get();
        const isStale = (p: Position) => tradeTimeMs !== undefined && tradeTimeMs < (p.effectiveAt ?? p.openedAt);

        // 1. 检查限价挂单是否触价成交
        const triggeredOrders = state.openOrders.filter((o) => {
          if (o.goalExpiresAt !== undefined && Math.max(Date.now(), tradeTimeMs ?? 0) >= o.goalExpiresAt) return false;
          if (o.symbol !== symbol) return false;
          if (tradeTimeMs !== undefined && tradeTimeMs < o.createdAt) return false;
          // 回补期间若用户已经开仓或加仓，不能把更早的限价成交合并到新仓位。
          if (state.positions.some((p) => p.symbol === symbol && p.side === o.side && p.source === o.source && p.deploymentId === o.deploymentId && isStale(p))) return false;
          return o.side === 'LONG' ? currentPrice <= o.price : currentPrice >= o.price;
        });

        if (triggeredOrders.length > 0) {
          triggeredOrders.forEach((ord) => {
            if (!get().openOrders.some(o => o.id === ord.id)) return;
            // 先退回冻结保证金再走市价入仓逻辑
            get().cancelOrder(ord.id);
            get().placeOrder({
              symbol: ord.symbol,
              side: ord.side,
              type: 'MARKET',
              size: ord.size,
              leverage: ord.leverage,
              executionPrice: ord.price,
              takeProfit: ord.takeProfit,
              stopLoss: ord.stopLoss,
              partialTpPrice: ord.partialTpPrice,
              source: ord.source,
              aiReason: ord.aiReason ? `[限价触发] ${ord.aiReason}` : '限价挂单触价成交',
              aiDecision: ord.aiDecision,
              triggerTitle: ord.triggerTitle,
              deploymentId: ord.deploymentId,
              strategyName: ord.strategyName,
              isMakerFill: true,
            }, tradeTimeMs);
          });
        }

        // 2. 检查持仓分批落袋保本、止盈止损与强平
        const latestPositions = get().positions.filter((p) => p.symbol === symbol && !isStale(p));
        latestPositions.forEach((pos) => {
          const { liqPrice } = calcPositionMetrics(pos, currentPrice);
          const slLabel = pos.breakevenMoved ? '🛡️ 触发保本止损 (BE)' : '触发止损 (SL)';

          if (pos.side === 'LONG') {
            if (pos.takeProfit && currentPrice >= pos.takeProfit) {
              get().closePosition(pos.id, currentPrice, '触发止盈 (TP)', tradeTimeMs);
            } else if (pos.partialTpPrice && !pos.partialTpTaken && currentPrice >= pos.partialTpPrice) {
              get().partialCloseAndBreakeven(pos.id, currentPrice, 0.5, tradeTimeMs);
            } else if (pos.stopLoss && currentPrice <= pos.stopLoss) {
              get().closePosition(pos.id, currentPrice, slLabel, tradeTimeMs);
            } else if (currentPrice <= liqPrice) {
              get().closePosition(pos.id, currentPrice, '触发模拟强平', tradeTimeMs);
            }
          } else {
            if (pos.takeProfit && currentPrice <= pos.takeProfit) {
              get().closePosition(pos.id, currentPrice, '触发止盈 (TP)', tradeTimeMs);
            } else if (pos.partialTpPrice && !pos.partialTpTaken && currentPrice <= pos.partialTpPrice) {
              get().partialCloseAndBreakeven(pos.id, currentPrice, 0.5, tradeTimeMs);
            } else if (pos.stopLoss && currentPrice >= pos.stopLoss) {
              get().closePosition(pos.id, currentPrice, slLabel, tradeTimeMs);
            } else if (currentPrice >= liqPrice) {
              get().closePosition(pos.id, currentPrice, '触发模拟强平', tradeTimeMs);
            }
          }
        });
      },

      resetDemoAccount: () => {
        set({
          mainBalance: INITIAL_MAIN_BALANCE,
          spot:emptySpot(),
          availableBalance: INITIAL_BALANCE,
          aiCapitalBase: INITIAL_BALANCE,
          positions: [],
          openOrders: [],
          tradeHistory: [],
          transfers: [],
          lastToast: {
            id: `rst-${Date.now()}`,
            message: '已重置：主账户 500,000 U · AI 交易账户 100,000 U',
            tone: 'indigo',
          },
        });
      },

      clearToast: () => set({ lastToast: null }),
    }),
    {
      name: 'ai-futures-paper-account-v1',
      partialize: (state) => ({
        mainBalance: state.mainBalance,
        spot:state.spot,
        availableBalance: state.availableBalance,
        aiCapitalBase: state.aiCapitalBase,
        positions: state.positions,
        openOrders: state.openOrders,
        tradeHistory: state.tradeHistory,
        transfers: state.transfers,
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<PaperTradingState> | undefined;
        return {
          ...currentState,
          ...persisted,
          // 旧账户的 openedAt 在加仓时不变，利用最近一笔仓位流水恢复保护价生效时间。
          positions: persisted?.positions?.map((pos) => {
            if (pos.effectiveAt !== undefined) return pos;
            const last = persisted.tradeHistory?.find((record) => record.positionId === pos.id);
            return { ...pos, effectiveAt: Math.max(pos.openedAt, last?.timestamp ?? 0, pos.breakevenInfo?.triggeredAt ?? 0) };
          }) ?? currentState.positions,
          mainBalance:
            typeof persisted?.mainBalance === 'number'
              ? persisted.mainBalance
              : INITIAL_MAIN_BALANCE,
          aiCapitalBase:
            typeof persisted?.aiCapitalBase === 'number'
              ? persisted.aiCapitalBase
              : INITIAL_BALANCE,
          transfers: Array.isArray(persisted?.transfers) ? persisted.transfers : [],
        };
      },
    }
  )
);
