import { useEffect, useMemo, useState } from 'react';
import type { PaperRule } from '@/shared/ai-pro/paperSignal';
import { triggerState } from '@/shared/ai-pro/triggerState';
import { useMarketStore } from '@/shared/binance/marketStore';
import { fetchBinanceCandles } from '@/shared/binance/publicRest';
import type { CandleBar, SymbolCode } from '@/shared/binance/types';

type RuleShape = Pick<PaperRule, 'interval' | 'fast' | 'slow'>;

/** 每分钟取一次 K 线（根数与运行引擎一致），期间用实时价更新距离。 */
export function useTriggerState(symbol: SymbolCode, { interval, fast, slow }: RuleShape) {
  const [bars, setBars] = useState<CandleBar[] | null>(null);
  const [failed, setFailed] = useState(false);
  const livePrice = useMarketStore((s) => s.tickers[symbol]?.lastPrice);

  useEffect(() => {
    const controller = new AbortController();
    setBars(null);
    setFailed(false);
    const load = () =>
      fetchBinanceCandles(symbol, interval, 300, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          setBars(next);
          setFailed(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [symbol, interval]);

  const state = useMemo(
    () => (bars ? triggerState(bars, { interval, fast, slow }, livePrice) : null),
    [bars, interval, fast, slow, livePrice]
  );
  return { state, failed: failed && !bars };
}
