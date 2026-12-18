import { RotateCcw } from 'lucide-react';
import { WORKSPACE_MODULES, useLayoutStore } from '@/shared/layout/layoutStore';
import { cn } from '@/shared/lib/cn';

export function ModuleSettings() {
  const modules = useLayoutStore((state) => state.modules);
  const toggleModule = useLayoutStore((state) => state.toggleModule);
  const resetLayout = useLayoutStore((state) => state.resetLayout);
  const visibleCount = WORKSPACE_MODULES.filter(({ key }) => modules[key]).length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">模块管理</h3>
          <span className="text-xs text-muted-foreground font-tabular">{visibleCount}/{WORKSPACE_MODULES.length}</span>
        </div>
        <button
          type="button"
          onClick={resetLayout}
          title="恢复默认模块显隐与默认拖拽布局"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-secondary px-2.5 py-1.5 text-xs text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
        >
          <RotateCcw className="size-3" aria-hidden="true" />
          重置布局
        </button>
      </div>
      <div className="divide-y divide-border rounded-lg border border-border bg-card">
        {WORKSPACE_MODULES.map(({ key, label }) => {
          const enabled = modules[key];
          return (
            <button
              key={key}
              type="button"
              role="switch"
              aria-checked={enabled}
              disabled={enabled && visibleCount <= 1}
              onClick={() => toggleModule(key)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs text-foreground hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring disabled:cursor-default disabled:opacity-60"
            >
              <span>{label}</span>
              <span aria-hidden="true" className={cn(
                'inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors',
                enabled ? 'bg-buy' : 'bg-secondary ring-1 ring-border'
              )}>
                <span className={cn(
                  'size-3 rounded-full bg-foreground shadow-xs transition-transform',
                  enabled ? 'translate-x-3.5' : 'translate-x-0.5'
                )} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
