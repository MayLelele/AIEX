import { useMemo, useState } from 'react';
import { Activity, BookOpen, Layers, Plus, Rocket, ShieldCheck, Sparkles, Workflow } from 'lucide-react';
import { MAX_CONCURRENT_STRATEGIES, useAiProStore } from '@/shared/ai-pro/aiProStore';
import { cn } from '@/shared/lib/cn';
import { MyStrategiesView } from './MyStrategiesView';
import { type CanvasTab, StrategyCanvas } from './StrategyCanvas';
import { StrategyChatPanel } from './StrategyChatPanel';
import { StrategyHubView } from './StrategyHubView';

export function AiProStudioPage() {
  const strategies = useAiProStore((s) => s.strategies);
  const activeStrategyId = useAiProStore((s) => s.activeStrategyId);
  const deployments = useAiProStore((s) => s.deployments);
  const setActiveStrategy = useAiProStore((s) => s.setActiveStrategy);
  const createBlankStrategy = useAiProStore((s) => s.createBlankStrategy);

  const [canvasTab, setCanvasTab] = useState<CanvasTab>('canvas');
  const [annotateNodeId, setAnnotateNodeId] = useState<string | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);

  const activeStrategy = useMemo(
    () => strategies.find((strategy) => strategy.id === activeStrategyId),
    [strategies, activeStrategyId]
  );
  const activeDeployments = deployments.filter((deployment) => deployment.status !== 'DEACTIVATED').length;
  const runningDeployments = deployments.filter((deployment) => deployment.status === 'RUNNING').length;

  const workflowSteps = [
    { number: '01', title: '创建策略', detail: '示例模板或自然语言', icon: Sparkles, active: true },
    { number: '02', title: '编排与验证', detail: '画布、参数、代码检查', icon: Workflow, active: canvasTab !== 'backtest' },
    { number: '03', title: '历史回测', detail: '时间、币种与风险指标', icon: Activity, active: canvasTab === 'backtest' },
    { number: '04', title: '审批并运行', detail: '模拟盘 / 实盘、账户与资金', icon: Rocket, active: false },
  ];

  return (
    <main className="flex h-full min-h-0 flex-col overflow-y-auto bg-background p-3">
      <div className="mx-auto flex w-full max-w-[1720px] flex-col gap-3 pb-5">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ai/15 text-ai ring-1 ring-ai/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold text-foreground">AI Pro · 策略工作台</h1>
                <span className="rounded bg-ai/10 px-1.5 py-0.5 text-[10px] font-medium text-ai">AI Strategy Studio</span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">从交易想法到策略运行，在一个工作区完成创建、验证、审批与持续管理。</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-2.5 py-1.5">
              <Layers className="h-3.5 w-3.5 text-muted-foreground" />
              <select
                aria-label="选择策略"
                value={activeStrategyId}
                onChange={(event) => {
                  setActiveStrategy(event.target.value);
                  setAnnotateNodeId(null);
                  setCanvasTab('canvas');
                }}
                className="max-w-[230px] bg-transparent text-xs text-foreground outline-none"
              >
                {strategies.map((strategy) => (
                  <option key={strategy.id} value={strategy.id}>{strategy.name} · {strategy.version}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                createBlankStrategy();
                setAnnotateNodeId(null);
                setCanvasTab('canvas');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" /> 新建策略
            </button>
            <button
              type="button"
              onClick={() => setShowTemplates((value) => !value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                showTemplates ? 'border-ai/40 bg-ai/10 text-ai' : 'border-border bg-card text-foreground hover:bg-muted'
              )}
            >
              <BookOpen className="h-3.5 w-3.5" /> {showTemplates ? '收起示例策略' : '浏览示例策略'}
            </button>
          </div>
        </header>

        <section className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-3 lg:grid-cols-4">
          {workflowSteps.map((step, index) => {
            const Icon = step.icon;
            return (
              <div key={step.number} className="flex min-w-0 items-center gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5">
                <div className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ring-1',
                  step.active ? 'bg-ai/15 text-ai ring-ai/30' : 'bg-secondary text-muted-foreground ring-border'
                )}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <span className="font-mono text-[10px] text-muted-foreground">{step.number}</span>{step.title}
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{step.detail}</p>
                </div>
                {index < workflowSteps.length - 1 && <div className="hidden" />}
              </div>
            );
          })}
        </section>

        {showTemplates && (
          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <div>
                <h2 className="text-sm font-semibold text-foreground">策略示例库</h2>
                <p className="text-[11px] text-muted-foreground">先从成熟策略模板开始，再按自己的交易想法修改参数与风控。</p>
              </div>
              <button type="button" onClick={() => setShowTemplates(false)} className="text-xs text-muted-foreground hover:text-foreground">收起</button>
            </div>
            <div className="h-[360px] min-h-0">
              <StrategyHubView onOpenStudio={() => { setShowTemplates(false); setCanvasTab('canvas'); }} />
            </div>
          </section>
        )}

        <section className="grid min-h-[680px] grid-cols-1 gap-3 xl:grid-cols-[minmax(320px,0.78fr)_minmax(0,1.55fr)]">
          <div className="min-h-[620px]">
            <StrategyChatPanel
              annotateNodeId={annotateNodeId}
              onClearAnnotate={() => setAnnotateNodeId(null)}
              onJumpToBacktest={() => setCanvasTab('backtest')}
            />
          </div>
          <div className="min-h-[680px]">
            <StrategyCanvas
              activeTab={canvasTab}
              onTabChange={setCanvasTab}
              onAnnotateNode={setAnnotateNodeId}
              onDeployedToMyStrategies={() => {
                const management = document.getElementById('ai-pro-strategy-management');
                management?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            />
          </div>
        </section>

        <section id="ai-pro-strategy-management" className="scroll-mt-3 overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">策略管理中心</h2>
                <span className="rounded bg-buy/10 px-1.5 py-0.5 text-[10px] text-buy">持续管理</span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">统一查看策略版本、运行状态、账户部署与收益表现。</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <span>运行中 <strong className="font-tabular text-buy">{runningDeployments}</strong></span>
              <span>已部署 <strong className="font-tabular text-foreground">{activeDeployments}/{MAX_CONCURRENT_STRATEGIES}</strong></span>
            </div>
          </div>
          <div className="h-[420px] min-h-0">
            <MyStrategiesView onEditStrategy={(strategyId) => {
              setActiveStrategy(strategyId);
              setCanvasTab('canvas');
              setAnnotateNodeId(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }} />
          </div>
        </section>
      </div>
    </main>
  );
}
