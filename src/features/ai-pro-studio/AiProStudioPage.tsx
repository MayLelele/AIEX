import { Fragment, useState } from 'react';
import { Check, Plus } from 'lucide-react';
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
import { btnGhost, StepperContext } from './studioUi';

type StudioView = 'studio' | 'hub' | 'running';
type WorkflowStep = 1 | 2 | 3 | 4;

const STEPS: Array<{ step: WorkflowStep; title: string }> = [
  { step: 1, title: '创建策略' },
  { step: 2, title: '策略画布' },
  { step: 3, title: '策略回测' },
  { step: 4, title: '批准运行' },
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

  const views: Array<{ id: StudioView; label: string }> = [
    { id: 'studio', label: '我的交易策略' },
    { id: 'hub', label: '策略广场' },
    { id: 'running', label: `策略管理中心 ${activeDeployments}/${MAX_CONCURRENT_STRATEGIES}` },
  ];

  const stepper = (
    <nav
      aria-label="策略创建四步向导"
      className="flex w-full min-w-0 items-center justify-between @2xl/studio:w-auto @2xl/studio:justify-start"
    >
      {STEPS.map(({ step: sNum, title }) => {
        const isCurrent = step === sNum;
        const isDone = step > sNum;
        return (
          <Fragment key={sNum}>
            {sNum > 1 && (
              <span
                aria-hidden
                className={cn(
                  'mx-1.5 h-px min-w-2 flex-1 @2xl/studio:w-6 @2xl/studio:flex-none',
                  step >= sNum ? 'bg-ai' : 'bg-input'
                )}
              />
            )}
            <button
              type="button"
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => setStep(sNum)}
              className={cn(
                'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-1.5 text-xs transition-colors cursor-pointer',
                isCurrent
                  ? 'bg-ai/15 pr-3 font-semibold text-ai'
                  : isDone
                    ? 'text-foreground hover:text-ai'
                    : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <span
                className={cn(
                  'flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold font-tabular',
                  isCurrent
                    ? 'bg-ai text-ai-foreground'
                    : isDone
                      ? 'bg-ai/20 text-ai'
                      : 'bg-secondary text-muted-foreground'
                )}
              >
                {isDone ? <Check className="h-3 w-3" /> : sNum}
              </span>
              <span className={cn(!isCurrent && 'hidden @2xl/studio:inline')}>{title}</span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );

  return (
    <div
      data-strategy-studio
      className="@container/studio flex h-full min-h-0 flex-col overflow-hidden bg-card text-xs"
    >
      {/* 视图切换 + 当前策略 */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 border-b border-border px-4">
        <nav
          aria-label="AI 策略视图"
          className="flex max-w-full gap-5 overflow-x-auto [scrollbar-width:none]"
        >
          {views.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className="h-11 whitespace-nowrap border-b-2 border-transparent text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-ai aria-pressed:text-foreground font-tabular cursor-pointer"
            >
              {label}
            </button>
          ))}
        </nav>

        {view === 'studio' && (
          <div className="flex min-w-0 max-w-full items-center gap-1.5 py-1.5">
            <select
              aria-label="当前策略"
              value={activeStrategyId}
              onChange={(e) => {
                setActiveStrategy(e.target.value);
                setStep(2);
              }}
              className="h-7 min-w-0 max-w-60 rounded-md border border-input bg-card px-2 text-xs text-foreground"
            >
              {strategies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.version})
                </option>
              ))}
            </select>
            <button type="button" onClick={() => setStep(1)} className={btnGhost}>
              <Plus className="h-3.5 w-3.5" />
              新建策略
            </button>
          </div>
        )}
      </header>

      {view === 'studio' && activeStrategy && (
        <StepperContext.Provider value={stepper}>
          {step === 1 && (
            <StepCreateStrategy
              executionType={executionType}
              onExecutionTypeChange={setExecutionType}
              onProceedToCanvas={() => setStep(2)}
            />
          )}

          {step === 2 && (
            <StrategyCanvas
              executionType={executionType}
              onBackToCreate={() => setStep(1)}
              onProceedToBacktest={() => setStep(3)}
              onProceedToDeploy={() => setStep(4)}
            />
          )}

          {step === 3 && (
            <StrategyBacktestDrawer
              strategy={activeStrategy}
              onBackToCanvas={() => setStep(2)}
              onProceedToDeploy={() => setStep(4)}
            />
          )}

          {step === 4 && (
            <StepDeployApproval
              strategy={activeStrategy}
              executionType={executionType}
              onBackToBacktest={() => setStep(3)}
              onDeployed={() => setView('running')}
            />
          )}
        </StepperContext.Provider>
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
  );
}
