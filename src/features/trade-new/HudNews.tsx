import { memo, useMemo, useState } from 'react';
import { ChevronRight, ExternalLink, Radio, RefreshCw, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { getDisplayTitle, type NewsCategory, type NewsItem, useNewsStore } from '@/shared/news-feed/newsStore';
import './hud-news.css';

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit',
});
const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});
const assets = {
  BTC: /比特币|大饼|bitcoin|\bb\s*t\s*c(?:usdt)?\b/i,
  ETH: /以太|ethereum|\be\s*t\s*h(?:usdt)?\b/i,
  SOL: /索拉纳|solana|\bs\s*o\s*l(?:usdt)?\b/i,
};
type Asset = keyof typeof assets;
const tickers = Object.keys(assets) as Asset[];
const categories = { ALL: '全部', CRYPTO: '加密', MACRO: '宏观' };
interface Filters {
  today: boolean;
  category: NewsCategory;
  important: boolean;
  asset?: Asset;
}

function parseFilters(input: string): Filters {
  const query = input.normalize('NFKC');
  return {
    today: /今天|今日|当天|today/i.test(query),
    category: /宏观|macro/i.test(query) ? 'MACRO' : /加密|币圈|crypto/i.test(query) ? 'CRYPTO' : 'ALL',
    important: /重要|重磅|高影响|重大|high impact/i.test(query),
    asset: tickers.find(asset => assets[asset].test(query)),
  };
}

function filterNews(items: NewsItem[], filters: Filters, date: string) {
  // NewsItem.symbols may include fallback assets, so only filter by explicit mentions.
  return items.filter(item =>
    item.id.startsWith('news-') &&
    (!filters.today || day.format(item.publishedAt) === date) &&
    (filters.category === 'ALL' || item.category === filters.category) &&
    (!filters.important || item.importance >= 68) &&
    (!filters.asset || assets[filters.asset].test([item.title, item.titleZh, item.titleEn].join(' ')))
  ).sort((a, b) => b.publishedAt - a.publishedAt);
}

export function getHudHeadlines(items: NewsItem[], query = '') {
  return filterNews(items, parseFilters(query), day.format(Date.now()));
}

function Details({ item, title }: { item: NewsItem; title: string }) {
  return (
    <div className="hn-detail">
      <div className="hn-stamp">
        <b>{item.source}</b>
        <time>{day.format(item.publishedAt)} {clock.format(item.publishedAt)}</time>
      </div>
      <h3>{title}</h3>
      {title !== item.title && <p>{item.title}</p>}
      <div className="hn-impact">
        <span>{item.aiScored ? 'DeepSeek 影响指数' : '影响指数'}</span>
        <strong>{item.importance}<small> / 100</small></strong>
      </div>
      <div className="hn-scale" aria-hidden><div style={{ width: item.importance + '%' }} /></div>
      <p>{item.impactBreakdown}</p>
      {/^https?:\/\//i.test(item.link) && (
        <a href={item.link} target="_blank" rel="noopener noreferrer">查看原文 <ExternalLink size={13} /></a>
      )}
    </div>
  );
}

export function HudNews({ compact, query = '' }: { compact: boolean; query?: string }) {
  return <NewsFeed key={query} compact={compact} query={query} />;
}

const NewsFeed = memo(function NewsFeed({ compact, query }: { compact: boolean; query: string }) {
  const items = useNewsStore(s => s.items);
  const language = useNewsStore(s => s.language);
  const loading = useNewsStore(s => s.newsLoading);
  const error = useNewsStore(s => s.newsError);
  const refresh = useNewsStore(s => s.fetchRealNews);
  const reduce = useReducedMotion();
  const [filters, setFilters] = useState(() => parseFilters(query));
  const [selected, setSelected] = useState<string>();
  const today = day.format(Date.now());
  const articles = useMemo(() => filterNews(items, filters, today), [items, filters, today]);
  const focused = articles.find(item => item.id === selected) ?? articles[0];
  const update = (change: Partial<Filters>) => {
    setFilters({ ...filters, ...change });
    setSelected(undefined);
  };
  const reset = () => update(parseFilters(''));
  const hasFilters = filters.today || filters.important || filters.category !== 'ALL' || !!filters.asset;

  return (
    <div className="hn-feed font-tabular" data-compact={compact}>
      <div className="hn-heading">
        <h2><Radio />市场快讯<span>{articles.length}</span></h2>
        <span>UTC+8</span>
        <button type="button" title="刷新快讯" aria-label="刷新快讯" disabled={loading} onClick={() => void refresh()}>
          <motion.span animate={{ rotate: loading && !reduce ? 360 : 0 }}
            transition={loading && !reduce ? { duration: 1.5, repeat: Infinity, ease: 'linear' } : { duration: 0 }}>
            <RefreshCw size={14} />
          </motion.span>
        </button>
      </div>
      <div className="hn-filters" role="group" aria-label="资讯筛选">
        <button aria-pressed={!filters.today} onClick={() => update({ today: false })}>最新</button>
        <button aria-pressed={filters.today} onClick={() => update({ today: true })}>今日</button>
        <i />
        {(Object.keys(categories) as NewsCategory[]).map(category => (
          <button key={category} aria-pressed={filters.category === category} onClick={() => update({ category })}>
            {categories[category]}
          </button>
        ))}
        <button title="影响指数 ≥ 68" aria-pressed={filters.important} onClick={() => update({ important: !filters.important })}>重要</button>
        <div className="hn-assets">
          {tickers.map(asset => (
            <button key={asset} aria-pressed={filters.asset === asset}
              onClick={() => update({ asset: asset === filters.asset ? undefined : asset })}>{asset}</button>
          ))}
        </div>
      </div>
      {filters.asset && <button className="hn-clear" onClick={() => update({ asset: undefined })}>
        {filters.asset} <X size={12} />
      </button>}
      {error && <div className="hn-error" title={error} role="status">
        {articles.length ? '刷新失败，显示上次结果' : '暂时无法连接资讯源'}
        <button onClick={() => void refresh()}>重试</button>
      </div>}
      {focused ? (
        <div className="hn-body">
          <div className="hn-list" key={JSON.stringify(filters)} aria-label="新闻列表">
            {articles.map(item => {
              const title = getDisplayTitle(item, language);
              const date = day.format(item.publishedAt);
              const expanded = item.id === selected;
              return (
                <article key={item.id} data-focus={focused === item} data-strong={item.importance >= 68}>
                  <button className="hn-story" aria-pressed={expanded} onClick={() => setSelected(expanded ? undefined : item.id)}>
                    <time title={date + ' ' + clock.format(item.publishedAt) + ' UTC+8'}>
                      {clock.format(item.publishedAt)}
                      {date !== today && <small>{date.slice(5)}</small>}
                    </time>
                    <span>
                      <span className="hn-title">{title}</span>
                      <span className="hn-meta">
                        <b>{item.source}</b>{categories[item.category]}
                        <small title="影响指数">{item.importance}</small>
                      </span>
                    </span>
                    <ChevronRight size={13} />
                  </button>
                  {expanded && <Details item={item} title={title} />}
                </article>
              );
            })}
          </div>
          <aside key={focused.id} className="hn-reader" aria-label="快讯详情">
            <Details item={focused} title={getDisplayTitle(focused, language)} />
          </aside>
        </div>
      ) : !error && (
        <div className="hn-empty" role="status">
          {loading ? '正在同步快讯…' : hasFilters ? '暂无符合条件的快讯' : '暂无快讯'}
          {!loading && <button onClick={hasFilters ? reset : () => void refresh()}>{hasFilters ? '查看全部快讯' : '刷新快讯'}</button>}
        </div>
      )}
    </div>
  );
});
