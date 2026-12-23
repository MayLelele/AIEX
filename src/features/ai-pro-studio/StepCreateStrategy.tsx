import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  LayoutTemplate,
  Loader2,
  Save,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import {
  compilePromptIntoStrategy,
  createStrategyFromTemplate,
  createStrategyStarter,
  HUB_TEMPLATES,
} from '@/shared/ai-pro/strategyCompiler';
import type { StrategyInterval } from '@/shared/ai-pro/types';
import type { SymbolCode } from '@/shared/binance/types';
import { fetchBinancePublicJson } from '@/shared/binance/publicRest';
import { useMarketStore } from '@/shared/binance/marketStore';
import { cn, formatPrice } from '@/shared/lib/cn';
import { CoinBadge } from './CoinBadge';
import { StrategyPreviewCard } from './StrategyPreviewCard';
import { buildProposal, type AiStrategyProposal } from './strategyProposal';
import { TemplateReturn } from './TemplateStats';
import { TriggerHint } from './TriggerMeter';
import { btnBuy, btnPrimary, btnSecondary, choiceClass, Segmented, StepBar } from './studioUi';

export type StrategyExecutionType = 'ONE_SHOT' | 'CONTINUOUS';
type CreateMode = 'prompt' | 'wizard' | 'template';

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
    leverage: 3,
    sl: 1.2,
    tp: 3,
    promptTail: '保守稳健风格，3x 杠杆，单笔预算 800 USDT，硬止损 1.2%，止盈 3%，单日最大亏损熔断 300 USDT',
  },
  {
    id: 'balanced',
    label: '均衡趋势',
    leverage: 5,
    sl: 1.8,
    tp: 5,
    promptTail: '均衡趋势风格，5x 杠杆，单笔预算 1500 USDT，硬止损 1.8%，止盈 5%，单日最大亏损熔断 500 USDT',
  },
  {
    id: 'aggressive',
    label: '积极波段',
    leverage: 10,
    sl: 2.5,
    tp: 8,
    promptTail: '积极波段风格，10x 杠杆，单笔预算 2500 USDT，硬止损 2.5%，止盈 8%，开启 1R 落袋保本',
  },
] as const;

const PINE_SAMPLE = `//@version=5
strategy("EMA Cross", overlay=true)
fastLen = input.int(20, "Fast")
slowLen = input.int(50, "Slow")
stopLoss = input.float(2.0, "Stop %")
takeProfit = input.float(6.0, "Take %")
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
rsi = ta.rsi(close, 14)
if ta.crossover(fast, slow) and rsi < 70
    strategy.entry("Long", strategy.long)`;

const SAMPLES = [
  { label: 'ETH 1h 趋势', text: 'ETH 1h，EMA20 上穿 EMA50 做多，3x 杠杆，每次 1000U，止损 1.5%，止盈 4%' },
  { label: '现货对冲', text: '现货开仓 10 万 U 的 BTC，给我一个合约对冲策略' },
  { label: '粘贴 Pine Script', text: PINE_SAMPLE },
];

export function StepCreateStrategy({
  executionType,
  onExecutionTypeChange,
  onProceedToCanvas,
}: StepCreateStrategyProps) {
  const createStarterDraft = useAiProStore((s) => s.createStarterDraft);
  const renameStrategy = useAiProStore((s) => s.renameStrategy);
  const sendPromptToStrategy = useAiProStore((s) => s.sendPromptToStrategy);
  const cloneFromHub = useAiProStore((s) => s.cloneFromHub);

  const tickers = useMarketStore((s) => s.tickers);
  const [changes, setChanges] = useState<Partial<Record<SymbolCode, number>>>({});

  // 行情仓库只为当前交易对加载 24h 涨跌，这里补齐三个标的；失败时显示 --
  useEffect(() => {
    const controller = new AbortController();
    for (const id of SYMBOLS) {
      fetchBinancePublicJson<{ priceChangePercent: string }>(
        `/fapi/v1/ticker/24hr?symbol=${id}`,
        controller.signal
      )
        .then((t) => {
          if (!controller.signal.aborted) setChanges((c) => ({ ...c, [id]: Number(t.priceChangePercent) }));
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, []);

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
      const proposal = buildProposal(text, executionType === 'ONE_SHOT');
      setAiProposal(proposal);
      setAiGenerating(false);
    }, 450);
  }

  /** 向导 / 自然语言两种方式最终提交给编译器的文本；预览与创建共用，保证所见即所得。 */
  const starterPrompt = useMemo(() => {
    if (createMode === 'template') return '';
    if (createMode === 'prompt') {
      const text = promptInput.trim();
      if (text) return (aiProposal ?? buildProposal(text, executionType === 'ONE_SHOT')).compiledPrompt;
    }
    const preset = STYLE_PRESETS.find((p) => p.id === styleId) ?? STYLE_PRESETS[1];
    return `构建 ${symbol} ${interval} ${modeHint}：EMA12/26 信号触发，${preset.promptTail}`;
  }, [createMode, promptInput, aiProposal, executionType, styleId, symbol, interval, modeHint]);

  const awaitingPrompt = createMode === 'prompt' && !promptInput.trim();

  const preview = useMemo(
    () =>
      createMode === 'template'
        ? createStrategyFromTemplate(HUB_TEMPLATES[selectedTemplateIdx] ?? HUB_TEMPLATES[0])
        : compilePromptIntoStrategy(createStrategyStarter('CUSTOM'), starterPrompt).updated,
    [createMode, selectedTemplateIdx, starterPrompt]
  );
  const previewName =
    strategyName.trim() ||
    (createMode === 'template'
      ? preview.name
      : createMode === 'prompt' && !awaitingPrompt
        ? (aiProposal ?? buildProposal(promptInput.trim(), executionType === 'ONE_SHOT')).suggestedName
        : '我的 AI 策略');

  function createDraftStrategy() {
    const customName = strategyName.trim();

    if (createMode === 'template') {
      const tpl = HUB_TEMPLATES[selectedTemplateIdx] ?? HUB_TEMPLATES[0];
      const created = cloneFromHub(tpl, 'CUSTOMIZE');
      if (customName) renameStrategy(created.id, customName);
      return created;
    }

    const created = createStarterDraft('CUSTOM');
    sendPromptToStrategy(starterPrompt);
    if (createMode === 'prompt' && promptInput.trim()) {
      renameStrategy(created.id, previewName);
    } else if (customName) {
      renameStrategy(created.id, customName);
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
    <div className="flex min-h-0 flex-1 flex-col">
      <StepBar
        actions={
          <>
            <button
              type="button"
              onClick={handleSaveDraft}
              className={draftSaved ? btnBuy : btnSecondary}
              title="草稿可在策略管理中心查看"
            >
              {draftSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              {draftSaved ? '已保存草稿' : '保存草稿'}
            </button>
            <button type="button" onClick={handleGenerate} className={btnPrimary}>
              生成策略画布
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-5 @3xl/studio:grid-cols-[minmax(0,1fr)_340px] @3xl/studio:px-6 @3xl/studio:py-7 @5xl/studio:grid-cols-[minmax(0,1fr)_400px] @5xl/studio:gap-10">
          <div className="min-w-0 space-y-6">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-foreground">创建你的 AI 策略</h2>
              <p className="mt-1 text-[13px] text-muted-foreground">选好标的和风险偏好，生成后可在画布里逐项修改。</p>
            </div>

            {/* 创建方式 */}
            <div role="group" aria-label="创建方式" className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-background/60 p-1">
              {(
                [
                  { id: 'wizard', label: '参数向导', Icon: SlidersHorizontal },
                  { id: 'prompt', label: '自然语言', Icon: Sparkles },
                  { id: 'template', label: '使用模板', Icon: LayoutTemplate },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={createMode === id}
                  onClick={() => setCreateMode(id)}
                  className="flex h-9 items-center justify-center gap-2 rounded-lg text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-ai/15 aria-pressed:text-ai cursor-pointer"
                >
                  <Icon className={cn('h-4 w-4', createMode === id && 'text-ai')} />
                  {label}
                </button>
              ))}
            </div>

            {createMode === 'wizard' && (
              <>
                <Group title="交易标的">
                  <div className="grid grid-cols-3 gap-2 @lg/studio:gap-3">
                    {SYMBOLS.map((id) => {
                      const change = changes[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={symbol === id}
                          onClick={() => setSymbol(id)}
                          className={cn(choiceClass(symbol === id), 'min-w-0 p-3 @lg/studio:p-4')}
                        >
                          <span className="flex items-center gap-2">
                            <CoinBadge symbol={id} className="size-6" />
                            <span className="text-sm font-semibold text-foreground">{id.replace('USDT', '')}</span>
                          </span>
                          <span className="mt-3 block truncate text-sm font-semibold text-foreground font-tabular @lg/studio:text-base">
                            {formatPrice(tickers[id]?.lastPrice, id)}
                          </span>
                          <span
                            className={cn(
                              'mt-0.5 block text-xs font-tabular',
                              change === undefined ? 'text-muted-foreground' : change >= 0 ? 'text-buy' : 'text-sell'
                            )}
                          >
                            {change === undefined ? '--' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}
                          </span>
                          <TriggerHint symbol={id} rule={{ interval, fast: 12, slow: 26 }} />
                        </button>
                      );
                    })}
                  </div>
                </Group>

                <Group title="风险偏好">
                  <div className="grid gap-2 @lg/studio:grid-cols-3 @lg/studio:gap-3">
                    {STYLE_PRESETS.map((p) => {
                      const selected = styleId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setStyleId(p.id)}
                          className={cn(choiceClass(selected), 'p-4')}
                        >
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-semibold text-foreground">{p.label}</span>
                            <span
                              className={cn(
                                'text-lg font-semibold tracking-tight font-tabular',
                                selected ? 'text-ai' : 'text-foreground'
                              )}
                            >
                              {p.leverage}x
                            </span>
                          </span>
                          {/* 红绿长度即止损与止盈幅度，三档共用同一刻度 */}
                          <span className="mt-3 flex h-1.5 gap-0.5">
                            <span className="rounded-full bg-sell" style={{ width: `${(p.sl / 10.5) * 100}%` }} />
                            <span className="rounded-full bg-buy" style={{ width: `${(p.tp / 10.5) * 100}%` }} />
                          </span>
                          <span className="mt-2 flex justify-between text-xs font-tabular">
                            <span className="text-sell">止损 {p.sl}%</span>
                            <span className="text-buy">止盈 {p.tp}%</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </Group>
              </>
            )}

            {createMode === 'prompt' && (
              <div>
                <div className="rounded-xl border border-input bg-card transition-colors focus-within:border-ai">
                  <textarea
                    rows={6}
                    aria-label="策略描述"
                    value={promptInput}
                    onChange={(e) => {
                      setPromptInput(e.target.value);
                      if (aiProposal) setAiProposal(null);
                    }}
                    placeholder="描述你的交易想法，或粘贴 TradingView 的 Pine Script 代码"
                    className="block w-full resize-none bg-transparent px-4 pt-4 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <div className="flex justify-end p-3">
                    <button
                      type="button"
                      disabled={!promptInput.trim() || aiGenerating}
                      onClick={handleAiAutoGenerate}
                      className={cn(btnSecondary, 'bg-ai/15 text-ai hover:bg-ai/25')}
                    >
                      {aiGenerating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {aiGenerating ? '解析中...' : aiProposal ? '重新解析' : '解析为规则'}
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {SAMPLES.map(({ label, text }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setPromptInput(text);
                        setAiProposal(null);
                      }}
                      className="rounded-full border border-border px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {aiProposal && (
                  <div className="mt-5">
                    <h3 className="mb-2.5 text-[13px] font-medium text-foreground">
                      {aiProposal.source === 'PINE' ? '从 Pine Script 识别到' : '从描述中识别到'}
                    </h3>
                    <dl className="grid grid-cols-2 gap-2 font-tabular @md/studio:grid-cols-4">
                      {aiProposal.fields.map((f) => (
                        <div
                          key={f.label}
                          className={cn('min-w-0 rounded-lg border px-3 py-2', f.stated ? 'border-ai/40 bg-ai/5' : 'border-dashed border-input')}
                        >
                          <dt className="flex justify-between gap-1 text-[11px] text-muted-foreground">
                            {f.label}
                            {!f.stated && <span>默认</span>}
                          </dt>
                          <dd className="mt-0.5 truncate text-sm font-semibold text-foreground">{f.value}</dd>
                        </div>
                      ))}
                    </dl>
                    {aiProposal.ignored.length > 0 && (
                      <div className="mt-3 rounded-lg bg-warning/10 px-3 py-2.5 text-xs">
                        <p className="font-medium text-warning">以下内容没有照原样采用</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-foreground">
                          {aiProposal.ignored.map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {createMode === 'template' && (
              <div className="space-y-2">
                {HUB_TEMPLATES.slice(0, 3).map((tpl, idx) => (
                  <button
                    key={tpl.id}
                    type="button"
                    aria-pressed={selectedTemplateIdx === idx}
                    onClick={() => setSelectedTemplateIdx(idx)}
                    className={cn(choiceClass(selectedTemplateIdx === idx), 'flex w-full items-center gap-4 p-4')}
                  >
                    <CoinBadge symbol={tpl.symbol} className="size-9" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">{tpl.name}</span>
                      <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                        {tpl.summary}
                      </span>
                    </span>
                    <TemplateReturn template={tpl} />
                  </button>
                ))}
              </div>
            )}

            <div className="grid gap-6 @lg/studio:grid-cols-2 @lg/studio:gap-3">
              {createMode === 'wizard' && (
                <Group title="K 线周期">
                  <Segmented
                    size="lg"
                    label="K 线周期"
                    className="flex w-full"
                    value={interval}
                    onChange={setInterval}
                    options={INTERVALS.map((id) => ({ id, label: id }))}
                  />
                </Group>
              )}
              <Group title="执行方式">
                <Segmented
                  size="lg"
                  label="执行方式"
                  className="flex w-full"
                  value={executionType}
                  onChange={onExecutionTypeChange}
                  options={[
                    { id: 'CONTINUOUS', label: '连续交易' },
                    { id: 'ONE_SHOT', label: '单笔交易' },
                  ]}
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  {executionType === 'ONE_SHOT' ? '触发开仓 1 次后自动结束' : '持续监听信号，自动循环开平仓'}
                </p>
              </Group>
            </div>
          </div>

          <aside className="min-w-0 @3xl/studio:sticky @3xl/studio:top-0 @3xl/studio:self-start">
            <StrategyPreviewCard
              strategy={preview}
              name={strategyName}
              namePlaceholder={previewName}
              onNameChange={setStrategyName}
              oneShot={executionType === 'ONE_SHOT'}
              pending={awaitingPrompt}
            />
            <p className="mt-3 text-center text-[11px] text-muted-foreground">
              生成画布不会下单，回测并批准后才在模拟盘运行
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-2.5 text-[13px] font-medium text-foreground">{title}</h3>
      {children}
    </section>
  );
}
