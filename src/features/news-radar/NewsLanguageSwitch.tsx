import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import { useNewsStore } from '@/shared/news-feed/newsStore';

export function NewsLanguageSwitch({ glass = false }: { glass?: boolean }) {
  const language = useNewsStore((s) => s.language);
  const setLanguage = useNewsStore((s) => s.setLanguage);

  return (
    <div role="group" aria-label="界面语言" className="flex items-center rounded-md bg-muted p-0.5 text-[10px] font-medium ring-1 ring-border">
      <button data-glass-host={glass ? '' : undefined}
        type="button"
        aria-label="切换为简体中文"
        aria-pressed={language === 'zh'}
        onClick={() => setLanguage('zh')}
        className="cursor-pointer rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-buy/20 aria-pressed:text-buy"
      >
        {glass && <GlassLayer material="tinted" pull={false} />}
        <span translate="no">中</span>
      </button>
      <button data-glass-host={glass ? '' : undefined}
        type="button"
        aria-label="切换为英文"
        aria-pressed={language === 'en'}
        onClick={() => setLanguage('en')}
        className="cursor-pointer rounded px-1.5 py-0.5 text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
      >
        {glass && <GlassLayer material="tinted" pull={false} />}
        EN
      </button>
    </div>
  );
}
