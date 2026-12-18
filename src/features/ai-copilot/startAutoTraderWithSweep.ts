import { flushSync } from 'react-dom';
import { useAutoTraderStore } from './autoTraderStore';

let starting = false;

export async function startAutoTraderWithSweep(button: HTMLElement) {
  if (button.inert) button.inert = false;
  if (starting || useAutoTraderStore.getState().running) return;
  const initial = useAutoTraderStore.getState();
  starting = true;

  let committed = false;
  let fallbackTimer: number | undefined;
  const start = () => {
    if (committed) return;
    committed = true;
    starting = false;
    button.inert = false;
    window.clearTimeout(fallbackTimer);
    const trader = useAutoTraderStore.getState();
    if (!trader.running && trader.goalMode === initial.goalMode && trader.goal === initial.goal) trader.start();
  };

  try {
    const { sweepFrom, sweepPage } = await import('@/components/liquid-glass/glass-sweep');
    const origin = sweepFrom(button, 'center');
    if (
      button.isConnected &&
      sweepPage({
        ...origin,
        keep: undefined,
        under: null,
        tune: { gather: 180, snap: 220, release: 260, rippleRun: 550, run: 850 },
        work: Promise.resolve(),
        change: () => flushSync(start),
      })
    ) {
      // A lost graphics context can interrupt the animation before it commits.
      fallbackTimer = window.setTimeout(start, 900);
      return;
    }
  } catch {
    // Fall back to starting the trader if the optional animation is unavailable.
  }
  start();
}
