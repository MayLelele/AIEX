import { useState } from 'react';
import {
  Check,
  FlaskConical,
  Layers,
  Plus,
  Rocket,
  Sparkles,
  Store,
  Workflow,
} from 'lucide-react';
import { MAX_CONCURRENT_STRATEGIES, useAiProStore } from '@/shared/ai-pro/aiProStore';
import { cn } from '@/shared/lib/cn';
import { MyStrategiesView } from './MyStrategiesView';
import {
  StepCreateStrategy,
  type StrategyExecutionType,
} from './StepCreateStrategy';
import { StepDeployApproval } from './StepDeployApproval';
import { StrategyBacktestDrawer } from './StrategyBacktestDrawer';
import { StrategyCanvas } from './StrategyCanvas';
import { StrategyHubView } from './StrategyHubView';

type StudioView = 'studio' | 'hub' | 'running';
type WorkflowStep = 1 | 2 | 3 | 4;

const STEPS: Array<{
  step: WorkflowStep;
  title: string;
  desc: string;
  Icon: typeof Sparkles;
}> = [
  { step: 1, title: '1. 创建策略', desc: '单笔 / 连续分流', Icon: Sparkles },
  { step: 2, title: '2. 策略画布', desc: '可视化节点与调参', Icon: Workflow },
  { step: 3, title: '3. 策略回测', desc: '多维自定义验证', Icon: FlaskConical },
  { step: 4, title: '4. 批准并运行', desc: '模拟运行 · 账户资金', Icon: Rocket },
];

export function AiProStudioPage() {
  const strategies = useAiProStore((s) => s.strategies);
  const activeStrategyId = useAiProStore((s) => s.activeStrategyId);
  const deployments = useAiProStore((s) => s.deployments);
  const setActiveStrategy = useAiProStore((s) => s.setActiveStrategy);

  const [view, setView] = useState<StudioView>('studio');
  const [step, setStep] = useState<WorkflowStep>(1);
  const [executionType, setExecutionType] = useState<StrategyExecutionType>('CONTINUOUS');

  const activeStrategy =
    strategies.find((s) => s.id === activeStrategyId) ?? strategies[0];
  const activeDeployments = deployments.filter((d) => d.status !== 'DEACTIVATED').length;

  function goToStep(next: WorkflowStep) {
    setStep(next);
  }

  return (
    <main className="flex h-full min-h-[620px] min-w-[960px] flex-col gap-2.5 overflow-hidden p-3">
      {/* 顶部工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-ai/15 text-ai ring-1 ring-ai/30">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              AI 策略工作室
              <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                v2.0
              </span>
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
              我的交易策略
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

        {/* 右侧：AI 助手开关 + 当前策略切换器 + 新建策略 */}
        {view === 'studio' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Layers className="h-3.5 w-3.5" />
              <select
                value={activeStrategyId}
                onChange={(e) => {
                  setActiveStrategy(e.target.value);
                  setStep(2);
                }}
                className="max-w-[220px] rounded-lg border border-input bg-muted px-2.5 py-1 text-xs text-foreground"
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
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium text-foreground ring-1 ring-border hover:bg-accent cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              新建策略
            </button>
          </div>
        )}
      </div>

      {/* 四步线性工作流 Stepper（仅在「我的交易策略」视图展示） */}
      {view === 'studio' && (
        <nav
          aria-label="策略创建四步向导"
          className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-2 lg:grid-cols-4"
        >
          {STEPS.map(({ step: sNum, title, desc, Icon }) => {
            const isCurrent = step === sNum;
            const isDone = step > sNum;
            return (
              <button
                key={sNum}
                type="button"
                onClick={() => goToStep(sNum)}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-all cursor-pointer',
                  isCurrent
                    ? 'border-ai bg-ai/10 text-foreground ring-1 ring-ai/30'
                    : isDone
                      ? 'border-buy/30 bg-buy/5 text-foreground hover:border-buy/50'
                      : 'border-transparent bg-muted/40 text-muted-foreground hover:border-border hover:text-foreground'
                )}
              >
                <div
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-md ring-1',
                    isCurrent
                      ? 'bg-ai text-ai-foreground ring-ai'
                      : isDone
                        ? 'bg-buy/15 text-buy ring-buy/30'
                        : 'bg-card text-muted-foreground ring-border'
                  )}
                >
                  {isDone ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{title}</div>
                  <div className="truncate text-[10px] text-muted-foreground">{desc}</div>
                </div>
              </button>
            );
          })}
        </nav>
      )}

      {/* 主内容区域 */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {view === 'studio' && activeStrategy && (
          <div className="min-h-0 h-full overflow-hidden">
            {step === 1 && (
              <StepCreateStrategy
                executionType={executionType}
                onExecutionTypeChange={setExecutionType}
                onProceedToCanvas={() => goToStep(2)}
              />
            )}

            {step === 2 && (
              <StrategyCanvas
                executionType={executionType}
                onBackToCreate={() => goToStep(1)}
                onProceedToBacktest={() => goToStep(3)}
                onProceedToDeploy={() => goToStep(4)}
              />
            )}

            {step === 3 && (
              <StrategyBacktestDrawer
                strategy={activeStrategy}
                onBackToCanvas={() => goToStep(2)}
                onProceedToDeploy={() => goToStep(4)}
              />
            )}

            {step === 4 && (
              <StepDeployApproval
                strategy={activeStrategy}
                executionType={executionType}
                onBackToBacktest={() => goToStep(3)}
                onDeployed={() => setView('running')}
              />
            )}
          </div>
        )}

        {view === 'hub' && (
          <StrategyHubView
            onOpenStudio={() => {
              setStep(2);
              setView('studio');
            }}
          />
        )}

        {view === 'running' && (
          <MyStrategiesView
            marked={false}
            onEditStrategy={(strategyId) => {
              setActiveStrategy(strategyId);
              setStep(2);
              setView('studio');
            }}
          />
        )}
      </div>
    </main>
  );
}
