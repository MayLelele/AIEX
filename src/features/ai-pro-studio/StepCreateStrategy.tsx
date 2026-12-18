import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Crosshair,
  LayoutTemplate,
  Loader2,
  Repeat,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { HUB_TEMPLATES } from '@/shared/ai-pro/strategyCompiler';
import type { StrategyInterval } from '@/shared/ai-pro/types';
import type { SymbolCode } from '@/shared/binance/types';
import { cn } from '@/shared/lib/cn';

export type StrategyExecutionType = 'ONE_SHOT' | 'CONTINUOUS';
type CreateMode = 'prompt' | 'wizard' | 'template';

interface AiStrategyProposal {
  suggestedName: string;
  symbol: SymbolCode;
  interval: StrategyInterval;
  leverage: number;
  budgetUsd: number;
  stopLossPct: number;
  takeProfitPct: number;
  summary: string;
  compiledPrompt: string;
}

interface StepCreateStrategyProps {
  executionType: StrategyExecutionType;
  onExecutionTypeChange: (type: StrategyExecutionType) => void;
  onProceedToCanvas: () => void;
}

const SYMBOLS: SymbolCode[] = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const INTERVALS: StrategyInterval[] = ['15m', '1h', '4h'];

const STYLE_PRESETS = [
  {
    id: 'conservative',
    label: '稳健风控',
    summary: '3x 杠杆 · 止损 1.2% · 止盈 3%',
    promptTail: '保守稳健风格，3x 杠杆，单笔预算 800 USDT，硬止损 1.2%，止盈 3%，单日最大亏损熔断 300 USDT',
  },
  {
    id: 'balanced',
    label: '均衡趋势',
    summary: '5x 杠杆 · 止损 1.8% · 止盈 5%',
    promptTail: '均衡趋势风格，5x 杠杆，单笔预算 1500 USDT，硬止损 1.8%，止盈 5%，单日最大亏损熔断 500 USDT',
  },
  {
    id: 'aggressive',
    label: '积极波段',
    summary: '10x 杠杆 · 止损 2.5% · 止盈 8%',
    promptTail: '积极波段风格，10x 杠杆，单笔预算 2500 USDT，硬止损 2.5%，止盈 8%，开启 1R 落袋保本',
  },
] as const;

function generateAiStrategyProposal(
  rawPrompt: string,
  executionType: StrategyExecutionType
): AiStrategyProposal {
  const upper = rawPrompt.toUpperCase();
  const symbol: SymbolCode = upper.includes('ETH')
    ? 'ETHUSDT'
    : upper.includes('SOL')
      ? 'SOLUSDT'
      : 'BTCUSDT';
  const coin = symbol.replace('USDT', '');

  const isHedge = /对冲|套保|现货/.test(rawPrompt);
  const isReversion = /反转|震荡|超卖|超买|RSI|抄底/.test(rawPrompt);

  const interval: StrategyInterval = /4h|4小时/i.test(rawPrompt)
    ? '4h'
    : /1h|1小时/i.test(rawPrompt) || isHedge
      ? '1h'
      : '15m';

  const levMatch = rawPrompt.match(/(\d+)\s*[xX倍]/);
  const leverage = levMatch ? Math.min(15, Math.max(1, Number(levMatch[1]))) : isHedge ? 2 : isReversion ? 3 : 5;

  const wanMatch = rawPrompt.match(/(\d+(?:\.\d+)?)\s*万/);
  const uMatch = rawPrompt.match(/(\d+(?:\.\d+)?)\s*[uU]/);
  const mentionedUsd = wanMatch
    ? Math.round(Number(wanMatch[1]) * 10000)
    : uMatch
      ? Math.round(Number(uMatch[1]))
      : 1500;
  // 控制在演示风控单笔上限内，同时保留对冲说明
  const budgetUsd = Math.min(5000, Math.max(200, isHedge ? Math.min(5000, Math.round(mentionedUsd * 0.05)) : mentionedUsd));

  const slMatch = rawPrompt.match(/止损\s*(\d+(?:\.\d+)?)\s*%?/);
  const tpMatch = rawPrompt.match(/止盈\s*(\d+(?:\.\d+)?)\s*%?/);
  const stopLossPct = slMatch ? Number(slMatch[1]) : isHedge ? 1.5 : 1.8;
  const takeProfitPct = tpMatch ? Number(tpMatch[1]) : isHedge ? 4.0 : 5.0;

  const modeLabel = executionType === 'ONE_SHOT' ? '单笔' : '连续';

  if (isHedge) {
    return {
      suggestedName: `${coin} 现货合约动态对冲策略`,
      symbol,
      interval,
      leverage,
      budgetUsd,
      stopLossPct,
      takeProfitPct,
      summary: `针对 ${mentionedUsd.toLocaleString()} U ${coin} 现货仓位，当 ${interval} 周期跌破 EMA20/50 趋势转弱时自动开启 ${leverage}x 永续合约空单对冲下行风险；趋势转强或触发止盈 ${takeProfitPct}% / 止损 ${stopLossPct}% 时自动平仓释放保证金。`,
      compiledPrompt: `构建 ${symbol} ${interval} ${modeLabel}合约对冲策略：EMA20/50 趋势转弱开空对冲，${leverage}x 杠杆，单笔预算 ${budgetUsd} USDT，硬止损 ${stopLossPct}%，止盈 ${takeProfitPct}%，单日最大亏损熔断 600 USDT`,
    };
  }

  if (isReversion) {
    return {
      suggestedName: `${coin} ${interval} 均值回归策略`,
      symbol,
      interval,
      leverage,
      budgetUsd,
      stopLossPct,
      takeProfitPct,
      summary: `在 ${symbol} ${interval} 周期结合 EMA 偏离与 RSI 超买超卖区间捕捉波段反转，采用 ${leverage}x 杠杆、单笔预算 ${budgetUsd} U，严格执行 ${stopLossPct}% 硬止损与 ${takeProfitPct}% 止盈。`,
      compiledPrompt: `构建 ${symbol} ${interval} ${modeLabel}均值回归策略：EMA12/26 与 RSI 过滤，${leverage}x 杠杆，单笔预算 ${budgetUsd} USDT，硬止损 ${stopLossPct}%，止盈 ${takeProfitPct}%`,
    };
  }

  return {
    suggestedName: `${coin} ${interval} 顺势突破策略`,
    symbol,
    interval,
    leverage,
    budgetUsd,
    stopLossPct,
    takeProfitPct,
    summary: `在 ${symbol} ${interval} 周期监听 EMA12/26 趋势交叉信号顺势入场，使用 ${leverage}x 杠杆、单笔预算 ${budgetUsd} U，配置 ${stopLossPct}% 硬止损与 ${takeProfitPct}% 目标止盈。`,
    compiledPrompt: `构建 ${symbol} ${interval} ${modeLabel}趋势策略：EMA12/26 交叉触发，${leverage}x 杠杆，单笔预算 ${budgetUsd} USDT，硬止损 ${stopLossPct}%，止盈 ${takeProfitPct}%`,
  };
}

export function StepCreateStrategy({
  executionType,
  onExecutionTypeChange,
  onProceedToCanvas,
}: StepCreateStrategyProps) {
  const createStarterDraft = useAiProStore((s) => s.createStarterDraft);
  const renameStrategy = useAiProStore((s) => s.renameStrategy);
  const sendPromptToStrategy = useAiProStore((s) => s.sendPromptToStrategy);
  const cloneFromHub = useAiProStore((s) => s.cloneFromHub);

  const [strategyName, setStrategyName] = useState('');
  const [createMode, setCreateMode] = useState<CreateMode>('wizard');
  const [promptInput, setPromptInput] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiProposal, setAiProposal] = useState<AiStrategyProposal | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);

  const [symbol, setSymbol] = useState<SymbolCode>('BTCUSDT');
  const [interval, setInterval] = useState<StrategyInterval>('15m');
  const [styleId, setStyleId] = useState<(typeof STYLE_PRESETS)[number]['id']>('balanced');
  const [selectedTemplateIdx, setSelectedTemplateIdx] = useState<number>(0);

  const modeHint =
    executionType === 'ONE_SHOT'
      ? '单笔交易策略（满足条件仅执行 1 次并自动结束）'
      : '连续交易策略（按周期持续监听信号并自动循环开平仓）';

  function handleAiAutoGenerate() {
    const text = promptInput.trim();
    if (!text || aiGenerating) return;
    setAiGenerating(true);
    window.setTimeout(() => {
      const proposal = generateAiStrategyProposal(text, executionType);
      setAiProposal(proposal);
      if (!strategyName.trim()) {
        setStrategyName(proposal.suggestedName);
      }
      setAiGenerating(false);
    }, 450);
  }

  function createDraftStrategy() {
    const customName = strategyName.trim();

    if (createMode === 'template') {
      const tpl = HUB_TEMPLATES[selectedTemplateIdx] ?? HUB_TEMPLATES[0];
      const created = cloneFromHub(tpl, 'CUSTOMIZE');
      if (customName) renameStrategy(created.id, customName);
      return created;
    }

    const created = createStarterDraft('CUSTOM');
    if (createMode === 'prompt' && promptInput.trim()) {
      const proposal = aiProposal ?? generateAiStrategyProposal(promptInput.trim(), executionType);
      sendPromptToStrategy(proposal.compiledPrompt);
      renameStrategy(created.id, customName || proposal.suggestedName);
    } else {
      const preset = STYLE_PRESETS.find((p) => p.id === styleId) ?? STYLE_PRESETS[1];
      sendPromptToStrategy(
        `构建 ${symbol} ${interval} ${modeHint}：EMA12/26 信号触发，${preset.promptTail}`
      );
      if (customName) {
        renameStrategy(created.id, customName);
      }
    }
    return created;
  }

  function handleSaveDraft() {
    createDraftStrategy();
    setDraftSaved(true);
    window.setTimeout(() => setDraftSaved(false), 3000);
  }

  function handleGenerate() {
    createDraftStrategy();
    onProceedToCanvas();
  }

  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-border bg-card">
      <div className="flex-1 overflow-y-auto px-5 py-6">
        <div className="mx-auto w-full max-w-3xl space-y-6">
          {/* 1. 基础信息：策略名称 + 执行类型 */}
          <section className="space-y-4">
            <div>
              <label
                htmlFor="strategy-name-input"
                className="mb-1.5 block text-xs font-semibold text-foreground"
              >
                策略名称
              </label>
              <input
                id="strategy-name-input"
                type="text"
                value={strategyName}
                onChange={(e) => setStrategyName(e.target.value)}
                placeholder="例如：BTC 15m 顺势突破策略（留空则自动命名）"
                className="w-full rounded-lg border border-input bg-muted/40 px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-ai focus:bg-card focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-foreground">执行类型</div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onExecutionTypeChange('ONE_SHOT')}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer',
                    executionType === 'ONE_SHOT'
                      ? 'border-ai bg-ai/10 ring-1 ring-ai/30'
                      : 'border-border bg-muted/20 hover:border-ring'
                  )}
                >
                  <div
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                      executionType === 'ONE_SHOT'
                        ? 'bg-ai/20 text-ai ring-ai/40'
                        : 'bg-secondary text-muted-foreground ring-border'
                    )}
                  >
                    <Crosshair className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">单笔交易策略</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      触发开仓 1 次后自动结束，不循环
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onExecutionTypeChange('CONTINUOUS')}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all cursor-pointer',
                    executionType === 'CONTINUOUS'
                      ? 'border-ai bg-ai/10 ring-1 ring-ai/30'
                      : 'border-border bg-muted/20 hover:border-ring'
                  )}
                >
                  <div
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                      executionType === 'CONTINUOUS'
                        ? 'bg-ai/20 text-ai ring-ai/40'
                        : 'bg-secondary text-muted-foreground ring-border'
                    )}
                  >
                    <Repeat className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-foreground">连续交易策略</span>
                      <span className="rounded bg-ai/15 px-1.5 py-0.5 text-[10px] font-medium text-ai">
                        推荐
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      按周期持续监听信号，自动循环开平仓
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </section>

          <div className="h-px bg-border" />

          {/* 2. 创建方式（Tab 切换） */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">配置初始策略逻辑</span>
              <div className="inline-flex rounded-lg bg-muted p-0.5">
                {(
                  [
                    { id: 'wizard', label: '参数向导', Icon: SlidersHorizontal },
                    { id: 'prompt', label: '自然语言描述', Icon: Sparkles },
                    { id: 'template', label: '使用模板', Icon: LayoutTemplate },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCreateMode(id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                      createMode === id
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab 1: 参数向导 */}
            {createMode === 'wizard' && (
              <div className="space-y-4 rounded-xl border border-border bg-muted/20 p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 text-[11px] text-muted-foreground">交易标的</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {SYMBOLS.map((sym) => (
                        <button
                          key={sym}
                          type="button"
                          onClick={() => setSymbol(sym)}
                          className={cn(
                            'rounded-lg border py-2 text-xs font-medium transition-colors cursor-pointer font-tabular',
                            symbol === sym
                              ? 'border-ai bg-ai/15 text-ai'
                              : 'border-border bg-card text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {sym.replace('USDT', '')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[11px] text-muted-foreground">K 线周期</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {INTERVALS.map((iv) => (
                        <button
                          key={iv}
                          type="button"
                          onClick={() => setInterval(iv)}
                          className={cn(
                            'rounded-lg border py-2 text-xs font-medium transition-colors cursor-pointer font-tabular',
                            interval === iv
                              ? 'border-ai bg-ai/15 text-ai'
                              : 'border-border bg-card text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {iv}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[11px] text-muted-foreground">风控风格</div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {STYLE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setStyleId(p.id)}
                        className={cn(
                          'rounded-lg border p-3 text-left transition-colors cursor-pointer',
                          styleId === p.id
                            ? 'border-ai bg-ai/15 text-foreground'
                            : 'border-border bg-card text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <div className="text-xs font-semibold">{p.label}</div>
                        <div className="mt-1 text-[10px] opacity-80 font-tabular">{p.summary}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: 自然语言描述 + AI 自动生成策略 */}
            {createMode === 'prompt' && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                <textarea
                  rows={4}
                  value={promptInput}
                  onChange={(e) => {
                    setPromptInput(e.target.value);
                    if (aiProposal) setAiProposal(null);
                  }}
                  placeholder="描述你的持仓或交易想法，例如：我现在现货开仓 10 万 U 的 BTC，给我一个合约对冲策略"
                  className="w-full resize-none rounded-lg border border-input bg-card p-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-ai focus:outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="text-muted-foreground">示例：</span>
                    {[
                      '现货开仓 10 万 U 的 BTC，给我一个合约对冲策略',
                      'ETH 1h RSI 超卖反弹，3x 杠杆，止损 1.5%，止盈 4%',
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setPromptInput(sample);
                          setAiProposal(null);
                        }}
                        className="rounded-md border border-border bg-card px-2 py-1 text-muted-foreground hover:border-ai/40 hover:text-foreground cursor-pointer"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={!promptInput.trim() || aiGenerating}
                    onClick={handleAiAutoGenerate}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ai px-3.5 py-1.5 text-xs font-semibold text-ai-foreground hover:opacity-90 disabled:opacity-45 cursor-pointer"
                  >
                    {aiGenerating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {aiGenerating ? 'AI 生成中...' : 'AI 自动生成策略'}
                  </button>
                </div>

                {/* AI 生成结果预览卡 */}
                {aiProposal && (
                  <div className="rounded-xl border border-ai/40 bg-ai/5 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <CheckCircle2 className="h-4 w-4 text-buy" />
                        AI 已生成策略方案：{aiProposal.suggestedName}
                      </div>
                      <button
                        type="button"
                        onClick={handleAiAutoGenerate}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        重新生成
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                      {aiProposal.summary}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-tabular">
                      <span className="rounded bg-card px-2 py-0.5 text-foreground ring-1 ring-border">
                        标的：{aiProposal.symbol}
                      </span>
                      <span className="rounded bg-card px-2 py-0.5 text-foreground ring-1 ring-border">
                        周期：{aiProposal.interval}
                      </span>
                      <span className="rounded bg-card px-2 py-0.5 text-foreground ring-1 ring-border">
                        杠杆：{aiProposal.leverage}x
                      </span>
                      <span className="rounded bg-card px-2 py-0.5 text-foreground ring-1 ring-border">
                        单笔预算：{aiProposal.budgetUsd} U
                      </span>
                      <span className="rounded bg-card px-2 py-0.5 text-sell ring-1 ring-border">
                        硬止损：-{aiProposal.stopLossPct}%
                      </span>
                      <span className="rounded bg-card px-2 py-0.5 text-buy ring-1 ring-border">
                        目标止盈：+{aiProposal.takeProfitPct}%
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: 使用模板 */}
            {createMode === 'template' && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {HUB_TEMPLATES.slice(0, 3).map((tpl, idx) => {
                  const selected = selectedTemplateIdx === idx;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateIdx(idx)}
                      className={cn(
                        'flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                        selected
                          ? 'border-ai bg-ai/10 ring-1 ring-ai/30'
                          : 'border-border bg-muted/20 hover:border-ring'
                      )}
                    >
                      <div>
                        <div className="text-xs font-semibold text-foreground">{tpl.name}</div>
                        <div className="mt-1 text-[10px] text-muted-foreground font-tabular">
                          {tpl.symbol} · {tpl.interval}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[11px] text-muted-foreground">
                          {tpl.summary}
                        </p>
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2 text-[10px] font-tabular">
                        <span className="text-buy">
                          90日 +{tpl.backtestPreview.return90dPct.toFixed(1)}%
                        </span>
                        <span className="text-muted-foreground">
                          胜率 {tpl.backtestPreview.winRatePct.toFixed(0)}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* 底部操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-5 py-3">
        <div className="text-xs text-muted-foreground">
          {strategyName.trim() ? (
            <>
              策略：<strong className="text-foreground">{strategyName.trim()}</strong> ·{' '}
            </>
          ) : null}
          {executionType === 'ONE_SHOT' ? '单笔交易策略' : '连续交易策略'}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer',
              draftSaved
                ? 'border-buy/40 bg-buy/10 text-buy'
                : 'border-border bg-card text-foreground hover:bg-secondary'
            )}
          >
            {draftSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {draftSaved ? '已保存草稿（可在策略管理中心查看）' : '保存策略草稿'}
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            生成策略画布
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
