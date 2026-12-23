import { useMemo } from 'react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { useAiProStore } from './aiProStore';
import { utcDay } from './paperSignal';
import { accountDayPnl, deploymentDayPnl, frequencyUsage, lossLimitOf } from './riskGuard';

/** 今日风控用量，随行情实时更新；与引擎调用同一组函数。 */
export function useDailyRisk() {
  const deployments = useAiProStore((s) => s.deployments);
  const guardrails = useAiProStore((s) => s.guardrails);
  const riskEvents = useAiProStore((s) => s.riskEvents);
  const positions = usePaperStore((s) => s.positions);
  const tickers = useMarketStore((s) => s.tickers);

  return useMemo(() => {
    const now = Date.now();
    const priceOf = (symbol: string) => tickers[symbol as keyof typeof tickers]?.lastPrice;
    const today = utcDay(now);
    return {
      account: { ...accountDayPnl(deployments, positions, priceOf, now), limit: guardrails.maxDailyLossUsd },
      byDeployment: new Map(
        deployments.map((d) => [
          d.id,
          {
            ...deploymentDayPnl(d, positions, priceOf, now),
            limit: lossLimitOf(d, guardrails),
            ...frequencyUsage(d.strategyId, deployments, guardrails, now),
          },
        ])
      ),
      events: riskEvents.filter((e) => utcDay(e.at) === today),
    };
  }, [deployments, guardrails, riskEvents, positions, tickers]);
}
