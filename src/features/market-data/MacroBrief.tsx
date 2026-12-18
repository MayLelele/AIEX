import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Locale } from '@/shared/i18n/localeStore';
import { useDeepSeekStore } from '@/shared/llm/deepseekStore';
import { fredLink } from './macroData';
import { attribution, type RiskPoint } from './macroMetrics';

interface Report {
  time: number;
  dataDate: string;
  model: string;
  locale: Locale;
  content: string;
}

const REPORT_KEY = 'ai-futures-macro-briefs-v1';

function readReports(): Report[] {
  try {
    const data = JSON.parse(localStorage.getItem(REPORT_KEY) ?? '[]') as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter((item): item is Report => !!item && Number.isFinite(item.time)
      && typeof item.dataDate === 'string' && typeof item.model === 'string'
      && typeof item.content === 'string' && (item.locale === 'zh' || item.locale === 'en')).slice(0, 12);
  } catch {
    return [];
  }
}

export function MacroBrief({ current, previous, language, date }: {
  current?: RiskPoint;
  previous?: RiskPoint;
  language: Locale;
  date: Intl.DateTimeFormat;
}) {
  const ready = useDeepSeekStore((state) => state.enabled && Boolean(state.apiKey));
  const [reports, setReports] = useState(readReports);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const latest = reports.find((item) => item.locale === language);

  async function generate() {
    const { enabled, apiKey, model } = useDeepSeekStore.getState();
    if (!enabled || !apiKey || !current || !previous || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    setRunning(true);

    const inputs = {
      current: { date: current.date, score: current.value },
      previous: { date: previous.date, score: previous.value },
      factors: attribution(current, previous).map(({ row, change }) => ({
        source: row.factor.id, date: row.date, value: row.value, unit: row.factor.unit, points: change,
      })),
    };
    try {
      const response = await fetch('/proxy-deepseek/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(65_000)]),
        body: JSON.stringify({
          model,
          max_tokens: 1600,
          messages: [
            { role: 'system', content: `Use only the supplied public market observations. Write a concise ${language === 'zh' ? 'Simplified Chinese' : 'English'} macro research brief covering observations, largest contributors and a falsifiable next check. Describe differing observation dates. Do not invent events, sources or values, and do not recommend any trade. Plain text, three short paragraphs.` },
            { role: 'user', content: JSON.stringify(inputs) },
          ],
        }),
      });
      if (!response.ok) throw new Error('Brief request failed');
      const payload = await response.json() as { choices?: { message?: { content?: string } }[] };
      const content = payload.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error('Empty brief');
      if (!controller.signal.aborted) {
        const report: Report = { time: Date.now(), dataDate: current.date, content, model, locale: language };
        setReports((history) => [report, ...history].slice(0, 12));
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setRunning(false);
    }
  }

  useEffect(() => {
    try {
      localStorage.setItem(REPORT_KEY, JSON.stringify(reports));
    } catch {
      // 无法保存时仍可在当前会话查看。
    }
  }, [reports]);

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card" aria-label="宏观研报">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="size-3.5 text-ai" aria-hidden="true" /> 宏观研报</h2>
        <button type="button" disabled={!ready || running || !current || !previous} onClick={() => void generate()}
          className="cursor-pointer rounded-md border border-border px-2 py-1 text-xs text-ai hover:bg-muted disabled:opacity-50">
          {running ? '正在生成研报' : '使用 DeepSeek 生成研报'}
        </button>
      </div>
      <div className="space-y-2 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        {!ready && <p>接入 DeepSeek 后可按需生成宏观研报。</p>}
        {failed && <p role="status" className="text-warning">研报生成失败，请重试。</p>}
        {latest && (
          <>
            <p className="font-tabular">{date.format(latest.time)} · {latest.model} · <span>数据日</span> {latest.dataDate}</p>
            <p className="whitespace-pre-wrap text-foreground" translate="no">{latest.content}</p>
          </>
        )}
        {current && <div className="flex flex-wrap gap-2">
          {current.factors.map(({ factor }) => (
            <a key={factor.id} href={fredLink(factor.id)} className="rounded bg-muted px-1.5 py-0.5 text-ai hover:underline">{factor.id} ↗</a>
          ))}
        </div>}
        {reports.length > 1 && <details>
          <summary className="cursor-pointer text-ai">研报历史 <span className="font-tabular">{reports.length}</span></summary>
          <div className="mt-2 space-y-2">
            {reports.filter((report) => report !== latest).map((report) => (
              <details key={report.time}>
                <summary className="cursor-pointer font-tabular">{date.format(report.time)} · {report.model}</summary>
                <p translate="no" className="mt-1 whitespace-pre-wrap">{report.content}</p>
              </details>
            ))}
          </div>
        </details>}
      </div>
    </section>
  );
}
