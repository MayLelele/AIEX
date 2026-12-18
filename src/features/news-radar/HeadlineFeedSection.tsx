import { useMarketStore } from '@/shared/binance/marketStore';
import { PanelSkeleton } from '@/shared/ui/PanelSkeleton';
import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import { memo, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ExternalLink, RefreshCw } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { listItemVariants, springGentle } from '@/shared/motion/presets';
import { getDisplayTitle, type NewsCategory, useNewsStore } from '@/shared/news-feed/newsStore';
import { ImportanceFilterButton, type ImportanceTier } from './ImportanceFilterButton';

const IMPORTANCE_TIERS: ImportanceTier[] = [
  { value: 0, shortLabel: '全部', label: '常规及以上', desc: '展示全部快讯', tone: 'neutral' },
  { value: 50, shortLabel: '温和', label: '温和波动', desc: '影响指数 ≥ 50', tone: 'buy' },
  { value: 68, shortLabel: '较高', label: '较高波动', desc: '影响指数 ≥ 68', tone: 'warning' },
  { value: 82, shortLabel: '剧烈', label: '剧烈波动', desc: '影响指数 ≥ 82', tone: 'sell' },
];

function formatRelativeCn(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}小时前`;
  return `${Math.floor(diffHr / 24)}天前`;
}

function formatClockHm(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

const aliases: Record<string, string> = {
  bitcoin: 'BTC', 比特币: 'BTC', ethereum: 'ETH', 以太坊: 'ETH', 以太币: 'ETH', solana: 'SOL', 狗狗币: 'DOGE',
};

function mentionedContracts(text: string, contracts: Set<string>) {
  const matches = text.match(/比特币|以太坊|以太币|狗狗币|\b(?:bitcoin|ethereum|solana)\b|\b[A-Z0-9]{2,18}\b/gi) ?? [];
  const result = new Set<string>();
  for (const word of matches) {
    const base = aliases[word.toLowerCase()] ?? (word === word.toUpperCase() ? word.replace(/USDT$/, '') : '');
    if (/^(AI|US|API|ETF|USD|CEO|CPI|FED|GDP|SEC|NFT|VIP|TVL|ATH|IPO|EU|UK|LIST|ALL|OPEN|ON|OFF|NEW|HIGH|LOW|BIG|GO|ONE|MOVE|TRUMP)$/.test(word)) continue;
    if (base && contracts.has(base + 'USDT')) result.add(base);
    if (result.size === 3) break;
  }
  return [...result];
}

const QuoteTag = memo(function QuoteTag({ coin }: { coin: string }) {
  const change = useMarketStore(state => {
    const ticker = state.tickers[coin + 'USDT'];
    return ticker?.volume24hUsd > 0 && Number.isFinite(ticker.priceChangePercent)
      ? ticker.priceChangePercent.toFixed(2) : null;
  });
  const value = Number(change);
  return (
    <span translate="no" className={cn('rounded px-1.5 py-0.5 text-[10.5px] font-medium font-tabular',
      value > 0 ? 'bg-buy/10 text-buy' : value < 0 ? 'bg-sell/10 text-sell' : 'bg-muted text-muted-foreground')}>
      {coin}{change && ` 24h ${value > 0 ? '+' : ''}${change}%`}
    </span>
  );
});

export function HeadlineFeedSection({
  onSelected,
  roomy = false,
  glass = false,
  animated = false,
}: {
  onSelected?: () => void;
  roomy?: boolean;
  glass?: boolean;
  animated?: boolean;
}) {
  const contracts = useMarketStore(s => s.contracts);
  const listings = useMemo(() => new Set(contracts), [contracts]);
  const items = useNewsStore((s) => s.items);
  const selectedNewsId = useNewsStore((s) => s.selectedNewsId);
  const language = useNewsStore((s) => s.language);
  const translating = useNewsStore((s) => s.translating);
  const translatingNewsIds = useNewsStore((s) => s.translatingNewsIds);
  const reducedMotion = useReducedMotion();
  const animateRows = animated && !reducedMotion;
  const loading = useNewsStore((s) => s.newsLoading);
  const error = useNewsStore((s) => s.newsError);
  const selectNews = useNewsStore((s) => s.selectNews);
  const fetchRealNews = useNewsStore((s) => s.fetchRealNews);
  const [category, setCategory] = useState<NewsCategory>('ALL');
  const [minImportance, setMinImportance] = useState(0);
  const [showDetails, setShowDetails] = useState(false);

  const categoryItems = useMemo(() => {
    return items.filter((item) => {
      if (item.id.startsWith('cal-focus-') || item.id.startsWith('sig-')) return false;
      if (category !== 'ALL' && item.category !== category) return false;
      return true;
    });
  }, [items, category]);

  const tierCounts = useMemo(() => {
    const map: Record<number, number> = {};
    for (const tier of IMPORTANCE_TIERS) {
      map[tier.value] = categoryItems.filter((item) => item.importance >= tier.value).length;
    }
    return map;
  }, [categoryItems]);

  const filtered = useMemo(() => {
    return categoryItems
      .filter((item) => item.importance >= minImportance)
      .sort((a, b) => b.publishedAt - a.publishedAt);
  }, [categoryItems, minImportance]);

  const timeline = useMemo(() => filtered.map((item, index) => {
    const date = new Date(item.publishedAt);
    return {
      item, date,
      newDay: !index || date.toDateString() !== new Date(filtered[index - 1].publishedAt).toDateString(),
      coins: mentionedContracts(item.title + ' ' + (item.summary ?? ''), listings),
    };
  }), [filtered, listings]);

  return (
    <div className="@container/news flex h-full min-h-0 flex-col overflow-hidden">
      {/* 分类胶囊 + 重要性阈值按钮 + 详情开关 + 刷新 */}
      <div className={cn('border-b border-border px-2.5 py-2', roomy && 'px-4')}>
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'ALL', label: '全部' },
                { id: 'CRYPTO', label: '加密货币' },
                { id: 'MACRO', label: '金融宏观' },
              ] as const
            ).map((cat) => (
              <button data-glass-host={glass ? '' : undefined}
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                aria-pressed={category === cat.id}
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                  category === cat.id
                    ? 'bg-foreground text-background'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                )}
              >
                {glass && <GlassLayer material="tinted" pull={false} />}
                {cat.label}
              </button>
            ))}
            {!animated && translating && language === 'zh' && (
              <span className="ml-1 shrink-0 text-[9px] text-buy animate-pulse">译文中...</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <ImportanceFilterButton
              tiers={IMPORTANCE_TIERS}
              value={minImportance}
              onChange={setMinImportance}
              counts={tierCounts}
              heading="波动重要性门槛"
              tooltip="按波动阈值筛选快讯重要性"
            />
            <button data-glass-host={glass ? '' : undefined}
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-pressed={showDetails}
              title={showDetails ? '收起快讯摘要' : '展开原文摘要与发布时间'}
              className={cn(
                'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                showDetails
                  ? 'bg-secondary text-foreground'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              )}
            >
              {glass && <GlassLayer material="tinted" pull={false} />}
              详情
            </button>
            <button data-glass-host={glass ? '' : undefined}
              type="button"
              onClick={() => void fetchRealNews()}
              disabled={loading}
              aria-label="刷新快讯"
              title="刷新真实快讯流"
              className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              {glass && <GlassLayer material="tinted" pull={false} />}
              <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
            </button>
          </div>
        </div>
      </div>

      <motion.div layoutScroll={animateRows} className="min-h-0 flex-1 overflow-y-auto py-1 [scrollbar-width:thin]">
        {loading && items.length === 0 ? (
          <PanelSkeleton shape="feed" label="正在加载资讯" className="h-80 max-h-full" />
        ) : error && filtered.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-sell/90">{error}</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-[11px] text-muted-foreground/80">
            暂无匹配该筛选条件的新闻，可适当调低重要性滑块
          </div>
        ) : (
          timeline.map(({ item, date, newDay, coins }) => {
            const important = item.importance >= 82;
            const elevated = item.importance >= 68;
            const foreign = item.summary && (language === 'zh') !== /[一-鿿]/.test(item.summary);
            const summary = !foreign || showDetails ? item.summary : undefined;
            const bullish = item.sentiment === 'BULLISH';
            const isSelected = item.id === selectedNewsId;
            const pendingTitle = animated && language === 'zh' && !item.titleZh && translatingNewsIds.has(item.id);
            const title = getDisplayTitle(item, language);
            return (
              <motion.div
                key={item.id}
                layout={animateRows ? 'position' : false}
                variants={animateRows ? listItemVariants : undefined}
                initial={animateRows ? 'initial' : false}
                animate={animateRows ? 'animate' : undefined}
                transition={{ layout: springGentle }}
                className={cn(
                  'relative grid grid-cols-[42px_1fr] gap-x-3 px-2.5 @[520px]/news:grid-cols-[82px_1fr] @[520px]/news:gap-x-5 @[520px]/news:px-4',
                  isSelected ? 'bg-ai/5' : 'hover:bg-muted/35'
                )}
              >
                <div className="relative border-r border-dashed border-foreground/15 pr-2.5 pt-3 text-right @[520px]/news:pr-3.5 @[520px]/news:pt-4">
                  <span aria-hidden className={cn('absolute -right-px top-[22px] size-1.5 translate-x-[40%] rounded-full ring-2 ring-card @[520px]/news:top-[26px]',
                    isSelected ? 'bg-ai ring-ai/20' : elevated ? 'bg-warning' : 'bg-muted-foreground/60')} />
                  <time dateTime={date.toISOString()}
                    title={item.receivedAt === undefined ? date.toLocaleString() : `发布 ${date.toLocaleString()} · 收录 ${formatClockHm(item.receivedAt)}`}
                    className="text-[10.5px] text-muted-foreground font-tabular @[520px]/news:text-xs">
                    {formatClockHm(item.publishedAt)}
                  </time>
                  {newDay && (
                    <span translate="no" className="mt-1.5 inline-flex w-7 flex-col overflow-hidden rounded-md border border-border text-center font-tabular @[520px]/news:absolute @[520px]/news:top-4 @[520px]/news:left-0 @[520px]/news:mt-0">
                      <strong className="text-xs leading-4 text-foreground/85">{date.getDate()}</strong>
                      <span className="bg-foreground/10 text-[9px] leading-3 text-muted-foreground">{date.toLocaleString(language, { month: 'short' })}</span>
                    </span>
                  )}
                </div>
                <div className="min-w-0 py-3 pr-1 @[520px]/news:py-4">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    title="设为交易台 AI 的研判焦点"
                    onClick={() => { selectNews(item.id); onSelected?.(); }}
                    className={cn('block w-full cursor-pointer text-left text-[13px] font-semibold leading-5 [overflow-wrap:anywhere] @[520px]/news:text-sm',
                      important ? 'text-warning' : 'text-foreground', roomy && 'text-sm')}
                  >
                    <span translate="no">
                      {animated ? (
                        <motion.span
                          key={title}
                          translate="no"
                          initial={animateRows && title !== item.title ? { opacity: 0.65 } : false}
                          animate={pendingTitle && animateRows ? { opacity: [1, 0.68, 1] } : { opacity: 1 }}
                          transition={pendingTitle && animateRows
                            ? { duration: 1.55, repeat: Infinity, ease: 'easeInOut' }
                            : { duration: animateRows ? 0.24 : 0 }}
                          className={pendingTitle ? 'text-ai' : undefined}
                        >
                          {title}
                        </motion.span>
                      ) : title}
                    </span>
                    {summary && <span translate="no" className={cn('mt-1.5 text-xs font-normal leading-[1.65] text-foreground/70 @[520px]/news:text-[13px]',
                      showDetails ? 'block' : 'line-clamp-2 @[520px]/news:line-clamp-3')}>{summary}</span>}
                  </button>
                  {coins.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">
                    {coins.map(coin => <QuoteTag key={coin} coin={coin} />)}
                  </div>}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-muted-foreground">
                    <span translate="no">{item.source}</span>
                    {item.sentiment !== 'NEUTRAL' && (
                      <span className={cn('inline-flex items-center gap-0.5', bullish ? 'text-buy' : 'text-sell')}
                        title={item.impactBreakdown}>
                        {bullish ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                        {bullish ? '利好' : '利空'}
                      </span>
                    )}
                    <span title={item.impactBreakdown} className={cn('font-tabular', elevated && 'text-warning')}>
                      {item.volatilityTier === 'EXTREME' ? '剧烈波动' : item.volatilityTier === 'HIGH' ? '较高波动'
                        : item.volatilityTier === 'MODERATE' ? '温和波动' : '常规'} {item.importance}
                    </span>
                    {showDetails && <span>{formatRelativeCn(item.publishedAt)}</span>}
                    {/^https?:\/\//i.test(item.link) && (
                      <a href={item.link} target="_blank" rel="noreferrer" aria-label="查看原文" title="查看原文"
                        className="ml-auto inline-flex items-center gap-1 hover:text-foreground">
                        <ExternalLink size={12} />原文
                      </a>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })
        )}
      </motion.div>
    </div>
  );
}

