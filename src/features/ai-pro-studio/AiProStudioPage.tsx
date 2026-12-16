import { useState } from 'react';
import { Layers, Plus, Rocket, Sparkles, Store, Workflow } from 'lucide-react';
import { MAX_CONCURRENT_STRATEGIES, useAiProStore } from '@/shared/ai-pro/aiProStore';
import { cn } from '@/shared/lib/cn';
import { MyStrategiesView } from './MyStrategiesView';
import { type CanvasTab, StrategyCanvas } from './StrategyCanvas';
import { type TradeIntent, StrategyChatPanel } from './StrategyChatPanel';
import { StrategyHubView } from './StrategyHubView';

type StudioView = 'studio' | 'hub' | 'running';

export function AiProStudioPage() {
  const strategies = useAiProStore((s) => s.strategies);
  const activeStrategyId = useAiProStore((s) => s.activeStrategyId);
  const deployments = useAiProStore((s) => s.deployments);
  const setActiveStrategy = useAiProStore((s) => s.setActiveStrategy);
  const [intent, setIntent] = useState<TradeIntent>('CHOOSE');

  const [view, setView] = useState<StudioView>('studio');
  const [marked, setMarked] = useState(true);
  const [canvasTab, setCanvasTab] = useState<CanvasTab>('canvas');
  const [annotateNodeId, setAnnotateNodeId] = useState<string | null>(null);

  const activeDeployments = deployments.filter((d) => d.status !== 'DEACTIVATED').length;

  return (
    <main className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-3">
      {/* 顶部工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-ai/15 text-ai ring-1 ring-ai/30">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                AI Pro 策略工作室
                <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                  v2.0
                </span>
              </div>
            </div>
          </div>

          <div className="h-4 w-px bg-border" />

          {/* 三大核心子视图 */}
          <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5">
            <button
              type="button"
              onClick={() => setView('studio')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                view === 'studio'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Workflow className="h-3.5 w-3.5 text-ai" />
              策略画布 & 对话
            </button>
            <button
              type="button"
              onClick={() => setView('hub')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                view === 'hub'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Store className="h-3.5 w-3.5 text-buy" />
              策略广场 Hub
            </button>
            <button
              type="button"
              onClick={() => setView('running')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer font-tabular',
                view === 'running'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Rocket className="h-3.5 w-3.5 text-warning" />
              策略管理中心 ({activeDeployments}/{MAX_CONCURRENT_STRATEGIES})
            </button>
          </div>
        </div>

        <button type="button" onClick={() => setMarked(!marked)} aria-pressed={marked} className="rounded border border-border px-2 py-1 text-xs text-sell">
          {marked ? '隐藏红框标注' : '显示红框标注'}
        </button>
        {/* 右侧：当前策略切换器 + 新建策略 */}
        {view === 'studio' && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Layers className="h-3.5 w-3.5" />
              <select
                value={activeStrategyId}
                onChange={(e) => {
                  setActiveStrategy(e.target.value);
                  setAnnotateNodeId(null);
                }}
                className="max-w-[230px] rounded-lg border border-input bg-muted px-2.5 py-1 text-xs text-foreground"
              >
                {strategies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.version})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setIntent('STRATEGY');
                setAnnotateNodeId(null);
                setCanvasTab('canvas');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium text-foreground ring-1 ring-border hover:bg-accent cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              新建策略
            </button>
          </div>
        )}
      </div>

      {/* 主内容区域 */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {view === 'studio' && (
          <div className="grid h-full min-h-0 grid-cols-1 gap-3 xl:grid-cols-[380px_minmax(0,1fr)]">
            <StrategyChatPanel
              marked={marked}
              intent={intent}
              onIntentChange={setIntent}
              onStarterCreated={() => {
                setAnnotateNodeId(null);
                setCanvasTab('canvas');
              }}
              annotateNodeId={annotateNodeId}
              onClearAnnotate={() => setAnnotateNodeId(null)}
              onJumpToBacktest={() => setCanvasTab('backtest')}
            />
            <StrategyCanvas
              marked={marked}
              activeTab={canvasTab}
              onTabChange={setCanvasTab}
              onAnnotateNode={(nodeId) => setAnnotateNodeId(nodeId)}
              onDeployedToMyStrategies={() => setView('running')}
            />
          </div>
        )}

        {view === 'hub' && (
          <StrategyHubView
            onOpenStudio={() => {
              setCanvasTab('canvas');
              setView('studio');
            }}
          />
        )}
        {view === 'running' && (
          <MyStrategiesView marked={marked}
            onEditStrategy={(strategyId) => {
              setActiveStrategy(strategyId);
              setCanvasTab('canvas');
              setView('studio');
            }}
          />
        )}
      </div>
    </main>
  );
}
