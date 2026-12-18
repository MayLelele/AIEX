import { WORKSPACE_EXTRAS, type AppPage, useLayoutStore } from '@/shared/layout/layoutStore';
import { cn } from '@/shared/lib/cn';

export function WorkspaceNavigation() {
  const active = useLayoutStore(s=>s.activePage);
  const navigate = useLayoutStore(s=>s.setActivePage);
  const extras = useLayoutStore(s=>s.workspaceExtras);
  const pages = extras.filter((page):page is Exclude<AppPage,'terminal'>=>page!=='account');
  if (!pages.length) return null;
  return <div className="ml-1 flex shrink-0 items-center gap-1 border-l border-border pl-2">
    {pages.map(page=>
      <a key={page} href={'?page='+page} aria-current={active===page?'page':undefined}
        onClick={e=>{
          if (e.button || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          navigate(page);
        }}
        className={cn('rounded-md px-3 py-2 text-sm leading-4 font-medium',
          active===page?'bg-secondary text-foreground':'text-muted-foreground hover:bg-muted hover:text-foreground')}>
        {WORKSPACE_EXTRAS[page]}
      </a>)}
  </div>;
}
