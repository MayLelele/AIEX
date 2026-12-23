import type { PaperRule } from '@/shared/ai-pro/paperSignal';
import type { DecisionOutcome, DeploymentDecision } from '@/shared/ai-pro/types';
import type { SymbolCode } from '@/shared/binance/types';
import { cn, formatPrice } from '@/shared/lib/cn';
import { useTriggerState } from './useTriggerState';

const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });

function Bar({ value, side }: { value: number; side: 'LONG' | 'SHORT' }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-secondary">
      <span
        className={cn('block h-full rounded-full transition-[width] duration-500', side === 'LONG' ? 'bg-buy' : 'bg-sell')}
        style={{ width: `${Math.max(3, value)}%` }}
      />
    </span>
  );
}

/** 币种卡片里的精简版，用于横向比较哪个标的更接近触发 */
export function TriggerHint({ symbol, rule }: { symbol: SymbolCode; rule: Pick<PaperRule, 'interval' | 'fast' | 'slow'> }) {
  const { state } = useTriggerState(symbol, rule);
  return (
    <span className="mt-3 block" title={`EMA${rule.fast}/${rule.slow} · ${rule.interval}，条越满越接近触发`}>
      {state ? <Bar value={state.proximity} side={state.side} /> : <span className="block h-1.5 rounded-full bg-secondary" />}
      <span className="mt-1.5 block truncate text-[11px] text-muted-foreground font-tabular">
        {!state
          ? '距触发 --'
          : state.crossing
            ? `待收盘确认做${state.side === 'LONG' ? '多' : '空'}`
            : `距做${state.side === 'LONG' ? '多' : '空'} ${Math.abs(state.distancePct).toFixed(2)}%`}
      </span>
    </span>
  );
}

export function TriggerMeter({ symbol, rule, holding }: { symbol: SymbolCode; rule: PaperRule; holding?: 'LONG' | 'SHORT' }) {
  const { state, failed } = useTriggerState(symbol, rule);
  if (!state) {
    return <p className="text-xs text-muted-foreground">{failed ? '行情获取失败，触发距离 --' : '正在计算触发距离...'}</p>;
  }
  const sideText = state.side === 'LONG' ? '做多' : '做空';
  // 引擎遇到反向交叉只平仓，不会同时反手
  const action = !holding ? sideText : holding === state.side ? `${sideText}信号（已有同向持仓）` : '反向平仓';
  return (
    <div className="font-tabular">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-[13px] font-semibold text-foreground">
          {state.crossing ? (
            `已越过触发价，待收盘确认${action}`
          ) : (
            <>
              再{state.distancePct > 0 ? '涨' : '跌'}{' '}
              <span className={state.side === 'LONG' ? 'text-buy' : 'text-sell'}>{Math.abs(state.distancePct).toFixed(2)}%</span>{' '}
              触发{action}
            </>
          )}
        </span>
        <span className="text-[11px] text-muted-foreground">{clock(state.nextCloseAt)} 收盘判断</span>
      </div>
      <Bar value={state.proximity} side={state.side} />
      <div className="mt-1.5 flex justify-between gap-3 text-[11px] text-muted-foreground">
        <span>现价 {formatPrice(state.lastPrice, symbol)}</span>
        <span>触发价 {formatPrice(state.triggerPrice, symbol)}</span>
      </div>
    </div>
  );
}

const OUTCOME: Record<DecisionOutcome, { label: string; tone: string }> = {
  NO_SIGNAL: { label: '未交叉，继续等待', tone: 'text-muted-foreground' },
  OPENED: { label: '触发，已提交开仓', tone: 'text-buy' },
  CLOSED: { label: '反向交叉，已平仓', tone: 'text-warning' },
  HELD: { label: '有信号，未重复开仓', tone: 'text-muted-foreground' },
  BLOCKED: { label: '有信号，被风控拦截', tone: 'text-sell' },
};

export function DecisionLog({ decisions, symbol }: { decisions: DeploymentDecision[]; symbol: SymbolCode }) {
  return (
    <details className="group border-t border-border/60 px-4 py-2.5 text-[11px]">
      <summary className="cursor-pointer text-muted-foreground transition-colors hover:text-foreground">
        判断记录 {decisions.length > 0 && `(${decisions.length})`}
      </summary>
      {decisions.length === 0 ? (
        <p className="mt-2 text-muted-foreground">等待下一根 K 线收盘，届时会记录判断结果和原因。</p>
      ) : (
        <ol className="mt-2 max-h-44 space-y-2 overflow-y-auto font-tabular">
          {decisions.map((d) => (
            <li key={d.barCloseAt} className="flex gap-3">
              <time className="shrink-0 text-muted-foreground">{clock(d.barCloseAt)}</time>
              <div className="min-w-0">
                <p className={cn('font-medium', OUTCOME[d.outcome].tone)}>
                  {OUTCOME[d.outcome].label}
                  {d.outcome === 'OPENED' && d.side && `（${d.side === 'LONG' ? '多' : '空'}）`}
                </p>
                <p className="text-muted-foreground">
                  {d.note && `${d.note} · `}收盘 {formatPrice(d.close, symbol)} · 快线 {formatPrice(d.fast, symbol)} · 慢线{' '}
                  {formatPrice(d.slow, symbol)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
