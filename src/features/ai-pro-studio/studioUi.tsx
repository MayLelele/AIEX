import { createContext, useContext, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

/**
 * 工作室内部的版式原语。断点统一用 `@…/studio`（面板宽度），不用视口断点：
 * 工作室是可停靠面板，宽度与浏览器窗口无关。
 */

const btn =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45';
export const btnPrimary = cn(btn, 'bg-foreground px-4 font-semibold text-background hover:bg-foreground/90');
export const btnSecondary = cn(btn, 'border border-input bg-card text-foreground hover:bg-secondary');
export const btnGhost = cn(btn, 'text-muted-foreground hover:bg-secondary hover:text-foreground');
export const btnBuy = cn(btn, 'bg-buy/15 text-buy hover:bg-buy/25');
export const btnSell = cn(btn, 'bg-sell/15 text-sell hover:bg-sell/25');

export const fieldClass =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-[13px] text-foreground font-tabular placeholder:text-muted-foreground hover:border-ring focus:border-ai focus:outline-none disabled:opacity-50';

/** 主内容 + 右侧栏。窄面板上下堆叠并整体滚动，宽面板两栏各自滚动。 */
export const splitClass =
  'min-h-0 flex-1 overflow-y-auto @3xl/studio:grid @3xl/studio:grid-cols-[minmax(0,1fr)_320px] @3xl/studio:overflow-hidden';
export const splitMainClass = 'min-w-0 @3xl/studio:min-h-0 @3xl/studio:overflow-y-auto';
export const splitAsideClass =
  'min-w-0 border-t border-border @3xl/studio:min-h-0 @3xl/studio:overflow-y-auto @3xl/studio:border-t-0 @3xl/studio:border-l';

/** 可选项（卡片式单选）的统一选中态。 */
export function choiceClass(selected: boolean) {
  return cn(
    'rounded-xl border text-left transition-colors cursor-pointer',
    selected
      ? 'border-ai bg-ai/10 text-foreground'
      : 'border-border bg-card text-muted-foreground hover:border-ring hover:bg-background'
  );
}

/** 四步向导由页面注入，与操作按钮合并为一行。 */
export const StepperContext = createContext<ReactNode>(null);

/** 步骤操作栏。放在内容上方，避免主按钮被右下角 AI 悬浮球遮挡。 */
export function StepBar({ children, actions }: { children?: ReactNode; actions: ReactNode }) {
  const stepper = useContext(StepperContext);
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-4 py-2.5">
      {stepper}
      {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
      <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className,
  size = 'sm',
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: ReactNode }>;
  onChange: (id: T) => void;
  className?: string;
  size?: 'sm' | 'lg';
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex max-w-full overflow-x-auto rounded-lg border border-border bg-background/60 p-0.5 [scrollbar-width:none]', size === 'lg' && 'rounded-xl p-1', className)}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-ai/15 aria-pressed:text-ai cursor-pointer',
            size === 'lg' ? 'h-9 rounded-lg px-4 text-[13px]' : 'h-7 rounded-md px-3 text-xs'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Section({
  title,
  extra,
  children,
  className,
}: {
  title: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('border-b border-border px-5 py-5 last:border-b-0', className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-[13px] font-semibold text-foreground">{title}</h3>
        {extra && <div className="text-[11px] text-muted-foreground">{extra}</div>}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, extra, children }: { label: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex h-5 items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="truncate">{label}</span>
        {extra}
      </div>
      {children}
    </div>
  );
}

/** 键值列表：侧栏摘要与统计统一用它。 */
export function Rows({
  items,
}: {
  items: ReadonlyArray<{ label: string; value: ReactNode; tone?: string }>;
}) {
  return (
    <dl className="divide-y divide-border/60 font-tabular">
      {items.map(({ label, value, tone }) => (
        <div key={label} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className={cn('min-w-0 truncate font-medium text-foreground', tone)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 指标条：与回测实验室一致，用竖线分隔而不是独立卡片。 */
export function MetricStrip({
  items,
  className,
}: {
  items: ReadonlyArray<{ label: string; value: ReactNode; sub?: ReactNode; tone?: string }>;
  className?: string;
}) {
  return (
    <dl
      className={cn(
        'grid shrink-0 grid-cols-2 gap-x-4 gap-y-4 border-b border-border px-5 py-5 font-tabular @xl/studio:grid-cols-3',
        className
      )}
    >
      {items.map(({ label, value, sub, tone }) => (
        <div key={label} className="min-w-0">
          <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
          <dd className={cn('my-0.5 truncate text-xl font-semibold tracking-tight text-foreground', tone)}>{value}</dd>
          {sub && <dd className="truncate text-[11px] text-muted-foreground">{sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-64 flex-1 flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-2 text-muted-foreground/50">{icon}</div>
      <p className="text-xs font-medium text-foreground">{title}</p>
      <p className="mt-1 max-w-md text-[11px] text-muted-foreground">{hint}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
