import { useEffect, useRef, useState } from 'react';
import { Bot, Send, Sparkles, Tag, User, X } from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { cn } from '@/shared/lib/cn';

const QUICK_PROMPTS = [
  '调整为保守稳健风控，5x 杠杆，硬止损 1.2%，止盈 3.5%',
  '切换到 ETHUSDT 15m 周期，单笔预算 1500 USDT，开启 1R 分批保本',
  '把单日最大亏损熔断收紧到 400 USDT，AI 最低置信度提高到 80%',
  '改为 SOLUSDT 4h 现货策略，无杠杆，单笔预算 800 USDT，止盈 8%',
];

interface StrategyChatPanelProps {
  annotateNodeId: string | null;
  onClearAnnotate: () => void;
}

export function StrategyChatPanel({
  annotateNodeId,
  onClearAnnotate,
}: StrategyChatPanelProps) {
  const activeStrategyId = useAiProStore((s) => s.activeStrategyId);
  const strategies = useAiProStore((s) => s.strategies);
  const chatMessages = useAiProStore((s) => s.chatMessages);
  const sendPromptToStrategy = useAiProStore((s) => s.sendPromptToStrategy);

  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  const activeStrategy = strategies.find((s) => s.id === activeStrategyId);
  const targetNode = activeStrategy?.nodes.find((n) => n.id === annotateNodeId);
  const messages = chatMessages.filter((m) => m.strategyId === activeStrategyId);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, activeStrategyId]);

  function handleSend(text?: string) {
    const content = (text ?? input).trim();
    if (!content) return;
    sendPromptToStrategy(content, annotateNodeId ?? undefined);
    setInput('');
    if (annotateNodeId) onClearAnnotate();
  }

  return (
    <section className="flex h-full min-h-0 flex-col rounded-xl border border-border bg-card">
      {/* 顶部标题 */}
      <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-ai/15 text-ai ring-1 ring-ai/30">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-foreground">AI 策略对话与编排</h2>
            <p className="text-[11px] text-muted-foreground">
              自然语言生成工作流 · 自动同步画布与代码
            </p>
          </div>
        </div>
        {activeStrategy && (
          <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-foreground font-tabular">
            {activeStrategy.version}
          </span>
        )}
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
                <div className="mt-2 flex flex-wrap gap-1 border-t border-border pt-2">
                  {msg.changes.map((c, idx) => (
                    <span
                      key={idx}
                      className="rounded bg-buy/10 px-1.5 py-0.5 text-[10px] text-buy ring-1 ring-buy/25"
                    >
                      ✓ {c}
                    </span>
                  ))}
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
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={2}
            placeholder="用自然语言描述或修改策略，如：把 BTC 改成 15m，杠杆 5x，止损 1.5%，止盈 4%..."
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
    </section>
  );
}
