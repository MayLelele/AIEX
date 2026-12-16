import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Cpu,
  FlaskConical,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import type { StrategyInterval } from '@/shared/ai-pro/types';
import type { SymbolCode } from '@/shared/binance/types';
import { cn } from '@/shared/lib/cn';
import { useDeepSeekStore } from '@/shared/llm/deepseekStore';
import { SinglePaperOrder } from './SinglePaperOrder';

const QUICK_PROMPTS = [
  '调整为保守稳健风控，5x 杠杆，硬止损 1.2%，止盈 3.5%',
  '切换到 ETHUSDT 15m 周期，EMA12/26，单笔预算 1500 USDT，开启 1R 分批保本',
  '把单日最大亏损熔断收紧到 400 USDT，AI 最低置信度提高到 80%',
  '改为 SOLUSDT 4h 现货策略，无杠杆，单笔预算 800 USDT，止盈 8%',
];

const STYLE_PRESETS = [
  {
    id: 'trend',
    label: '趋势突破',
    suffix: 'EMA12/26 顺势突破，10x 杠杆，单笔预算 2000 USDT，止损 1.8%，止盈 5.0%，开启 1R 分批保本',
  },
  {
    id: 'reversion',
    label: '均值回归',
    suffix: 'RSI<30 超卖回归，5x 杠杆，单笔预算 1500 USDT，止损 1.2%，止盈 3.0%，限价挂单',
  },
  {
    id: 'conservative',
    label: '稳健现货',
    suffix: '现货无杠杆，单笔预算 1000 USDT，止损 2.0%，止盈 6.5%，单日最大亏损 300 USDT',
  },
] as const;

export type TradeIntent = 'CHOOSE' | 'SINGLE' | 'STRATEGY';

interface StrategyChatPanelProps {
  intent: TradeIntent;
  onIntentChange: (intent: TradeIntent) => void;
  onStarterCreated: () => void;
  annotateNodeId: string | null;
  onClearAnnotate: () => void;
  onJumpToBacktest?: () => void;
  marked: boolean;
}

export function StrategyChatPanel({
  intent,
  onIntentChange,
  onStarterCreated,
  annotateNodeId,
  onClearAnnotate,
  onJumpToBacktest,
  marked,
}: StrategyChatPanelProps) {
  const activeStrategyId = useAiProStore((s) => s.activeStrategyId);
  const strategies = useAiProStore((s) => s.strategies);
  const chatMessages = useAiProStore((s) => s.chatMessages);
  const sendPromptToStrategy = useAiProStore((s) => s.sendPromptToStrategy);
  const runAutomatedCodeCheck = useAiProStore((s) => s.runAutomatedCodeCheck);
  const deepSeekReady = useDeepSeekStore(
    (s) => s.enabled && s.apiKey.trim().length > 0
  );

  const [input, setInput] = useState('');
  const createStarterDraft = useAiProStore((s) => s.createStarterDraft);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderSymbol, setBuilderSymbol] = useState<SymbolCode>('BTCUSDT');
  const [builderInterval, setBuilderInterval] = useState<StrategyInterval>('1h');
  const [builderStyle, setBuilderStyle] = useState<(typeof STYLE_PRESETS)[number]['id']>('trend');
  const scrollRef = useRef<HTMLDivElement>(null);

  const activeStrategy = strategies.find((s) => s.id === activeStrategyId);
  const targetNode = activeStrategy?.nodes.find((n) => n.id === annotateNodeId);
  const messages = chatMessages.filter((m) => m.strategyId === activeStrategyId);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, activeStrategyId]);

  function handleSend(text?: string) {
    const content = (text ?? input).trim();
    if (!content || intent !== 'STRATEGY') return;
    sendPromptToStrategy(content, annotateNodeId ?? undefined);
    setInput('');
    if (annotateNodeId) onClearAnnotate();
  }

  function openStarter(kind: 'EXAMPLE' | 'CUSTOM') {
    createStarterDraft(kind);
    setInput('');
    setShowBuilder(false);
    onStarterCreated();
    if (kind === 'CUSTOM') inputRef.current?.focus();
  }

  function handleGuidedBuild() {
    const preset = STYLE_PRESETS.find((s) => s.id === builderStyle) ?? STYLE_PRESETS[0];
    const prompt = `构建 ${builderSymbol} ${builderInterval} ${preset.label}策略：${preset.suffix}`;
    handleSend(prompt);
    setShowBuilder(false);
  }

  return (
    <section className="flex h-full min-h-0 flex-col rounded-xl border border-border bg-card">
      <div className={cn('m-2 shrink-0 space-y-2 rounded-lg border p-2 text-xs', marked ? 'border-dashed border-sell' : 'border-border')} data-review="two-intents">
        <div className="font-semibold">{marked && <span className="mr-2 text-sell">新增 01</span>}同一对话 · 两种交易意图</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded border border-border px-2 py-1 aria-pressed:bg-secondary" aria-pressed={intent === 'SINGLE'} onClick={() => { onIntentChange('SINGLE'); setShowBuilder(false); }}>仅下这笔单</button>
          <button type="button" className="rounded border border-border px-2 py-1 aria-pressed:bg-secondary" aria-pressed={intent === 'STRATEGY'} onClick={() => onIntentChange('STRATEGY')}>创建自动策略</button>
        </div>
        <p className="text-muted-foreground">单笔确认不会授权持续交易；创建策略只修改草稿。</p>
      </div>
      {intent === 'SINGLE' && <SinglePaperOrder defaultSymbol={activeStrategy?.symbol ?? 'BTCUSDT'} marked={marked} onBack={() => onIntentChange('CHOOSE')} />}
      {intent === 'CHOOSE' && <p className="px-3 text-xs text-muted-foreground">请明确选择一种操作。暂未创建订单，也未授权策略。</p>}
      {intent === 'STRATEGY' && <>
      {/* 顶部标题 */}
      <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-ai/15 text-ai ring-1 ring-ai/30">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-semibold text-foreground">AI 策略对话与编排</h2>
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-medium',
                  deepSeekReady
                    ? 'bg-buy/15 text-buy'
                    : 'bg-secondary text-muted-foreground'
                )}
              >
                <Cpu className="h-2.5 w-2.5" />
                {deepSeekReady ? 'DeepSeek 增强' : '实时编译器'}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              自然语言生成工作流 · 自动同步画布与代码
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium ring-1 transition-colors cursor-pointer',
              showBuilder
                ? 'bg-ai/15 text-ai ring-ai/40'
                : 'bg-muted text-muted-foreground ring-border hover:text-foreground'
            )}
            title="使用引导式选项快速拼装策略指令"
          >
            <SlidersHorizontal className="h-3 w-3" />
            向导
          </button>
          {activeStrategy && (
            <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-foreground font-tabular">
              {activeStrategy.version}
            </span>
          )}
        </div>
      </div>

      {/* 引导式策略创建向导（可折叠） */}
      {showBuilder && (
        <div className="space-y-2 border-b border-border bg-muted/40 px-3.5 py-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">引导式策略生成器</span>
            <span className="text-[10px] text-muted-foreground">选好要素一键编译画布</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['BTCUSDT', 'ETHUSDT', 'SOLUSDT'] as const).map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => setBuilderSymbol(sym)}
                className={cn(
                  'rounded py-1 font-medium ring-1 cursor-pointer',
                  builderSymbol === sym
                    ? 'bg-ai/15 text-ai ring-ai/40'
                    : 'bg-card text-muted-foreground ring-border'
                )}
              >
                {sym.replace('USDT', '')}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['15m', '1h', '4h'] as const).map((iv) => (
              <button
                key={iv}
                type="button"
                onClick={() => setBuilderInterval(iv)}
                className={cn(
                  'rounded py-1 font-medium ring-1 cursor-pointer',
                  builderInterval === iv
                    ? 'bg-secondary text-foreground ring-ring'
                    : 'bg-card text-muted-foreground ring-border'
                )}
              >
                {iv} K 线
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {STYLE_PRESETS.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setBuilderStyle(st.id)}
                className={cn(
                  'rounded py-1 font-medium ring-1 cursor-pointer',
                  builderStyle === st.id
                    ? 'bg-buy/15 text-buy ring-buy/30'
                    : 'bg-card text-muted-foreground ring-border'
                )}
              >
                {st.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleGuidedBuild}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-ai py-1.5 text-xs font-semibold text-ai-foreground hover:opacity-90 cursor-pointer"
          >
            <Wand2 className="h-3.5 w-3.5" />
            一键生成并同步画布
          </button>
        </div>
      )}

      <div className={cn('mx-2 mt-2 shrink-0 space-y-2 rounded-lg border p-2 text-xs', marked ? 'border-dashed border-sell' : 'border-border')} data-review="strategy-starters">
        <h3 className="font-semibold">{marked && <span className="mr-2 text-sell">新增</span>}从哪里开始？</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => openStarter('EXAMPLE')} className="rounded-md border border-border bg-muted/40 p-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            <span className="block font-medium">给我一个示例</span>
            <span className="block text-[11px] text-muted-foreground">BTC · 15 分钟 · EMA20/50 交叉</span>
          </button>
          <button type="button" onClick={() => openStarter('CUSTOM')} className="rounded-md border border-border bg-muted/40 p-2 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
            <span className="block font-medium">我有一个想法</span>
            <span className="block text-[11px] text-muted-foreground">自己在画布配置，或用对话描述</span>
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">两项都只新建独立草稿，不影响现有策略，也不会下单或授权。</p>
      </div>
      {/* 对话消息流 */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              'flex gap-2.5',
              msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
            )}
          >
            <div
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs',
                msg.role === 'user'
                  ? 'bg-secondary text-foreground'
                  : 'bg-ai/15 text-ai ring-1 ring-ai/30'
              )}
            >
              {msg.role === 'user' ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
            </div>

            <div
              className={cn(
                'max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed',
                msg.role === 'user'
                  ? 'bg-secondary text-foreground'
                  : 'border border-border bg-muted/60 text-foreground'
              )}
            >
              {msg.targetNodeId && (
                <div className="mb-1 inline-flex items-center gap-1 rounded bg-ai/15 px-1.5 py-0.5 text-[10px] text-ai">
                  <Tag className="h-2.5 w-2.5" />
                  模块批注：{activeStrategy?.nodes.find((n) => n.id === msg.targetNodeId)?.title ?? msg.targetNodeId}
                </div>
              )}
              <div className="whitespace-pre-line">{msg.content}</div>
              {msg.changes && msg.changes.length > 0 && (
                <div className="mt-2 space-y-2 border-t border-border pt-2">
                  <div className="flex flex-wrap gap-1">
                    {msg.changes.map((c, idx) => (
                      <span
                        key={idx}
                        className="rounded bg-buy/10 px-1.5 py-0.5 text-[10px] text-buy ring-1 ring-buy/25"
                      >
                        ✓ {c}
                      </span>
                    ))}
                  </div>
                  {activeStrategy && (
                    <div className="flex flex-wrap gap-1.5 p-1">
                      <button
                        type="button"
                        onClick={() => void runAutomatedCodeCheck(activeStrategy.id)}
                        className="inline-flex items-center gap-1 rounded bg-card px-2 py-0.5 text-[10px] font-medium text-foreground ring-1 ring-border hover:bg-secondary cursor-pointer"
                      >
                        <ShieldCheck className="h-3 w-3 text-buy" />
                        运行代码检查
                      </button>
                      {onJumpToBacktest && (
                        <button
                          type="button"
                          onClick={onJumpToBacktest}
                          className="inline-flex items-center gap-1 rounded bg-card px-2 py-0.5 text-[10px] font-medium text-foreground ring-1 ring-border hover:bg-secondary cursor-pointer"
                        >
                          <FlaskConical className="h-3 w-3 text-ai" />
                          立即历史回测
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 快捷指令建议 */}
      <div className="border-t border-border bg-muted/30 px-3 py-2">
        <div className="mb-1.5 text-[10px] font-medium text-muted-foreground">
          快捷策略指令（点击即刻编排画布）
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleSend(q)}
              className="max-w-full truncate rounded-md border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground hover:border-ai/40 hover:text-foreground transition-colors cursor-pointer"
              title={q}
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* 输入框 */}
      <div className="border-t border-border p-3">
        {targetNode && (
          <div className="mb-2 flex items-center justify-between rounded-md bg-ai/10 px-2.5 py-1 text-[11px] text-ai ring-1 ring-ai/30">
            <span className="flex items-center gap-1.5 truncate">
              <Tag className="h-3 w-3 shrink-0" />
              正在批注模块：{targetNode.title}
            </span>
            <button
              type="button"
              onClick={onClearAnnotate}
              className="rounded p-0.5 hover:bg-ai/20 cursor-pointer"
              title="取消批注"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            aria-label="输入你的策略想法"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={2}
            placeholder="输入自然语言修改策略，如：BTC 15m EMA12/26，5x 杠杆，止损 1.5%，命名为趋势1号..."
            className="flex-1 resize-none rounded-lg border border-input bg-muted px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <button
            type="button"
            onClick={() => handleSend()}
            disabled={!input.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
            title="发送指令"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
      </>}
    </section>
  );
}
