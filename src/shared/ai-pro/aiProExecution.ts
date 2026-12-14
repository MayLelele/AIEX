import { useEffect, useRef } from 'react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { type OrderSide, usePaperStore } from '@/shared/paper-engine/paperStore';
import { useAiProStore } from './aiProStore';

/**
 * 执行指定 AI Pro 部署策略的开仓指令，真实写入交易台 paperStore 撮合引擎
 */
export function executeDeploymentSignal(
  deploymentId: string,
  forcedSide?: OrderSide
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

  const strategy = aiState.strategies.find((s) => s.id === dep.strategyId);
  const ticker = useMarketStore.getState().tickers[dep.symbol];
  const price = ticker?.lastPrice;
  if (!Number.isFinite(price) || price <= 0) {
    return { ok: false, error: '当前实时行情尚未就绪，请稍候重试' };
  }

  if (dep.budgetUsd > aiState.guardrails.maxSingleOrderUsd) {
    return {
      ok: false,
      error: `预算 ${dep.budgetUsd} U 超出全局单笔风控上限 ${aiState.guardrails.maxSingleOrderUsd} U`,
    };
  }

  const side: OrderSide =
    forcedSide ?? (ticker.priceChangePercent >= 0 ? 'LONG' : 'SHORT');

  const decimals = dep.symbol === 'BTCUSDT' ? 3 : dep.symbol === 'ETHUSDT' ? 2 : 1;
  const priceDecimals = dep.symbol === 'BTCUSDT' ? 1 : dep.symbol === 'ETHUSDT' ? 2 : 3;
  const size = Math.max(
    dep.symbol === 'BTCUSDT' ? 0.002 : dep.symbol === 'ETHUSDT' ? 0.05 : 1,
    Number((dep.budgetUsd / price).toFixed(decimals))
  );

  const exitNode = strategy?.nodes.find((n) => n.id === 'node-exit');
  const slPct = dep.stopLossPct / 100;
  const tpPct =
    Number(exitNode?.params.find((p) => p.key === 'takeProfitPct')?.value ?? dep.stopLossPct * 2.2) /
    100;
  const partialTpEnabled = Boolean(
    exitNode?.params.find((p) => p.key === 'partialTp')?.value ?? true
  );

  const dir = side === 'LONG' ? 1 : -1;
  const stopLoss = Number((price * (1 - dir * slPct)).toFixed(priceDecimals));
  const takeProfit = Number((price * (1 + dir * tpPct)).toFixed(priceDecimals));
  const partialTpPrice = partialTpEnabled
    ? Number((price * (1 + dir * slPct)).toFixed(priceDecimals))
    : undefined;

  const modeLabel = dep.mode === 'LIVE' ? '实盘' : '模拟盘';
  const res = usePaperStore.getState().placeOrder({
    symbol: dep.symbol,
    side,
    type: 'MARKET',
    size,
    leverage: dep.marketType === 'SPOT' ? 1 : dep.maxLeverage,
    executionPrice: price,
    takeProfit,
    stopLoss,
    partialTpPrice,
    source: 'AI_AGENT',
    deploymentId: dep.id,
    strategyName: dep.strategyName,
    aiReason: `[AI Pro · ${modeLabel}] ${dep.strategyName} (${dep.strategyVersion}) · SL ${stopLoss} / TP ${takeProfit}`,
    triggerTitle: `AI Pro 策略画布信号 (${dep.symbol})`,
  });

  if (res.ok) {
    aiState.recordDeploymentTradeOpen(
      dep.id,
      `AI Pro 开仓成交：${dep.strategyName} ${side === 'LONG' ? '做多' : '做空'} ${size} ${dep.symbol} @ ${price}`
    );
  }

  return res;
}

/**
 * 一键平掉指定 AI Pro 部署策略在交易台中的全部持仓与挂单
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
      reason ?? `AI Pro 手动平仓 · ${dep?.strategyName ?? deploymentId}`
    );
  });

  return matchedPositions.length;
}

/**
 * 顶层常驻 Hook：
 * 1) 监听交易台 paperStore 成交记录，将 AI Pro 持仓的止盈/止损/手动平仓净盈亏实时同步回策略与子账户
 * 2) 定时巡检 RUNNING 状态的 AI Pro 策略，在无持仓且未熔断时按实时盘面自动执行开仓
 */
export function useAiProRunner() {
  const syncedTradeIdsRef = useRef<Set<string>>(new Set());
  const lastAutoExecRef = useRef<Record<string, number>>({});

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

    const timer = window.setInterval(() => {
      const aiState = useAiProStore.getState();
      if (aiState.killSwitchActive) return;

      const paper = usePaperStore.getState();
      const now = Date.now();

      for (const dep of aiState.deployments) {
        if (dep.status !== 'RUNNING') continue;
        const hasOpenPos = paper.positions.some((p) => p.deploymentId === dep.id);
        if (hasOpenPos) continue;

        const lastRun = lastAutoExecRef.current[dep.id] ?? 0;
        // 同一部署策略冷却 60 秒后再自动巡检开仓，避免刷单
        if (now - lastRun < 60_000) continue;

        const ticker = useMarketStore.getState().tickers[dep.symbol];
        if (!ticker || !Number.isFinite(ticker.lastPrice) || ticker.lastPrice <= 0) continue;

        // 当 24h 动量明确（|涨跌幅| >= 0.35%）时自动触发一次策略开仓
        if (Math.abs(ticker.priceChangePercent) >= 0.35) {
          lastAutoExecRef.current[dep.id] = now;
          executeDeploymentSignal(dep.id);
        }
      }
    }, 15_000);

    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, []);
}
