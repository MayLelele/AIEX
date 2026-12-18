import { useState } from 'react';
import { ChevronDown, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import { BACKTEST_STRATEGIES, type BacktestConfig, DEFAULT_BACKTEST_CONFIG } from './backtestEngine';
import { strategy, type Setup } from './presentation';

export const defaults: Setup = {
  symbol: 'BTCUSDT',
  interval: '1h',
  days: 90,
  config: DEFAULT_BACKTEST_CONFIG,
};
const fields = {
  initialCapital: ['初始资金', 'USDT', 1, 100000000],
  maxLeverage: ['杠杆上限', '×', 1, 125],
  riskPerTradePct: ['单笔风险', '%', 0.01, 20],
  atrStopMult: ['ATR 止损', '×', 0.1, 20],
  tpRewardRatio: ['止盈目标', 'R', 1, 20],
  cooldownBars: ['平仓冷却', '根', 0, 500],
  atrPeriod: ['ATR 周期', '根', 2, 200],
  feeRatePct: ['单边手续费', '%', 0, 2],
  slippagePct: ['单边滑点', '%', 0, 2],
} as const;
type Field = keyof typeof fields;
function invalid(field: Field, v: number) {
  const [, unit, min, max] = fields[field];
  return !Number.isFinite(v) || v < min || v > max || (unit === '根' && !Number.isInteger(v));
}
export function valid(setup: Setup) {
  return (Object.keys(fields) as Field[]).every((field) => !invalid(field, setup.config[field]));
}

function Segments<T extends string | number>({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: readonly T[];
  value: T;
  change: (v: T) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 text-muted-foreground">{label}</div>
      <div
        role="group"
        aria-label={label}
        className="grid grid-cols-3 gap-0.5 rounded-lg border border-border bg-muted p-0.5"
      >
        {options.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => change(v)}
            className={cn(
              'h-8 rounded-md font-medium text-muted-foreground hover:text-foreground',
              value === v && 'bg-accent text-foreground shadow-sm'
            )}
          >
            {typeof v === 'number' ? <>{v} 天</> : String(v).replace('USDT', '')}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Settings({
  setup,
  update,
  busy,
  run,
  close,
  dirty,
}: {
  setup: Setup;
  update: (s: Setup) => void;
  busy: boolean;
  run: () => void;
  close: () => void;
  dirty: boolean;
}) {
  const cfg = setup.config;
  const [advanced, openAdvanced] = useState(false);
  const trailing = cfg.strategyId === 'trend_trailing';
  const change = (patch: Partial<BacktestConfig>) => update({ ...setup, config: { ...cfg, ...patch } });
  function field(key: Field) {
    const [name, unit, min, max] = fields[key];
    const label = trailing && key === 'tpRewardRatio' ? '追踪系数' : name;
    const error = invalid(key, cfg[key]);
    return (
      <label className="block min-w-0 text-muted-foreground">
        {label}
        <span
          key="control"
          className={cn(
            'mt-1.5 flex h-9 items-center rounded-md border border-border bg-muted px-2.5 focus-within:ring-1 focus-within:ring-ring',
            error && 'border-sell'
          )}
        >
          <input
            type="number"
            aria-label={label}
            aria-invalid={error}
            min={min}
            max={max}
            step={unit === '根' ? 1 : 'any'}
            value={Number.isFinite(cfg[key]) ? cfg[key] : ''}
            onChange={(e) => change({ [key]: e.target.valueAsNumber })}
            className="w-full min-w-0 bg-transparent text-[13px] text-foreground outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="ml-1 shrink-0 text-[11px]">{unit}</span>
        </span>
        {error && (
          <span key="error" className="text-sell">
            {min} – {max}
            {unit === '根' ? ' 整数' : ''}
          </span>
        )}
      </label>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && valid(setup)) run();
      }}
      className="flex h-full min-h-0 flex-col bg-card"
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-4">
        <SlidersHorizontal size={16} />
        <h2 className="text-sm font-semibold">策略配置</h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => update(defaults)}
          className="ml-auto flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
        >
          <RotateCcw key="reset" size={13} />
          重置
        </button>
        <button type="button" aria-label="关闭配置" onClick={close} className="ml-2 min-[960px]:hidden">
          <X size={18} />
        </button>
      </div>
      <fieldset
        disabled={busy}
        className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 disabled:opacity-70"
      >
        <Segments
          label="永续合约"
          options={['BTCUSDT', 'ETHUSDT', 'SOLUSDT'] as const}
          value={setup.symbol}
          change={(symbol) => update({ ...setup, symbol })}
        />
        <Segments
          label="K 线周期"
          options={['15m', '1h', '4h'] as const}
          value={setup.interval}
          change={(interval) => update({ ...setup, interval })}
        />
        <Segments
          label="回测区间"
          options={[30, 90, 180]}
          value={setup.days}
          change={(days) => update({ ...setup, days })}
        />
        <label className="block text-muted-foreground">
          交易策略
          <select
            key="strategy"
            value={cfg.strategyId}
            onChange={(e) => change({ strategyId: e.target.value as BacktestConfig['strategyId'] })}
            className="mt-1.5 h-10 w-full rounded-md border border-border bg-muted px-2 font-medium text-foreground"
          >
            {BACKTEST_STRATEGIES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <span key="description" className="mt-2 block text-[11px] leading-relaxed">
            {strategy(cfg.strategyId).description}
          </span>
        </label>
        <div className="grid grid-cols-2 gap-3 border-t border-border pt-4">
          {field('initialCapital')}
          {field('maxLeverage')}
          {field('riskPerTradePct')}
          {field('atrStopMult')}
          {field('tpRewardRatio')}
          {field('cooldownBars')}
        </div>
        {trailing ? (
          <p className="text-muted-foreground">追踪距离取 1.15R 和追踪系数 × 0.55R 中的较大值。</p>
        ) : (
          <label className="flex items-center gap-2">
            <input
              key="partial"
              type="checkbox"
              className="size-4 accent-foreground"
              checked={cfg.enablePartialTp}
              onChange={(e) => change({ enablePartialTp: e.target.checked })}
            />
            达到 1R 平仓一半并调整至保本位
          </label>
        )}
        <details
          className="group border-t border-border pt-3"
          onToggle={(e) => openAdvanced(e.currentTarget.open)}
          open={
            advanced ||
            ['feeRatePct', 'slippagePct', 'atrPeriod'].some((k) => invalid(k as Field, cfg[k as Field]))
          }
        >
          <summary className="flex cursor-pointer items-center justify-between font-medium">
            交易成本与指标
            <ChevronDown key="more" size={15} className="group-open:rotate-180" />
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {field('feeRatePct')}
            {field('slippagePct')}
            {field('atrPeriod')}
          </div>
        </details>
      </fieldset>
      <div className="border-t border-border px-4 pt-3 pb-4 min-[960px]:pb-16">
        {dirty && <div className="mb-2 text-center text-warning">参数已修改，报告尚未更新</div>}
        <button
          disabled={busy || !valid(setup)}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-foreground text-sm font-semibold text-background hover:opacity-90"
        >
          <Play key="play" size={15} fill="currentColor" />
          {busy ? '计算中…' : '运行回测'}
        </button>
      </div>
    </form>
  );
}
