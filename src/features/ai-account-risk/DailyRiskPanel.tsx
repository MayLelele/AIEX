import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { LOSS_WARN_RATIO, RISK_LABEL } from '@/shared/ai-pro/riskGuard';
import type { RiskCode } from '@/shared/ai-pro/types';
import { useDailyRisk } from '@/shared/ai-pro/useDailyRisk';
import { cn, formatSignedUsd, formatUsd } from '@/shared/lib/cn';

const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });

/** 额度按 UTC 日切，换算成本地时间展示 */
function resetClock() {
  const now = new Date();
  return clock(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

function level(total: number, limit: number) {
  const ratio = Math.max(0, -total) / limit;
  if (ratio >= 1) return { ratio: 1, label: '已熔断', bar: 'bg-sell', chip: 'bg-sell/15 text-sell' };
  if (ratio >= LOSS_WARN_RATIO) return { ratio, label: '接近上限', bar: 'bg-warning', chip: 'bg-warning/15 text-warning' };
  return { ratio, label: '正常', bar: 'bg-ai', chip: 'bg-buy/15 text-buy' };
}

function LossBar({ total, limit, className }: { total: number; limit: number; className?: string }) {
  const { ratio, bar } = level(total, limit);
  return (
    <div
      role="meter"
      aria-label="日亏损额度用量"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      className={cn('relative h-2 overflow-hidden rounded-full bg-secondary', className)}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-500', bar)} style={{ width: `${ratio * 100}%` }} />
      <span className="absolute inset-y-0 w-px bg-foreground/40" style={{ left: `${LOSS_WARN_RATIO * 100}%` }} />
    </div>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('min-w-0 rounded-xl border border-border bg-card p-4', className)}>{children}</div>;
}

/** 今日风控：日亏损用量、各策略频率用量、拦截统计 */
export function DailyRiskPanel() {
  const deployments = useAiProStore((s) => s.deployments);
  const guardrails = useAiProStore((s) => s.guardrails);
  const { account, byDeployment, events } = useDailyRisk();
  const state = level(account.total, account.limit);
  const rows = deployments.filter((d) => d.paperRule && d.status !== 'DEACTIVATED');

  const blocks = events.filter((e) => e.kind === 'BLOCK');
  const breakers = events.length - blocks.length;
  const counts = new Map<RiskCode, number>();
  for (const e of blocks) counts.set(e.code, (counts.get(e.code) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);

  return (
    <section aria-label="今日风控" className="grid gap-3 font-tabular @4xl/risk:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              今日 AI 策略亏损
              <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', state.chip)}>{state.label}</span>
            </h2>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
              {formatUsd(Math.max(0, -account.total))}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">/ {formatUsd(account.limit)} U</span>
            </p>
          </div>
          <dl className="flex gap-6 text-right">
            {[
              ['已实现', account.realized],
              ['当前浮动', account.floating],
            ].map(([label, value]) => (
              <div key={label as string}>
                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                <dd className={cn('mt-0.5 text-sm font-semibold', (value as number) >= 0 ? 'text-buy' : 'text-sell')}>
                  {formatSignedUsd(value as number)} U
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <LossBar total={account.total} limit={account.limit} className="mt-3" />
        <p className="mt-2 text-[11px] text-muted-foreground">
          浮亏计入，达到 80% 预警，100% 时{guardrails.closeOnDailyLoss ? '暂停全部策略并平仓' : '暂停全部策略、保留持仓'}。每天 {resetClock()} 重置。
        </p>

        {rows.length > 0 && (
          <ul className="mt-4 divide-y divide-border/60 border-t border-border/60">
            {rows.map((dep) => {
              const use = byDeployment.get(dep.id);
              if (!use) return null;
              const full = guardrails.maxDailyEntries > 0 && use.entriesToday >= guardrails.maxDailyEntries;
              return (
                <li key={dep.id} className="grid items-center gap-x-5 gap-y-2 py-3 last:pb-0 @xl/risk:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn('size-1.5 shrink-0 rounded-full', dep.status === 'RUNNING' ? 'bg-buy' : 'bg-warning')} />
                    <span className="truncate text-xs font-medium text-foreground">{dep.strategyName}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{dep.status === 'RUNNING' ? '运行中' : '已暂停'}</span>
                  </div>
                  <div className="min-w-0">
                    <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                      <span>日亏损</span>
                      <span className="text-foreground">
                        {formatUsd(Math.max(0, -use.total))} / {formatUsd(use.limit)} U
                      </span>
                    </div>
                    <LossBar total={use.total} limit={use.limit} className="h-1.5" />
                  </div>
                  <div className="flex gap-4 text-[11px] @xl/risk:w-40 @xl/risk:justify-end">
                    <span className={full ? 'text-warning' : 'text-foreground'}>
                      开仓 {use.entriesToday}
                      {guardrails.maxDailyEntries > 0 && ` / ${guardrails.maxDailyEntries}`} 次
                    </span>
                    <span className={use.cooldownLeftMs > 0 ? 'text-warning' : 'text-muted-foreground'}>
                      {use.cooldownLeftMs > 0 ? `冷却 ${Math.ceil(use.cooldownLeftMs / 60_000)} 分钟` : '无冷却'}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">今日拦截开仓</h2>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
              {blocks.length}
              <span className="ml-1 text-xs font-normal text-muted-foreground">次</span>
            </p>
          </div>
          {breakers > 0 && <span className="rounded bg-sell/15 px-1.5 py-0.5 text-[11px] font-medium text-sell">熔断 {breakers} 次</span>}
        </div>

        {events.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center text-xs text-muted-foreground">
            <ShieldCheck className="h-6 w-6 text-buy" />
            今天还没有触发风控，拦截后会在这里显示原因。
          </div>
        ) : (
          <>
            {ranked.length > 0 && (
              <ul className="mt-3 space-y-2">
                {ranked.map(([code, n]) => (
                  <li key={code} className="text-xs">
                    <div className="mb-1 flex justify-between gap-3">
                      <span className="text-foreground">{RISK_LABEL[code]}</span>
                      <span className="font-semibold text-foreground">{n} 次</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full rounded-full bg-warning" style={{ width: `${(n / blocks.length) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <ol className="mt-4 max-h-40 space-y-2.5 overflow-y-auto border-t border-border/60 pt-3 text-[11px]">
              {events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <time className="shrink-0 text-muted-foreground">{clock(e.at)}</time>
                  <div className="min-w-0">
                    <p className={cn('font-medium', e.kind === 'BREAKER' ? 'text-sell' : 'text-warning')}>
                      {e.kind === 'BREAKER' ? '熔断' : '拦截'} · {e.strategyName ?? '全部策略'}
                    </p>
                    <p className="text-muted-foreground">{e.message}</p>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </Card>
    </section>
  );
}
