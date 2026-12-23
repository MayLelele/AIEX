import { useEffect, useRef } from 'react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { type OrderSide, usePaperStore } from '@/shared/paper-engine/paperStore';
import { entriesExhausted, useAiProStore } from './aiProStore';
import { fetchBinanceCandles } from '@/shared/binance/publicRest';
import type { DecisionOutcome } from './types';
import { closedBars, crossAt, ema, intervalSeconds } from './paperSignal';
import { dayLossBlock, entryBlock, type PriceOf } from './riskGuard';

const priceOf: PriceOf = (symbol) => useMarketStore.getState().tickers[symbol]?.lastPrice;

/**
 * 执行指定 AI 策略部署策略的开仓指令，真实写入交易台 paperStore 撮合引擎
 */
export function executeDeploymentSignal(
  deploymentId: string,
  forcedSide?: OrderSide,
  paperSignalAt?: number,
  signalPrice?: number
): { ok: boolean; error?: string } {
  const aiState = useAiProStore.getState();
  if (aiState.killSwitchActive) {
    return { ok: false, error: '全局紧急熔断已激活，无法开仓' };
  }

  const dep = aiState.deployments.find((d) => d.id === deploymentId);
  if (!dep) return { ok: false, error: '未找到策略部署实例' };
  if (dep.status !== 'RUNNING') {
    return { ok: false, error: '策略未处于运行中状态，请先恢复运行' };
  }

  if (dep.mode !== 'PAPER' || !dep.paperRule || (dep.authorizedUntil ?? 0) <= Date.now()) {
    return { ok: false, error: '此实例没有有效的模拟授权，请重新审批' };
  }
  if (dep.maxEntries && dep.tradesCount >= dep.maxEntries) {
    return { ok: false, error: '单笔策略已用完开仓次数，如需再次运行请重新审批' };
  }
  if (!forcedSide) return { ok: false, error: '缺少开仓方向' };
  const ticker = useMarketStore.getState().tickers[dep.symbol];
  const price = ticker?.lastPrice;
  if (!Number.isFinite(price) || price <= 0 || (paperSignalAt && useMarketStore.getState().status !== 'binance-live')) {
    return { ok: false, error: '当前实时行情尚未就绪，请稍候重试' };
  }

  const block = entryBlock(dep, {
    deployments: aiState.deployments,
    positions: usePaperStore.getState().positions,
    priceOf,
    guardrails: aiState.guardrails,
    futuresAllowed:
      aiState.permissions.allowFuturesTrading &&
      aiState.permissions.futuresConfirmed &&
      aiState.subAccounts.some((a) => a.id === dep.subAccountId && a.allowFutures),
    price,
    signalPrice,
  });
  if (block) {
    aiState.recordRiskEvent({ kind: 'BLOCK', code: block.code, message: block.message, strategyName: dep.strategyName });
    return { ok: false, error: `风控拦截：${block.message}` };
  }

  const side = forcedSide;

  const decimals = dep.symbol === 'BTCUSDT' ? 3 : dep.symbol === 'ETHUSDT' ? 2 : 1;
  const priceDecimals = dep.symbol === 'BTCUSDT' ? 1 : dep.symbol === 'ETHUSDT' ? 2 : 3;
  const scale = 10 ** decimals;
  const size = Math.floor(dep.budgetUsd / price * scale) / scale;
  if (size <= 0) return { ok: false, error: '预算不足以达到最小模拟数量' };
  const slPct = dep.stopLossPct / 100;
  const tpPct = dep.paperRule.takeProfitPct / 100;

  const dir = side === 'LONG' ? 1 : -1;
  const stopLoss = Number((price * (1 - dir * slPct)).toFixed(priceDecimals));
  const takeProfit = Number((price * (1 + dir * tpPct)).toFixed(priceDecimals));
  const res = usePaperStore.getState().placeOrder({
    symbol: dep.symbol,
    side,
    type: 'MARKET',
    size,
    leverage: dep.marketType === 'SPOT' ? 1 : dep.maxLeverage,
    executionPrice: price,
    takeProfit,
    stopLoss,
    source: 'AI_AGENT',
    deploymentId: dep.id,
    strategyName: dep.strategyName,
    aiReason: `[AI 策略 · 模拟盘] ${dep.strategyName} (${dep.strategyVersion}) · SL ${stopLoss} / TP ${takeProfit}`,
    triggerTitle: paperSignalAt ? `EMA 收盘交叉 · ${new Date(paperSignalAt).toLocaleString()}` : '人工触发 · 并非策略信号',
  });

  if (res.ok) {
    aiState.recordDeploymentTradeOpen(
      dep.id,
      `AI 策略开仓成交：${dep.strategyName} ${side === 'LONG' ? '做多' : '做空'} ${size} ${dep.symbol} @ ${price}`
    );
  }

  return res;
}

/**
 * 一键平掉指定 AI 策略部署策略在交易台中的全部持仓与挂单
 */
export function closeDeploymentPositions(deploymentId: string, reason?: string): number {
  const paper = usePaperStore.getState();
  const tickers = useMarketStore.getState().tickers;
  const dep = useAiProStore.getState().deployments.find((d) => d.id === deploymentId);

  paper.openOrders
    .filter((o) => o.deploymentId === deploymentId)
    .forEach((o) => paper.cancelOrder(o.id));

  const matchedPositions = paper.positions.filter((p) => p.deploymentId === deploymentId);
  matchedPositions.forEach((pos) => {
    const px = tickers[pos.symbol]?.lastPrice || pos.entryPrice;
    paper.closePosition(
      pos.id,
      px,
      reason ?? `AI 策略手动平仓 · ${dep?.strategyName ?? deploymentId}`
    );
  });

  return matchedPositions.length;
}

/**
 * 日亏损熔断：账户合计触线时处理全部策略，否则只处理触线的策略。
 * 不依赖 K 线收盘，浮亏触线即生效；已暂停但仍有持仓的策略同样受约束。
 */
function enforceDailyLoss() {
  const ai = useAiProStore.getState();
  if (ai.killSwitchActive || useMarketStore.getState().status !== 'binance-live') return;
  const { guardrails, deployments } = ai;
  const { positions } = usePaperStore.getState();
  const ctx = { deployments, positions, priceOf, guardrails };
  const actionable = deployments.filter(
    (d) => d.status === 'RUNNING' || (guardrails.closeOnDailyLoss && positions.some((p) => p.deploymentId === d.id))
  );
  if (actionable.length === 0) return;

  const stop = (id: string, status: string) => {
    if (status === 'RUNNING') ai.pauseDeployment(id);
    if (guardrails.closeOnDailyLoss) closeDeploymentPositions(id, '日亏损熔断 · 自动平仓');
  };
  const action = guardrails.closeOnDailyLoss ? '已暂停并平仓' : '已暂停，持仓保留';

  const account = dayLossBlock(null, ctx);
  if (account) {
    ai.recordRiskEvent({ kind: 'BREAKER', code: account.code, message: `${account.message}，${actionable.length} 个策略${action}` });
    actionable.forEach((d) => stop(d.id, d.status));
    return;
  }
  for (const dep of actionable) {
    const block = dayLossBlock(dep, ctx);
    if (!block) continue;
    ai.recordRiskEvent({ kind: 'BREAKER', code: block.code, message: `${block.message}，${action}`, strategyName: dep.strategyName });
    stop(dep.id, dep.status);
  }
}

/**
 * 顶层常驻 Hook：
 * 1) 监听交易台 paperStore 成交记录，将 AI 策略持仓的止盈/止损/手动平仓净盈亏实时同步回策略与子账户
 * 2) 每 3 秒检查一次日亏损（含浮亏），触线即熔断
 * 3) 定时巡检 RUNNING 状态的 AI 策略，在无持仓且未熔断时按实时盘面自动执行开仓
 */
export function useAiProRunner() {
  const syncedTradeIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    // 初始化已存在的历史成交 ID，避免重复结算
    usePaperStore.getState().tradeHistory.forEach((t) => syncedTradeIdsRef.current.add(t.id));

    const unsubscribe = usePaperStore.subscribe((state) => {
      for (const trd of state.tradeHistory) {
        if (syncedTradeIdsRef.current.has(trd.id)) continue;
        syncedTradeIdsRef.current.add(trd.id);

        const isClose =
          trd.action === 'CLOSE_LONG' ||
          trd.action === 'CLOSE_SHORT' ||
          trd.action === 'PARTIAL_CLOSE_LONG' ||
          trd.action === 'PARTIAL_CLOSE_SHORT';

        if (isClose && trd.deploymentId && typeof trd.realizedPnl === 'number') {
          useAiProStore
            .getState()
            .recordDeploymentRealizedPnl(
              trd.deploymentId,
              trd.realizedPnl,
              `策略平仓结算：${trd.strategyName ?? trd.symbol} (${trd.note ?? trd.action})`
            );
        }
      }
    });

    let busy = false;
    const controller = new AbortController();
    async function tick() {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        const ai = useAiProStore.getState();
        if (ai.killSwitchActive) return;
        const running = ai.deployments.filter((d) => d.mode === 'PAPER' && d.status === 'RUNNING' && d.paperRule);
        await Promise.all(running.map(async (dep) => {
          const rule = dep.paperRule!;
          if ((dep.authorizedUntil ?? 0) <= Date.now()) { ai.pauseDeployment(dep.id); return; }
          if (entriesExhausted(dep)) { ai.pauseDeployment(dep.id); return; }
          try {
            const bars = closedBars(await fetchBinanceCandles(dep.symbol, rule.interval, 300, controller.signal), rule.interval, Date.now());
            const last = bars.at(-1);
            if (!last || bars.length <= rule.slow || controller.signal.aborted || useMarketStore.getState().status !== 'binance-live') return;
            const closeAt = (last.time + intervalSeconds[rule.interval]) * 1000;
            if (Date.now() - closeAt > 90_000 || !ai.claimPaperBar(dep.id, closeAt)) return;
            const closes = bars.map((bar) => bar.close);
            const fast = ema(closes, rule.fast);
            const slow = ema(closes, rule.slow);
            const i = closes.length - 1;
            const side = crossAt(fast, slow, i);
            const record = (outcome: DecisionOutcome, note?: string) =>
              ai.recordDecision(dep.id, {
                barCloseAt: closeAt, close: closes[i], fast: fast[i], slow: slow[i], outcome, side: side ?? undefined, note,
              });
            if (!side) { record('NO_SIGNAL'); return; }
            const paper = usePaperStore.getState();
            const positions = paper.positions.filter((p) => p.deploymentId === dep.id);
            if (positions.length) {
              const quote = useMarketStore.getState().tickers[dep.symbol]?.lastPrice ?? 0;
              if (quote > 0 && positions.some((p) => p.side !== side)) {
                closeDeploymentPositions(dep.id, '反向 EMA 收盘交叉 · 模拟平仓');
                record('CLOSED');
              } else record('HELD', '已有同向持仓');
              return;
            }
            if (paper.openOrders.some((o) => o.deploymentId === dep.id)) { record('HELD', '已有未成交委托'); return; }
            const res = executeDeploymentSignal(dep.id, side, closeAt, closes[i]);
            record(res.ok ? 'OPENED' : 'BLOCKED', res.error);
          } catch {
            // 断网或数据缺失时不产生替代交易信号。
          }
        }));
      } finally { busy = false; }
    }
    const timer = window.setInterval(() => void tick(), 15_000);
    const lossTimer = window.setInterval(enforceDailyLoss, 3_000);

    return () => {
      controller.abort();
      unsubscribe();
      window.clearInterval(timer);
      window.clearInterval(lossTimer);
    };
  }, []);
}
