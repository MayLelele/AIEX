import { useState } from 'react';
import { Gauge, Minus, Plus, Radio, RotateCcw, ShieldCheck, Timer } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { springSnappy } from '@/shared/motion/presets';
import { useAutoTraderStore, type AutoTraderConfig } from './autoTraderStore';

const profiles = [
  { value: 'LOW', label: '稳健', order: '限价挂单' },
  { value: 'MEDIUM', label: '均衡', order: '市价顺势' },
  { value: 'HIGH', label: '激进', order: '市价追击' },
] as const;

type NumericKey = {
  [K in keyof AutoTraderConfig]: AutoTraderConfig[K] extends number ? K : never
}[keyof AutoTraderConfig];

type Parameter = {
  field: NumericKey;
  label: string;
  unit: string;
  step?: number;
  min?: number;
  max?: number;
};

const groups: { title: string; Icon: typeof Gauge; fields: Parameter[] }[] = [
  {
    title: '仓位风控', Icon: ShieldCheck,
    fields: [
      { field: 'riskPerTradeUsd', label: '单笔最大亏损', unit: 'U', min: 20, max: 5000, step: 50 },
      { field: 'dailyLossLimit', label: '日内止损', unit: 'U', step: 100 },
      { field: 'maxLeverage', label: '最大杠杆', unit: '×', min: 2, max: 50 },
    ],
  },
  {
    title: '信号门槛', Icon: Radio,
    fields: [
      { field: 'minImpact', label: '最低冲击度', unit: '/10', max: 10, step: 0.5 },
      { field: 'minConfidence', label: '最低置信度', unit: '%', max: 95 },
      { field: 'smartMoneyMinConsensus', label: '巨鲸否决阈值', unit: '%', min: 55, max: 95 },
    ],
  },
  {
    title: '执行规则', Icon: Timer,
    fields: [
      { field: 'cooldownMin', label: '同币冷却', unit: '分' },
      { field: 'limitOrderTtlMin', label: '挂单超时', unit: '分', min: 1 },
      { field: 'rescueMinImpact', label: '救援阈值', unit: '/10', min: 7.5, max: 10, step: 0.1 },
    ],
  },
];

function NumberControl({ field, label, unit, step = 1, min = 0, max }: Parameter) {
  const value = useAutoTraderStore(s => s.config[field]);
  const update = useAutoTraderStore(s => s.updateConfig);
  // 输入过程中不把尚未键入完整的数字交给正在运行的执行器。
  const [draft, setDraft] = useState<string>();
  function commit(next: number) {
    setDraft(undefined);
    if (!Number.isFinite(next)) return;
    const clamped = Math.min(max ?? Infinity, Math.max(min, next));
    if (clamped !== value) update({ [field]: clamped });
  }
  const stepClass = 'grid h-full w-5 shrink-0 cursor-pointer place-items-center text-muted-foreground hover:bg-ai/10 hover:text-ai disabled:cursor-default disabled:opacity-30 focus-visible:outline-ring focus-visible:-outline-offset-2';

  return (
    <div className="flex min-w-0 items-center justify-between gap-1.5 @min-[300px]/params:flex-col @min-[300px]/params:items-stretch">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <div className="flex h-8 w-[110px] shrink-0 items-center overflow-hidden rounded-lg border border-border bg-background/60 focus-within:border-ai/60 @min-[300px]/params:w-full">
        <button type="button" aria-label={`减少${label}`} disabled={value <= min}
          onClick={() => commit(Number((value - step).toFixed(8)))} className={stepClass}>
          <Minus size={11} aria-hidden />
        </button>
        <input
          type="number" aria-label={label} min={min} max={max} step={step}
          value={draft ?? value}
          onChange={event => setDraft(event.currentTarget.value)}
          onBlur={event => commit(event.currentTarget.valueAsNumber)}
          onKeyDown={event => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              event.currentTarget.value = String(value);
              event.currentTarget.blur();
            }
          }}
          className="font-tabular h-full min-w-0 flex-1 appearance-none bg-transparent text-center font-medium text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="font-tabular pr-0.5 text-[10px] text-muted-foreground">{unit}</span>
        <button type="button" aria-label={`增加${label}`} disabled={max !== undefined && value >= max}
          onClick={() => commit(Number((value + step).toFixed(8)))} className={stepClass}>
          <Plus size={11} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function AutoTraderSettings() {
  const config = useAutoTraderStore(s => s.config);
  const update = useAutoTraderStore(s => s.updateConfig);
  const reset = useAutoTraderStore(s => s.resetConfig);
  const reduced = useReducedMotion();
  const protections = [
    { field: 'enablePartialTp', label: '分批止盈', detail: '浮盈达 1R 时平仓 50%，剩余止损移至保本价。' },
    { field: 'autoRescue', label: '自动救援', detail: `反向快讯冲击度 ≥ ${config.rescueMinImpact} 或模型明确建议平仓时，可平掉对应 AI 持仓。` },
  ] as const;

  return (
    <div className="@container/params divide-y divide-border/70 pb-4 text-xs text-foreground">
      <section className="pb-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 font-semibold"><Gauge size={14} className="text-ai" />风险偏好</h3>
          <button type="button" onClick={reset} title="恢复自动交易参数和信号开关的默认值"
            className="flex cursor-pointer items-center gap-1 rounded-md py-1 text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-ring">
            <RotateCcw size={12} aria-hidden />恢复默认
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-background/70 p-1" role="group" aria-label="风险偏好">
          {profiles.map(({ value, label, order }, index) => {
            const selected = config.riskProfile === value;
            return (
              <button key={value} type="button" aria-label={label} aria-pressed={selected}
                onClick={() => update({ riskProfile: value })}
                className={cn(
                  'flex cursor-pointer flex-col items-center gap-1 rounded-lg border py-2 focus-visible:outline-ring',
                  selected ? 'border-ai/30 bg-linear-to-b from-ai/20 to-ai/5 text-ai' : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                )}>
                <span className="flex items-center gap-1.5 font-semibold">
                  <span className="flex items-end gap-0.5" aria-hidden>
                    {['h-1', 'h-2', 'h-3'].map((height, i) => (
                      <span key={height} className={cn('w-0.5 rounded-full bg-current', height, i > index && 'opacity-25')} />
                    ))}
                  </span>
                  {label}
                </span>
                <span className="text-[10px] text-muted-foreground">{order}</span>
              </button>
            );
          })}
        </div>
      </section>
      {groups.map(({ title, Icon, fields }) => (
        <section key={title} className="py-3">
          <h3 className="mb-2 flex items-center gap-1.5 font-semibold"><Icon size={14} className="text-ai" />{title}</h3>
          <div className="grid gap-2 @min-[300px]/params:grid-cols-3">
            {fields.map(param => <NumberControl key={param.field} {...param} />)}
          </div>
        </section>
      ))}
      {protections.map(({ field, label, detail }) => (
        <button key={field} type="button" role="switch" aria-checked={config[field]}
          onClick={() => update({ [field]: !config[field] })}
          className="flex w-full cursor-pointer items-center justify-between gap-3 py-2.5 text-left hover:text-ai focus-visible:outline-ring">
          <span>
            <span className="font-medium">{label}</span>
            <span className="font-tabular mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">{detail}</span>
          </span>
          <span aria-hidden className={cn('w-8 shrink-0 rounded-full p-0.5', config[field] ? 'bg-ai' : 'bg-muted-foreground/40')}>
            <motion.span className="block size-3.5 rounded-full bg-background" initial={false}
              animate={{ x: config[field] ? 14 : 0 }} transition={reduced ? { duration: 0 } : springSnappy} />
          </span>
        </button>
      ))}
    </div>
  );
}
