import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  Database,
  Save,
  ShieldCheck,
  Sparkles,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import type { CanvasNodeKind, StrategyNode } from '@/shared/ai-pro/types';
import { useMarketStore } from '@/shared/binance/marketStore';
import { openDesk } from '@/shared/layout/deskNavigation';
import { cn, formatPrice } from '@/shared/lib/cn';
import { INERT_PARAMS, RuleSummary } from './RuleSummary';
import type { StrategyExecutionType } from './StepCreateStrategy';
import {
  btnBuy,
  btnGhost,
  btnPrimary,
  btnSecondary,
  Field,
  fieldClass,
  Segmented,
  StepBar,
} from './studioUi';

function NodeIcon({ kind }: { kind: CanvasNodeKind }) {
  if (kind === 'DATA_SOURCE') return <Database className="h-4 w-4" />;
  if (kind === 'SIGNAL') return <Activity className="h-4 w-4" />;
  if (kind === 'AI_RISK_FILTER') return <Bot className="h-4 w-4" />;
  if (kind === 'EXECUTION') return <Zap className="h-4 w-4" />;
  return <ShieldCheck className="h-4 w-4" />;
}

interface StrategyCanvasProps {
  executionType: StrategyExecutionType;
  onBackToCreate: () => void;
  onProceedToBacktest: () => void;
  onProceedToDeploy: () => void;
}

export function StrategyCanvas({
  executionType,
  onBackToCreate,
  onProceedToBacktest,
  onProceedToDeploy,
}: StrategyCanvasProps) {
  const strategies = useAiProStore((s) => s.strategies);
  const activeStrategyId = useAiProStore((s) => s.activeStrategyId);
  const selectedNodeId = useAiProStore((s) => s.selectedNodeId);
  const guardrails = useAiProStore((s) => s.guardrails);
  const setSelectedNode = useAiProStore((s) => s.setSelectedNode);
  const updateNodeParam = useAiProStore((s) => s.updateNodeParam);
  const toggleNodeEnabled = useAiProStore((s) => s.toggleNodeEnabled);
  const renameStrategy = useAiProStore((s) => s.renameStrategy);

  const tickers = useMarketStore((s) => s.tickers);
  const setActiveSymbol = useMarketStore((s) => s.setActiveSymbol);


  const [zoom, setZoom] = useState<number>(100);
  const [dryRunStep, setDryRunStep] = useState<number>(-1);
  const [draftSaved, setDraftSaved] = useState(false);

  const strategy = strategies.find((s) => s.id === activeStrategyId);

  useEffect(() => {
    if (dryRunStep < 0 || !strategy) return;
    if (dryRunStep >= strategy.nodes.length) {
      const done = window.setTimeout(() => setDryRunStep(-1), 600);
      return () => window.clearTimeout(done);
    }
    const timer = window.setTimeout(() => setDryRunStep((s) => s + 1), 380);
    return () => window.clearTimeout(timer);
  }, [dryRunStep, strategy]);

  if (!strategy) return null;

  const selectedNode: StrategyNode =
    strategy.nodes.find((n) => n.id === selectedNodeId) ?? strategy.nodes[0];
  const liveTicker = tickers[strategy.symbol];

  const currentSymbol = strategy.symbol;

  function getNodeRiskWarning(node: StrategyNode): string | null {
    if (node.id === 'node-data') {
      const sym = String(node.params.find((p) => p.key === 'symbol')?.value ?? currentSymbol);
      if (!guardrails.symbolWhitelist.includes(sym as typeof currentSymbol)) {
        return `标的 ${sym} 不在全局风控白名单中`;
      }
    }
    if (node.id === 'node-exec' && node.enabled) {
      const lev = Number(node.params.find((p) => p.key === 'leverage')?.value ?? 1);
      const budget = Number(node.params.find((p) => p.key === 'budgetUsd')?.value ?? 0);
      if (lev > guardrails.maxLeverage) {
        return `杠杆 ${lev}x 超出全局上限 ${guardrails.maxLeverage}x`;
      }
      if (budget > guardrails.maxSingleOrderUsd) {
        return `单笔预算 ${budget}U 超出上限 ${guardrails.maxSingleOrderUsd}U`;
      }
    }
    if (node.id === 'node-exit' && node.enabled) {
      const sl = Number(node.params.find((p) => p.key === 'stopLossPct')?.value ?? 0);
      if (sl <= 0) return '硬止损必须大于 0%';
    }
    return null;
  }

  const selectedWarning = getNodeRiskWarning(selectedNode);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StepBar
        actions={
          <>
            <button type="button" onClick={onBackToCreate} className={cn(btnGhost, 'hidden @2xl/studio:inline-flex')}>
              <ArrowLeft className="h-3.5 w-3.5" />
              上一步
            </button>
            <button
              type="button"
              onClick={() => {
                renameStrategy(strategy.id, strategy.name);
                setDraftSaved(true);
                window.setTimeout(() => setDraftSaved(false), 2500);
              }}
              className={draftSaved ? btnBuy : btnSecondary}
              title="草稿可在策略管理中心查看"
            >
              {draftSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              {draftSaved ? '已保存草稿' : '保存草稿'}
            </button>
            <button type="button" onClick={onProceedToDeploy} className={btnSecondary}>
              <span>
                跳过回测<span className="hidden @2xl/studio:inline">，直接审批</span>
              </span>
            </button>
            <button type="button" onClick={onProceedToBacktest} className={btnPrimary}>
              下一步：策略回测
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </>
        }
      >
        <span className="hidden text-xs text-muted-foreground @4xl/studio:inline">
          {executionType === 'ONE_SHOT' ? '单笔交易' : '连续交易'}
        </span>
        {strategy.needsReapproval && (
          <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
            逻辑已变更 · 需重新审批
          </span>
        )}
      </StepBar>

      {/* 窄面板：参数区固定在下半部，点选节点后无需滚动即可调参 */}
      <div className="flex min-h-0 flex-1 flex-col @3xl/studio:grid @3xl/studio:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-h-0 flex-1 flex-col bg-background/50">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px] text-muted-foreground">
            <button
              type="button"
              onClick={() => {
                setActiveSymbol(strategy.symbol);
                openDesk('chart');
              }}
              className="inline-flex items-center gap-1 font-tabular transition-colors hover:text-foreground cursor-pointer"
              title="在交易台打开图表"
            >
              {strategy.symbol} 现价{' '}
              <strong className={cn(liveTicker?.priceChangePercent >= 0 ? 'text-buy' : 'text-sell')}>
                {formatPrice(liveTicker?.lastPrice, strategy.symbol)}
              </strong>
              <ArrowUpRight className="h-3 w-3" />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDryRunStep(0)}
                disabled={dryRunStep >= 0}
                className={btnGhost}
                title="逐节点高亮模拟策略执行链路"
              >
                <Sparkles className="h-3.5 w-3.5 text-ai" />
                {dryRunStep >= 0 ? '演练中...' : '全链路演练'}
              </button>
              <div className="hidden items-center rounded-md bg-muted p-0.5 font-tabular @md/studio:inline-flex">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(85, z - 10))}
                  className="flex h-6 w-6 items-center justify-center rounded hover:text-foreground cursor-pointer"
                  title="缩小画布"
                  aria-label="缩小画布"
                >
                  <ZoomOut className="h-3 w-3" />
                </button>
                <span className="w-9 text-center">{zoom}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(115, z + 10))}
                  className="flex h-6 w-6 items-center justify-center rounded hover:text-foreground cursor-pointer"
                  title="放大画布"
                  aria-label="放大画布"
                >
                  <ZoomIn className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto px-4 pb-4 pt-1">
            <div
              className="mx-auto flex w-full max-w-xl origin-top flex-col items-center transition-transform duration-150"
              style={{ transform: `scale(${zoom / 100})` }}
            >
              <section aria-label="实际执行规则" className="mb-4 w-full rounded-xl border border-ai/30 bg-ai/5 p-4">
                <h3 className="mb-3 text-[13px] font-semibold text-foreground">模拟盘会这样执行</h3>
                <RuleSummary strategy={strategy} oneShot={executionType === 'ONE_SHOT'} />
              </section>
              {strategy.nodes.map((node, index) => {
                const isSelected = node.id === selectedNode.id;
                const isDryActive = dryRunStep === index;
                const isDryPassed = dryRunStep > index;
                const warn = getNodeRiskWarning(node);
                const edgeColor =
                  isDryPassed || isDryActive ? 'var(--buy)' : node.enabled ? 'var(--ai)' : 'var(--border)';

                return (
                  <div key={node.id} className="flex w-full flex-col items-center">
                    {index > 0 && (
                      <svg width="24" height="22" viewBox="0 0 24 22" aria-hidden="true">
                        <line
                          x1="12"
                          y1="0"
                          x2="12"
                          y2="16"
                          stroke={edgeColor}
                          strokeWidth={isDryActive ? '2.5' : '1.5'}
                          strokeDasharray="4 4"
                          className={node.enabled ? 'flow-edge-live' : undefined}
                        />
                        <polygon points="8.5,15 15.5,15 12,21" fill={edgeColor} />
                      </svg>
                    )}

                    <div
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedNode(node.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedNode(node.id);
                        }
                      }}
                      className={cn(
                        'w-full rounded-xl border bg-card px-3.5 py-3 text-left transition-colors cursor-pointer',
                        isDryActive
                          ? 'border-buy bg-buy/5'
                          : warn
                            ? 'border-sell/70'
                            : isSelected
                              ? 'border-ai'
                              : 'border-border hover:border-ring',
                        !node.enabled && 'opacity-55'
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-secondary',
                            isDryActive || isDryPassed ? 'text-buy' : isSelected ? 'text-ai' : 'text-muted-foreground'
                          )}
                        >
                          <NodeIcon kind={node.kind} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-foreground">
                            <span>
                              {index + 1}. {node.title}
                            </span>
                            {!node.enabled && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                已停用
                              </span>
                            )}
                            {isDryActive && (
                              <span className="rounded bg-buy/15 px-1.5 py-0.5 text-[10px] font-medium text-buy">
                                执行校验中...
                              </span>
                            )}
                            {isDryPassed && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-buy/15 px-1.5 py-0.5 text-[10px] font-medium text-buy">
                                <Check className="h-2.5 w-2.5" />
                                通过
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-muted-foreground font-tabular">
                            {node.subtitle}
                          </div>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground font-tabular">
                        {node.params.filter((p) => !INERT_PARAMS.has(p.key)).slice(0, 4).map((p) => (
                          <span key={p.key}>
                            {p.label}{' '}
                            <span className="font-medium text-foreground">
                              {typeof p.value === 'boolean'
                                ? p.value
                                  ? '开启'
                                  : '关闭'
                                : `${p.value}${p.unit ?? ''}`}
                            </span>
                          </span>
                        ))}
                      </div>

                      {warn && (
                        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-sell">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>风控冲突：{warn}</span>
                        </div>
                      )}

                      {node.annotation && (
                        <div className="mt-2 text-[11px] text-ai">批注指令：{node.annotation}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 参数检查器 */}
        <aside className="flex max-h-[45%] min-h-0 shrink-0 flex-col border-t border-border @3xl/studio:max-h-none @3xl/studio:border-l @3xl/studio:border-t-0">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">{selectedNode.title}</div>
              <div className="text-[11px] text-muted-foreground">参数修改后实时编译</div>
            </div>
            {selectedNode.optional && (
              <button
                type="button"
                aria-pressed={selectedNode.enabled}
                onClick={() => toggleNodeEnabled(strategy.id, selectedNode.id)}
                className={selectedNode.enabled ? btnBuy : btnSecondary}
              >
                {selectedNode.enabled ? '已启用' : '已关闭'}
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {selectedWarning && (
              <div className="mb-3 flex items-start gap-1.5 rounded-md bg-sell/10 p-2.5 text-[11px] text-sell">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{selectedWarning}，请调低参数或在「账户风控」放宽上限。</span>
              </div>
            )}

            <div className="grid gap-3 @md/studio:grid-cols-2 @3xl/studio:grid-cols-1">
              {selectedNode.params.map((param) => (
                <Field
                  key={param.key}
                  label={param.label}
                  extra={INERT_PARAMS.has(param.key) ? <span className="shrink-0 text-warning">暂不参与执行</span> : param.unit}
                >
                  {param.type === 'select' && (
                    <select
                      aria-label={param.label}
                      value={String(param.value)}
                      onChange={(e) => updateNodeParam(strategy.id, selectedNode.id, param.key, e.target.value)}
                      className={fieldClass}
                    >
                      {param.options?.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}

                  {param.type === 'number' && (
                    <input
                      type="number"
                      aria-label={param.label}
                      min={param.min}
                      max={param.max}
                      step={param.step ?? 1}
                      value={Number(param.value)}
                      onChange={(e) =>
                        updateNodeParam(strategy.id, selectedNode.id, param.key, Number(e.target.value))
                      }
                      className={fieldClass}
                    />
                  )}

                  {param.type === 'boolean' && (
                    <Segmented
                      label={param.label}
                      className="flex w-full"
                      value={param.value ? 'on' : 'off'}
                      onChange={(v) => updateNodeParam(strategy.id, selectedNode.id, param.key, v === 'on')}
                      options={[
                        { id: 'on', label: '开启' },
                        { id: 'off', label: '关闭' },
                      ]}
                    />
                  )}
                </Field>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
