import { useEffect, useState } from 'react';
import { paperRuleFor, type PaperRule } from '@/shared/ai-pro/paperSignal';
import { createStrategyFromTemplate } from '@/shared/ai-pro/strategyCompiler';
import type { HubTemplate, StrategyBacktestMetrics } from '@/shared/ai-pro/types';
import { fetchCustomBars, simulateDetailedBacktest } from './strategyBacktest';

const DAYS = 90;
const cache = new Map<string, Promise<StrategyBacktestMetrics | null>>();

/** 模板在模拟盘里真正执行的规则；非交易类或现货模板返回 null。 */
export function templateRule(template: HubTemplate): PaperRule | null {
  return template.category === 'TRADING' ? paperRuleFor(createStrategyFromTemplate(template)) : null;
}

function backtest(template: HubTemplate): Promise<StrategyBacktestMetrics | null> {
  const cached = cache.get(template.id);
  if (cached) return cached;
  const task = fetchCustomBars(template.symbol, template.interval, DAYS).then(({ bars, real }) => {
    if (real) return simulateDetailedBacktest(createStrategyFromTemplate(template), bars, true, 10_000, 0.05).metrics;
    // 取不到真实历史时不展示替代数据，下次进入再试
    cache.delete(template.id);
    return null;
  });
  cache.set(template.id, task);
  return task;
}

/** 用币安真实历史回测模板，同一页面会话内只计算一次。 */
export function useTemplateBacktest(template: HubTemplate, enabled: boolean) {
  const [metrics, setMetrics] = useState<StrategyBacktestMetrics | null>(null);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    void backtest(template).then((next) => {
      if (!alive) return;
      setMetrics(next);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [template, enabled]);

  return { metrics, loading };
}
