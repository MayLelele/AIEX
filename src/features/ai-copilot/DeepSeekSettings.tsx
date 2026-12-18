import { useId, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, XCircle } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { type DeepSeekModel, testDeepSeekConnection, useDeepSeekStore } from '@/shared/llm/deepseekStore';
import { useNewsStore } from '@/shared/news-feed/newsStore';

export function DeepSeekSettings() {
  const keyInputId = useId();
  const apiKey = useDeepSeekStore((s) => s.apiKey);
  const model = useDeepSeekStore((s) => s.model);
  const enabled = useDeepSeekStore((s) => s.enabled);
  const lastError = useDeepSeekStore((s) => s.lastError);
  const setApiKey = useDeepSeekStore((s) => s.setApiKey);
  const setModel = useDeepSeekStore((s) => s.setModel);
  const setEnabled = useDeepSeekStore((s) => s.setEnabled);
  const clearKey = useDeepSeekStore((s) => s.clearKey);

  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftModel, setDraftModel] = useState<DeepSeekModel>(model);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleTest = async () => {
    const key = draftKey.trim();
    if (!key) {
      setTestResult({ ok: false, msg: '请先输入 DeepSeek API Key (sk-...)' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const res = await testDeepSeekConnection(key, draftModel);
    setTesting(false);
    if (res.ok) {
      setTestResult({ ok: true, msg: `连通成功 · 响应耗时 ${res.latencyMs}ms` });
    } else {
      setTestResult({ ok: false, msg: res.error ?? '连接失败' });
    }
  };

  const handleSave = () => {
    setApiKey(draftKey);
    setModel(draftModel);
    if (draftKey.trim()) {
      if (useNewsStore.getState().language === 'zh') {
        void useNewsStore.getState().translateVisibleToZh();
      }
    }
    setTestResult({ ok: true, msg: 'DeepSeek 设置已保存' });
  };

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-foreground">DeepSeek</h3>
      {/* API Key 输入 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor={keyInputId} className="flex items-center gap-1 font-medium text-foreground">
            <KeyRound className="h-3.5 w-3.5 text-ai" />
            DeepSeek API Key
          </label>
          {apiKey && (
            <button
              type="button"
              onClick={() => {
                clearKey();
                setDraftKey('');
                setTestResult(null);
              }}
              className="text-[11px] text-sell hover:underline cursor-pointer"
            >
              清除本地 Key
            </button>
          )}
        </div>
        <div className="relative">
          <input
            id={keyInputId}
            autoComplete="off"
            spellCheck={false}
            type={showKey ? 'text' : 'password'}
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            placeholder="sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            className="w-full rounded-lg border border-input bg-muted/80 py-2 pr-9 pl-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-ai focus:outline-none font-tabular"
          />
          <button
            type="button"
            aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
            onClick={() => setShowKey((v) => !v)}
            className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* 模型选择 */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-foreground">推理模型</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              {
                id: 'deepseek-chat',
                name: 'deepseek-chat (V3)',
                desc: '响应快（约 1 秒），适合实时交易',
              },
              {
                id: 'deepseek-reasoner',
                name: 'deepseek-reasoner (R1)',
                desc: '深度推理，耗时较长但逻辑更严密',
              },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={draftModel === m.id}
              onClick={() => setDraftModel(m.id)}
              className={cn(
                'rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
                draftModel === m.id
                  ? 'border-ai/60 bg-ai/10 ring-1 ring-ai/30'
                  : 'border-border bg-card/70 hover:bg-secondary/50'
              )}
            >
              <div className="text-[11px] font-semibold text-foreground">{m.name}</div>
              <div className="mt-0.5 text-[10px] text-muted-foreground">{m.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 启用开关 */}
      {apiKey && (
        <label className="flex items-center justify-between rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs cursor-pointer">
          <span className="text-foreground/90">启用 DeepSeek 接管决策与自动交易</span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="accent-ai"
          />
        </label>
      )}

      {/* 连通测试或最近报错反馈 */}
      {(testResult || lastError) && (
        <div
          role="status"
          className={cn(
            'flex items-start gap-2 rounded-lg px-3 py-2 text-[11px]',
            testResult?.ok
              ? 'bg-buy/10 text-buy ring-1 ring-buy/30'
              : 'bg-sell/10 text-sell ring-1 ring-sell/30'
          )}
        >
          {testResult?.ok ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span className="break-all">{testResult?.msg ?? lastError}</span>
        </div>
      )}

      {/* 底部按钮 */}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleTest()}
          disabled={testing}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-2 text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-50"
        >
          {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>测试连通</span>
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="flex-1 rounded-lg bg-ai py-2 text-xs font-semibold text-ai-foreground hover:opacity-90 transition-opacity cursor-pointer"
        >
          保存并启用 DeepSeek
        </button>
      </div>
    </div>
  );
}
