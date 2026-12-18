import { AiCopilotPanel, AutoTraderCard } from '@/features/ai-copilot';
import { TradePanel } from '@/features/trade-panel';

export function TradingControlPanel({ view }: { view: 'auto' | 'aiCopilot' | 'tradePanel' }) {
  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden bg-card">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {view === 'auto' && <AutoTraderCard embedded />}
        {view === 'aiCopilot' && <AiCopilotPanel hideAutoTrader embedded />}
        {view === 'tradePanel' && <TradePanel alwaysExpanded embedded />}
      </div>
    </section>
  );
}
