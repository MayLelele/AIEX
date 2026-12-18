import { memo } from 'react';
import type { Pane } from './deskLayout';
import { cn } from '@/shared/lib/cn';

export type PaneMeta = {
  category: '行情与图表' | '交易与盘口' | '智能策略' | 'AI 猎杀专席' | '账户与记录' | '情报数据';
  tagline: string;
  highlights: string[];
};

export const paneMeta: Record<Pane, PaneMeta> = {
  chart: {
    category: '行情与图表',
    tagline: '多周期 K 线主图、技术指标、绘图工具与历史回放',
    highlights: ['蜡烛 / 面积图', '副图指标', '历史回放'],
  },
  market: {
    category: '行情与图表',
    tagline: '永续合约、现货与美股实时报价与 24h 涨跌排行',
    highlights: ['实时涨跌', '成交额', '一键切币'],
  },
  favorites: {
    category: '行情与图表',
    tagline: '跨品种自选星标清单，快速盯盘与切换核心标的',
    highlights: ['自选分组', '实时报价', '快速切换'],
  },
  detail: {
    category: '行情与图表',
    tagline: '24h 价格区间、合约持仓量、阶段表现与资产简介',
    highlights: ['价格区间', '阶段涨跌', '链上概况'],
  },
  trade: {
    category: '交易与盘口',
    tagline: '市价 / 限价模拟下单、杠杆调节与止盈止损设置',
    highlights: ['双向开仓', '杠杆调节', 'TP / SL'],
  },
  orderbook: {
    category: '交易与盘口',
    tagline: '买卖五档至多档实时盘口深度与累计挂单分布',
    highlights: ['深度热条', '买卖价差', '盘口联动'],
  },
  recentTrades: {
    category: '交易与盘口',
    tagline: '毫秒级逐笔主动成交明细与多空方向流',
    highlights: ['逐笔撮合', '方向着色', '量能脉冲'],
  },
  ai: {
    category: '智能策略',
    tagline: 'AI 多方案策略研判、信号置信度与一键执行',
    highlights: ['多方案对比', '风控建议', '一键跟单'],
  },
  auto: {
    category: '智能策略',
    tagline: '自动托管交易引擎、策略状态监控与收益跟踪',
    highlights: ['自动执行', '状态监控', '风控保护'],
  },
  positions: {
    category: '账户与记录',
    tagline: '当前合约持仓明细、未实现盈亏、强平价与快捷平仓',
    highlights: ['实时 PnL', '强平预警', '快捷平仓'],
  },
  orders: {
    category: '账户与记录',
    tagline: '当前挂单、条件触发委托与批量撤单管理',
    highlights: ['限价挂单', '条件单', '一键撤单'],
  },
  history: {
    category: '账户与记录',
    tagline: '历史成交明细、已实现盈亏与手续费流水复盘',
    highlights: ['盈亏复盘', '成交均价', '完整流水'],
  },
  news: {
    category: '情报数据',
    tagline: '7×24 加密与宏观快讯流、AI 情绪标注与关联币种',
    highlights: ['实时快讯', '利多 / 利空', '币种关联'],
  },
  calendar: {
    category: '情报数据',
    tagline: '全球宏观经济事件倒计时、重要星级与前值预期对比',
    highlights: ['CPI / 议息', '重要星级', '预期对比'],
  },
  smartmoney: {
    category: '情报数据',
    tagline: 'Hyperliquid 顶级交易员榜单与多空持仓共识追踪',
    highlights: ['聪明钱榜单', '多空共识', '胜率追踪'],
  },
  etf: {
    category: '情报数据',
    tagline: 'BTC 现货 ETF 双向总流入与总流出、BTC 价格联动及机构快讯',
    highlights: ['流入 / 流出拆解', 'BTC 价格叠加', '机构排行与资讯'],
  },
  marketData: {
    category: '情报数据',
    tagline: '五因子市场风险偏好指数、跨资产对比、全球流动性与 DeepSeek 宏观研报',
    highlights: ['风险偏好指数', '跨资产表现', '合约与宏观研报'],
  },
  absorptionTape: {
    category: 'AI 猎杀专席',
    tagline: '多空止损池磁吸天平、三维接针吸收分、诱多诱空预警与主力扫单流',
    highlights: ['磁吸天平', '吸收分诊断', '诱多 / 诱空预警'],
  },
  strategyStudio: { category: '智能策略', tagline: '创建、编排和回测策略，批准模拟运行', highlights: ['策略画布', '历史回测', '策略管理'] },
  riskCenter: { category: '智能策略', tagline: '管理策略账户、权限与风险限额', highlights: ['资金划转', '紧急熔断', '操作审计'] },
  followFeed: { category: '智能策略', tagline: '关注交易员，查看持仓动态并模拟跟单', highlights: ['关注列表', '链上持仓', '模拟跟单'] },
  sniperConsole: {
    category: 'AI 猎杀专席',
    tagline: 'DeepSeek 流式热力战术推演与 ATR 以损定仓一键反手/接针埋伏执行舱',
    highlights: ['流式战术推演', '以损定仓', '一键接针狙击'],
  },
};

export const paneGroups: Array<{ title: PaneMeta['category']; items: Pane[] }> = [
  { title: '行情与图表', items: ['chart', 'market', 'favorites', 'detail'] },
  { title: '交易与盘口', items: ['trade', 'orderbook', 'recentTrades'] },
  { title: '智能策略', items: ['ai', 'auto', 'strategyStudio', 'riskCenter', 'followFeed'] },
  { title: 'AI 猎杀专席', items: ['absorptionTape', 'sniperConsole'] },
  { title: '账户与记录', items: ['positions', 'orders', 'history'] },
  { title: '情报数据', items: ['marketData', 'etf', 'smartmoney', 'news', 'calendar'] },
];

/**
 * 迷你窗口框架：模拟真实终端面板的顶部标签条 + 内嵌内容区
 */
function MiniFrame({
  tab,
  badge,
  children,
}: {
  tab: string;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex h-[136px] w-full flex-col overflow-hidden rounded-lg border border-border/80 bg-background/95 shadow-inner select-none">
      {/* 迷你面板顶栏 */}
      <div className="flex h-5 shrink-0 items-center justify-between border-b border-border/60 bg-card/90 px-2">
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-ai/80" />
          <span className="text-[9px] font-medium tracking-tight text-foreground/90">{tab}</span>
        </div>
        {badge ? (
          <span className="rounded bg-secondary/90 px-1 py-[1px] text-[8px] font-medium text-muted-foreground">
            {badge}
          </span>
        ) : (
          <div className="flex items-center gap-0.5 opacity-45">
            <span className="h-1 w-2.5 rounded-full bg-muted-foreground" />
            <span className="h-1 w-1 rounded-full bg-muted-foreground" />
          </div>
        )}
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden p-2">{children}</div>
    </div>
  );
}

/** 1. K 线主图缩略图 */
function ChartThumb() {
  const candles = [
    { x: 10, o: 58, c: 50, h: 46, l: 62, up: true },
    { x: 20, o: 50, c: 55, h: 47, l: 59, up: false },
    { x: 30, o: 55, c: 44, h: 40, l: 58, up: true },
    { x: 40, o: 44, c: 38, h: 34, l: 48, up: true },
    { x: 50, o: 38, c: 45, h: 36, l: 49, up: false },
    { x: 60, o: 45, c: 41, h: 37, l: 48, up: true },
    { x: 70, o: 41, c: 31, h: 27, l: 43, up: true },
    { x: 80, o: 31, c: 35, h: 28, l: 39, up: false },
    { x: 90, o: 35, c: 25, h: 20, l: 37, up: true },
    { x: 100, o: 25, c: 29, h: 22, l: 33, up: false },
    { x: 110, o: 29, c: 19, h: 14, l: 31, up: true },
    { x: 120, o: 19, c: 23, h: 16, l: 27, up: false },
    { x: 130, o: 23, c: 15, h: 11, l: 25, up: true },
    { x: 140, o: 15, c: 18, h: 12, l: 22, up: false },
  ];
  return (
    <MiniFrame tab="BTC/USDT · 15m" badge="+2.84%">
      <div className="flex h-full flex-col">
        <div className="mb-1 flex items-center gap-1 text-[8px] font-tabular">
          <span className="text-foreground font-semibold">94,820.50</span>
          <span className="text-warning">MA7 94,510</span>
          <span className="text-ai">EMA25 93,980</span>
        </div>
        <svg className="min-h-0 w-full flex-1" viewBox="0 0 180 86" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="thumb-chart-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ai)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--ai)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* 网格 */}
          <path
            d="M0 18H154 M0 40H154 M0 62H154 M42 0V86 M92 0V86 M142 0V86"
            stroke="var(--border)"
            strokeWidth="0.7"
            opacity="0.7"
          />
          {/* 面积衬底与均线 */}
          <path
            d="M6 56 Q44 42 74 36 T144 16 L144 74 L6 74 Z"
            fill="url(#thumb-chart-area)"
          />
          <path
            d="M6 56 Q44 42 74 36 T144 16"
            fill="none"
            stroke="var(--ai)"
            strokeWidth="1.2"
            opacity="0.85"
          />
          <path
            d="M6 62 Q48 52 84 44 T144 26"
            fill="none"
            stroke="var(--warning)"
            strokeWidth="1"
            strokeDasharray="2 1.5"
            opacity="0.75"
          />
          {/* 蜡烛与成交量 */}
          {candles.map((k, i) => {
            const color = k.up ? 'var(--buy)' : 'var(--sell)';
            const top = Math.min(k.o, k.c);
            const height = Math.max(2.5, Math.abs(k.c - k.o));
            const vol = 6 + ((i * 11 + 5) % 13);
            return (
              <g key={k.x}>
                <line x1={k.x} y1={k.h} x2={k.x} y2={k.l} stroke={color} strokeWidth="1" />
                <rect x={k.x - 2.6} y={top} width="5.2" height={height} rx="0.8" fill={color} />
                <rect
                  x={k.x - 2.4}
                  y={85 - vol}
                  width="4.8"
                  height={vol}
                  rx="0.5"
                  fill={color}
                  opacity="0.32"
                />
              </g>
            );
          })}
          {/* 现价虚线 + 右侧价格标尺 */}
          <line x1="0" y1="18" x2="154" y2="18" stroke="var(--buy)" strokeWidth="0.8" strokeDasharray="2 2" />
          <rect x="155" y="13" width="25" height="10" rx="2" fill="var(--buy)" />
          <text x="167.5" y="20" textAnchor="middle" fontSize="6" fill="var(--buy-foreground)" fontWeight="600">
            94.8k
          </text>
          <text x="167.5" y="42" textAnchor="middle" fontSize="5.5" fill="var(--muted-foreground)">
            93.5k
          </text>
          <text x="167.5" y="64" textAnchor="middle" fontSize="5.5" fill="var(--muted-foreground)">
            92.1k
          </text>
        </svg>
      </div>
    </MiniFrame>
  );
}

/** 2. 市场 / 3. 自选缩略图 */
function MarketThumb({ favorites = false }: { favorites?: boolean }) {
  const rows = favorites
    ? [
        { sym: 'BTC', price: '94,820', chg: '+2.84%', up: true, star: true },
        { sym: 'ETH', price: '3,412.5', chg: '+1.92%', up: true, star: true },
        { sym: 'SOL', price: '218.40', chg: '-0.85%', up: false, star: true },
        { sym: 'NVDA', price: '142.30', chg: '+3.15%', up: true, star: true },
      ]
    : [
        { sym: 'BTC', price: '94,820', chg: '+2.84%', up: true, star: true },
        { sym: 'ETH', price: '3,412.5', chg: '+1.92%', up: true, star: true },
        { sym: 'SOL', price: '218.40', chg: '-0.85%', up: false, star: false },
        { sym: 'SUI', price: '4.1820', chg: '+6.41%', up: true, star: false },
      ];
  return (
    <MiniFrame tab={favorites ? '自选' : '市场'} badge="永续 · 现货 · 美股">
      <div className="flex h-full flex-col gap-1 font-tabular">
        <div className="flex items-center justify-between text-[8px] text-muted-foreground">
          <div className="flex gap-2">
            <span className="font-medium text-ai">永续</span>
            <span>现货</span>
            <span>美股</span>
          </div>
          <span>24h 涨跌</span>
        </div>
        <div className="flex flex-1 flex-col justify-between gap-0.5">
          {rows.map((r, i) => (
            <div
              key={r.sym}
              className={cn(
                'flex items-center justify-between rounded px-1.5 py-0.5 text-[8.5px]',
                i === 0 ? 'bg-secondary/80' : 'bg-card/50',
              )}
            >
              <div className="flex items-center gap-1.5">
                <span className={cn('text-[8px]', r.star ? 'text-ai' : 'text-muted-foreground/40')}>★</span>
                <span className="font-semibold text-foreground">{r.sym}</span>
              </div>
              <span className="text-foreground/90">{r.price}</span>
              <span
                className={cn(
                  'rounded px-1 py-[0.5px] text-[7.5px] font-medium',
                  r.up ? 'bg-buy/15 text-buy' : 'bg-sell/15 text-sell',
                )}
              >
                {r.chg}
              </span>
            </div>
          ))}
        </div>
      </div>
    </MiniFrame>
  );
}

/** 4. 详情缩略图 */
function DetailThumb() {
  return (
    <MiniFrame tab="BTC 详情" badge="合约概况">
      <div className="flex h-full flex-col justify-between gap-1.5 font-tabular">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[11px] font-bold leading-tight text-foreground">94,820.50</div>
            <div className="text-[8px] text-buy">+2,618.4 (+2.84%)</div>
          </div>
          <svg className="h-6 w-16" viewBox="0 0 64 24" aria-hidden>
            <path
              d="M2 19 L12 16 L22 18 L32 10 L42 12 L52 6 L62 4"
              fill="none"
              stroke="var(--buy)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        {/* 24h 区间进度条 */}
        <div>
          <div className="mb-0.5 flex justify-between text-[7.5px] text-muted-foreground">
            <span>24h 低 91,920</span>
            <span>高 95,400</span>
          </div>
          <div className="relative h-1.5 rounded-full bg-muted">
            <div className="h-full w-[78%] rounded-full bg-gradient-to-r from-ai/60 to-buy" />
            <span className="absolute top-1/2 left-[78%] h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background bg-buy" />
          </div>
        </div>
        {/* 阶段涨跌胶囊 */}
        <div className="grid grid-cols-3 gap-1 text-center text-[7.5px]">
          <div className="rounded bg-buy/12 py-0.5 text-buy">7D +8.4%</div>
          <div className="rounded bg-buy/12 py-0.5 text-buy">30D +21%</div>
          <div className="rounded bg-sell/12 py-0.5 text-sell">资金 -0.01%</div>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 5. 交易下单缩略图 */
function TradeThumb() {
  return (
    <MiniFrame tab="模拟交易" badge="全仓 20x">
      <div className="flex h-full flex-col justify-between gap-1.5 font-tabular">
        <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-0.5 text-center text-[8px] font-medium">
          <span className="rounded bg-buy py-0.5 text-buy-foreground">做多</span>
          <span className="py-0.5 text-muted-foreground">做空</span>
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between rounded border border-border/70 bg-card px-1.5 py-0.5 text-[8px]">
            <span className="text-muted-foreground">市价</span>
            <span className="text-foreground">94,820.5</span>
          </div>
          <div className="flex items-center justify-between rounded border border-border/70 bg-card px-1.5 py-0.5 text-[8px]">
            <span className="text-muted-foreground">保证金</span>
            <span className="text-foreground">1,250 USDT</span>
          </div>
        </div>
        {/* 滑块 */}
        <div className="flex items-center gap-1">
          <div className="relative h-1 flex-1 rounded-full bg-muted">
            <div className="h-full w-1/2 rounded-full bg-buy" />
          </div>
          <span className="text-[7.5px] text-muted-foreground">50%</span>
        </div>
        <div className="rounded-md bg-buy/90 py-1 text-center text-[8.5px] font-semibold text-buy-foreground">
          买入 / 做多 BTC
        </div>
      </div>
    </MiniFrame>
  );
}

/** 6. 盘口深度缩略图 */
function OrderbookThumb() {
  const asks = [
    { p: '94,824.5', q: '1.82', w: 74 },
    { p: '94,823.0', q: '0.94', w: 46 },
    { p: '94,821.5', q: '0.51', w: 28 },
  ];
  const bids = [
    { p: '94,820.0', q: '0.68', w: 34 },
    { p: '94,818.5', q: '1.45', w: 62 },
    { p: '94,817.0', q: '2.31', w: 86 },
  ];
  return (
    <MiniFrame tab="盘口深度" badge="0.5">
      <div className="flex h-full flex-col justify-between font-tabular text-[8px]">
        <div className="space-y-[2px]">
          {asks.map((row) => (
            <div key={row.p} className="relative flex justify-between px-1 py-[1px]">
              <span
                className="pointer-events-none absolute inset-y-0 right-0 rounded-l bg-sell/18"
                style={{ width: `${row.w}%` }}
              />
              <span className="relative text-sell">{row.p}</span>
              <span className="relative text-muted-foreground">{row.q}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-y border-border/60 py-0.5 px-1">
          <span className="text-[9.5px] font-bold text-buy">94,820.5</span>
          <span className="text-[7.5px] text-muted-foreground">标记 94,819.8</span>
        </div>
        <div className="space-y-[2px]">
          {bids.map((row) => (
            <div key={row.p} className="relative flex justify-between px-1 py-[1px]">
              <span
                className="pointer-events-none absolute inset-y-0 right-0 rounded-l bg-buy/18"
                style={{ width: `${row.w}%` }}
              />
              <span className="relative text-buy">{row.p}</span>
              <span className="relative text-muted-foreground">{row.q}</span>
            </div>
          ))}
        </div>
      </div>
    </MiniFrame>
  );
}

/** 7. 逐笔成交缩略图 */
function RecentTradesThumb() {
  const ticks = [
    { p: '94,820.5', q: '0.420', t: '22:31:08', up: true },
    { p: '94,820.0', q: '1.150', t: '22:31:07', up: false },
    { p: '94,821.0', q: '0.085', t: '22:31:07', up: true },
    { p: '94,820.5', q: '2.640', t: '22:31:06', up: true },
    { p: '94,819.5', q: '0.310', t: '22:31:05', up: false },
  ];
  return (
    <MiniFrame tab="逐笔成交" badge="实时流">
      <div className="flex h-full flex-col justify-between font-tabular text-[8px]">
        <div className="flex justify-between text-[7.5px] text-muted-foreground">
          <span>价格(USDT)</span>
          <span>数量(BTC)</span>
          <span>时间</span>
        </div>
        {ticks.map((row, idx) => (
          <div key={idx} className="flex items-center justify-between py-[1px]">
            <span className={row.up ? 'text-buy' : 'text-sell'}>{row.p}</span>
            <span className={cn(idx === 3 ? 'font-semibold text-foreground' : 'text-foreground/80')}>
              {row.q}
            </span>
            <span className="text-muted-foreground">{row.t}</span>
          </div>
        ))}
      </div>
    </MiniFrame>
  );
}

/** 8. AI 策略缩略图 */
function AiThumb() {
  return (
    <MiniFrame tab="AI 策略" badge="DeepSeek">
      <div className="flex h-full flex-col justify-between gap-1.5">
        <div className="rounded-md border border-ai/40 bg-ai/10 p-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[8.5px] font-semibold text-ai">趋势突破做多</span>
            <span className="rounded bg-buy/20 px-1 text-[7.5px] font-medium text-buy">置信 86%</span>
          </div>
          <div className="mt-1 h-1 rounded-full bg-background/70">
            <div className="h-full w-[86%] rounded-full bg-ai" />
          </div>
          <div className="mt-1 flex justify-between font-tabular text-[7.5px] text-muted-foreground">
            <span>入场 94,750</span>
            <span className="text-buy">TP 96,400</span>
            <span className="text-sell">SL 93,900</span>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-md border border-border/70 bg-card px-2 py-1 text-[8px]">
          <span className="text-muted-foreground">保守回调方案</span>
          <span className="font-medium text-ai">一键应用 →</span>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 9. 自动交易缩略图 */
function AutoThumb() {
  return (
    <MiniFrame tab="自动交易" badge="运行中">
      <div className="flex h-full flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-buy shadow-[0_0_6px_var(--buy)]" />
            <span className="text-[8.5px] font-medium text-foreground">AI 趋势托管</span>
          </div>
          <span className="font-tabular text-[9px] font-semibold text-buy">+14.6%</span>
        </div>
        <svg className="h-11 w-full" viewBox="0 0 160 40" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="thumb-auto-pnl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--buy)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--buy)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0 34 C24 31, 38 26, 58 28 C78 30, 96 15, 118 16 C135 17, 146 8, 160 5 L160 40 L0 40 Z"
            fill="url(#thumb-auto-pnl)"
          />
          <path
            d="M0 34 C24 31, 38 26, 58 28 C78 30, 96 15, 118 16 C135 17, 146 8, 160 5"
            fill="none"
            stroke="var(--buy)"
            strokeWidth="1.5"
          />
        </svg>
        <div className="grid grid-cols-2 gap-1 font-tabular text-[7.5px] text-muted-foreground">
          <div className="rounded bg-card px-1.5 py-0.5">胜率 68.4%</div>
          <div className="rounded bg-card px-1.5 py-0.5 text-right">今日 5 笔</div>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 10. 持仓缩略图 */
function PositionsThumb() {
  return (
    <MiniFrame tab="当前持仓 (2)" badge="实时 PnL">
      <div className="flex h-full flex-col justify-between gap-1.5 font-tabular">
        <div className="rounded-md border border-border/70 bg-card p-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <span className="rounded bg-buy/20 px-1 text-[7.5px] font-semibold text-buy">多 20x</span>
              <span className="text-[8.5px] font-semibold text-foreground">BTCUSDT</span>
            </div>
            <span className="text-[8.5px] font-semibold text-buy">+412.80</span>
          </div>
          <div className="mt-1 flex justify-between text-[7.5px] text-muted-foreground">
            <span>开仓 93,420</span>
            <span className="text-warning">强平 89,110</span>
            <span className="text-buy">+18.2%</span>
          </div>
        </div>
        <div className="rounded-md border border-border/70 bg-card p-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <span className="rounded bg-sell/20 px-1 text-[7.5px] font-semibold text-sell">空 10x</span>
              <span className="text-[8.5px] font-semibold text-foreground">SOLUSDT</span>
            </div>
            <span className="text-[8.5px] font-semibold text-sell">-28.40</span>
          </div>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 11. 委托缩略图 */
function OrdersThumb() {
  const items = [
    { side: '买多', sym: 'BTCUSDT', type: '限价', price: '93,200', up: true },
    { side: '止盈', sym: 'BTCUSDT', type: '条件', price: '96,500', up: false },
    { side: '卖空', sym: 'ETHUSDT', type: '限价', price: '3,520', up: false },
  ];
  return (
    <MiniFrame tab="当前委托" badge="3 笔挂单">
      <div className="flex h-full flex-col justify-between gap-1 font-tabular text-[8px]">
        {items.map((o, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between rounded border border-border/60 bg-card px-1.5 py-1"
          >
            <div className="flex items-center gap-1">
              <span className={cn('font-semibold', o.up ? 'text-buy' : 'text-sell')}>{o.side}</span>
              <span className="text-foreground">{o.sym}</span>
            </div>
            <span className="text-muted-foreground">{o.type}</span>
            <span className="text-foreground/90">{o.price}</span>
            <span className="rounded bg-secondary px-1 text-[7px] text-muted-foreground">撤单</span>
          </div>
        ))}
      </div>
    </MiniFrame>
  );
}

/** 12. 成交记录缩略图 */
function HistoryThumb() {
  const items = [
    { sym: 'BTC 多', pnl: '+328.5', up: true, time: '18:42' },
    { sym: 'ETH 多', pnl: '+114.2', up: true, time: '16:15' },
    { sym: 'SOL 空', pnl: '-46.8', up: false, time: '13:08' },
  ];
  return (
    <MiniFrame tab="成交记录" badge="近 7 日">
      <div className="flex h-full flex-col justify-between gap-1 font-tabular text-[8px]">
        <div className="flex items-center justify-between rounded bg-buy/10 px-1.5 py-1">
          <span className="text-muted-foreground">已实现净盈亏</span>
          <span className="font-semibold text-buy">+395.90 USDT</span>
        </div>
        {items.map((item, idx) => (
          <div key={idx} className="flex items-center justify-between px-1 py-0.5">
            <span className="font-medium text-foreground">{item.sym}</span>
            <span className={item.up ? 'text-buy' : 'text-sell'}>{item.pnl}</span>
            <span className="text-muted-foreground">{item.time}</span>
          </div>
        ))}
      </div>
    </MiniFrame>
  );
}

/** 13. 资讯缩略图 */
function NewsThumb() {
  return (
    <MiniFrame tab="AI 情报快讯" badge="7×24">
      <div className="flex h-full flex-col justify-between gap-1.5">
        <div className="rounded-md border border-border/60 bg-card p-1.5">
          <div className="flex items-center justify-between text-[7.5px]">
            <span className="rounded bg-buy/15 px-1 font-medium text-buy">利多 · BTC</span>
            <span className="text-muted-foreground">2 分钟前</span>
          </div>
          <div className="mt-1 truncate text-[8.5px] font-medium text-foreground">
            现货比特币 ETF 单日净流入突破 4.8 亿美元
          </div>
        </div>
        <div className="rounded-md border border-border/60 bg-card p-1.5">
          <div className="flex items-center justify-between text-[7.5px]">
            <span className="rounded bg-warning/15 px-1 font-medium text-warning">宏观关注</span>
            <span className="text-muted-foreground">14 分钟前</span>
          </div>
          <div className="mt-1 truncate text-[8.5px] text-foreground/85">
            美联储官员就年末利率路径发表最新讲话
          </div>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 14. 经济日历缩略图 */
function CalendarThumb() {
  const events = [
    { time: '20:30', title: '美国核心 CPI 年率', stars: 3, actual: '3.2%' },
    { time: '21:45', title: 'Markit 制造业 PMI', stars: 2, actual: '待公布' },
    { time: '02:00', title: 'FOMC 利率决议', stars: 3, actual: '倒计时' },
  ];
  return (
    <MiniFrame tab="经济日历" badge="今日重要">
      <div className="flex h-full flex-col justify-between gap-1 font-tabular text-[8px]">
        {events.map((e, i) => (
          <div
            key={i}
            className="flex items-center justify-between rounded border border-border/60 bg-card px-1.5 py-1"
          >
            <span className="text-muted-foreground">{e.time}</span>
            <span className="mx-1.5 min-w-0 flex-1 truncate font-medium text-foreground">{e.title}</span>
            <span className="mr-1.5 text-[7px] text-warning">{'★'.repeat(e.stars)}</span>
            <span className="text-[7.5px] text-ai">{e.actual}</span>
          </div>
        ))}
      </div>
    </MiniFrame>
  );
}

/** 15. 聪明钱缩略图 */
function SmartMoneyThumb() {
  return (
    <MiniFrame tab="聪明钱共识" badge="Hyperliquid">
      <div className="flex h-full flex-col justify-between gap-1.5 font-tabular">
        <div>
          <div className="mb-1 flex justify-between text-[7.5px]">
            <span className="text-buy">多头 68%</span>
            <span className="text-sell">空头 32%</span>
          </div>
          <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="w-[68%] bg-buy" />
            <div className="w-[32%] bg-sell" />
          </div>
        </div>
        <div className="space-y-1 text-[8px]">
          <div className="flex items-center justify-between rounded bg-card px-1.5 py-0.5">
            <span className="font-medium text-foreground">#1 0x8a3…f91</span>
            <span className="text-buy">+$2.4M</span>
            <span className="text-muted-foreground">胜率 74%</span>
          </div>
          <div className="flex items-center justify-between rounded bg-card px-1.5 py-0.5">
            <span className="font-medium text-foreground">#2 0x4c1…e02</span>
            <span className="text-buy">+$1.8M</span>
            <span className="text-muted-foreground">胜率 69%</span>
          </div>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 16. ETF 资金流向缩略图（双向总流入/总流出柱 + BTC 价格折线） */
function EtfThumb() {
  const days = [
    { inH: 18, outH: 6 },
    { inH: 10, outH: 14 },
    { inH: 22, outH: 4 },
    { inH: 15, outH: 9 },
    { inH: 5, outH: 19 },
    { inH: 8, outH: 15 },
    { inH: 20, outH: 7 },
    { inH: 14, outH: 11 },
  ];
  return (
    <MiniFrame tab="BTC 现货 ETF" badge="流入 vs 流出">
      <div className="flex h-full flex-col justify-between font-tabular">
        <div className="flex items-center justify-between text-[8px]">
          <span className="font-semibold text-buy">流入 +$418M</span>
          <span className="font-semibold text-sell">流出 -$192M</span>
        </div>
        <div className="flex h-1 overflow-hidden rounded-full bg-muted">
          <div className="w-[68%] bg-buy" />
          <div className="w-[32%] bg-sell" />
        </div>
        <svg className="h-[58px] w-full" viewBox="0 0 160 58" preserveAspectRatio="none" aria-hidden>
          <line x1="0" y1="30" x2="160" y2="30" stroke="var(--border)" strokeWidth="0.8" />
          {days.map((d, i) => {
            const x = 10 + i * 20;
            return (
              <g key={i}>
                <rect x={x - 4} y={30 - d.inH} width="8" height={d.inH} rx="1" fill="var(--buy)" opacity="0.82" />
                <rect x={x - 4} y="30" width="8" height={d.outH} rx="1" fill="var(--sell)" opacity="0.82" />
              </g>
            );
          })}
          <path
            d="M10 38 L30 34 L50 20 L70 25 L90 39 L110 42 L130 22 L150 26"
            fill="none"
            stroke="var(--ai)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="flex items-center justify-between text-[7.5px] text-muted-foreground">
          <span>IBIT · FBTC · GBTC</span>
          <span className="text-ai">BTC 联动</span>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 17. 宏观与市场数据缩略图 */
function MarketDataThumb() {
  return (
    <MiniFrame tab="宏观与市场数据" badge="风险指数 · 跨资产">
      <div className="flex h-full flex-col justify-between font-tabular">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-4 w-7 items-end justify-center overflow-hidden rounded-t-full border border-b-0 border-ai/50 bg-ai/15 text-[7px] font-bold text-ai">
              64
            </span>
            <span className="text-[8px] font-semibold text-foreground">风险偏好 · 偏多</span>
          </div>
          <span className="text-[7.5px] text-buy">BTC +2.8%</span>
        </div>
        <svg className="h-[48px] w-full" viewBox="0 0 160 48" preserveAspectRatio="none" aria-hidden>
          <path d="M4 38 L32 34 L62 24 L94 27 L126 15 L156 10" fill="none" stroke="var(--ai)" strokeWidth="1.6" />
          <path d="M4 42 L32 40 L62 35 L94 33 L126 28 L156 24" fill="none" stroke="var(--buy)" strokeWidth="1.2" opacity="0.75" />
          <path d="M4 26 L32 29 L62 31 L94 28 L126 36 L156 38" fill="none" stroke="var(--warning)" strokeWidth="1.1" strokeDasharray="2.5 2" opacity="0.7" />
        </svg>
        <div className="flex items-center justify-between text-[7.5px] text-muted-foreground">
          <span>SPX · NDX · VIX · DXY</span>
          <span className="text-ai">AI 宏观研报</span>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 18. 清算吸收诊断缩略图 */
function AbsorptionTapeThumb() {
  return (
    <MiniFrame tab="清算磁吸与吸收" badge="微观诊断">
      <div className="flex h-full flex-col justify-between font-tabular text-[8px]">
        <div className="flex justify-between">
          <span className="text-warning">上方空池 $28M</span>
          <span className="text-ai">下方多池 $19M</span>
        </div>
        <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="w-[60%] bg-warning" />
          <div className="w-[40%] bg-ai" />
        </div>
        <div className="grid grid-cols-3 gap-1 text-center">
          <div className="rounded bg-card py-1">
            <div className="text-[7px] text-muted-foreground">吸收分</div>
            <div className="font-bold text-buy">82</div>
          </div>
          <div className="rounded bg-card py-1">
            <div className="text-[7px] text-muted-foreground">主动买</div>
            <div className="font-bold text-buy">64%</div>
          </div>
          <div className="rounded bg-card py-1">
            <div className="text-[7px] text-muted-foreground">挂单墙</div>
            <div className="font-bold text-foreground">+22%</div>
          </div>
        </div>
      </div>
    </MiniFrame>
  );
}

/** 19. AI 狙击舱缩略图 */
function SniperConsoleThumb() {
  return (
    <MiniFrame tab="AI 反转狙击舱" badge="R:R 1:2.8">
      <div className="flex h-full flex-col justify-between font-tabular text-[8px]">
        <div className="flex items-center justify-between rounded bg-buy/12 px-1.5 py-1">
          <span className="font-semibold text-buy">猎多反手做多</span>
          <span className="text-foreground">置信 87%</span>
        </div>
        <div className="grid grid-cols-2 gap-1 text-[7.5px]">
          <div className="rounded bg-card px-1.5 py-0.5">止损 $250 预算</div>
          <div className="rounded bg-card px-1.5 py-0.5 text-ai">1R 自动保本</div>
        </div>
        <div className="rounded-md bg-buy py-1 text-center font-semibold text-buy-foreground">
          一键狙击执行
        </div>
      </div>
    </MiniFrame>
  );
}

export const PaneThumbnail = memo(function PaneThumbnail({ id }: { id: Pane }) {
  switch (id) {
    case 'chart':
      return <ChartThumb />;
    case 'market':
      return <MarketThumb />;
    case 'favorites':
      return <MarketThumb favorites />;
    case 'detail':
      return <DetailThumb />;
    case 'trade':
      return <TradeThumb />;
    case 'orderbook':
      return <OrderbookThumb />;
    case 'recentTrades':
      return <RecentTradesThumb />;
    case 'ai':
      return <AiThumb />;
    case 'auto':
      return <AutoThumb />;
    case 'positions':
      return <PositionsThumb />;
    case 'orders':
      return <OrdersThumb />;
    case 'history':
      return <HistoryThumb />;
    case 'news':
      return <NewsThumb />;
    case 'calendar':
      return <CalendarThumb />;
    case 'strategyStudio':
      return <SniperConsoleThumb />;
    case 'riskCenter':
      return <MarketDataThumb />;
    case 'followFeed':
    case 'smartmoney':
      return <SmartMoneyThumb />;
    case 'etf':
      return <EtfThumb />;
    case 'marketData':
      return <MarketDataThumb />;
    case 'absorptionTape':
      return <AbsorptionTapeThumb />;
    case 'sniperConsole':
      return <SniperConsoleThumb />;
  }
});
