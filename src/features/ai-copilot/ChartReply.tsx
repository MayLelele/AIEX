import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChartCandlestick,
  Check,
  ChevronDown,
  Crosshair,
  Info,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useChartBridge, type ChartMark, type ChartSnapshot } from '@/shared/layout/chartBridge';
import { useLocaleStore } from '@/shared/i18n/localeStore';
import { cn, formatPrice } from '@/shared/lib/cn';
import { panelFadeVariants } from '@/shared/motion/presets';
import { AssistantMarkdown } from './AssistantMarkdown';
import { bandHistory, chartScenarios, comparePrice, ratioLabel, type ChartScenario } from './chartScenario';

const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour12: false });
const pct = (value: number) => {
  const number = Math.abs(value * 100);
  return (number > 0 && number < 0.01 ? '<0.01' : number.toFixed(2)) + '%';
};
const signPct = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '') + pct(value);

function Trend({ snapshot: s }: { snapshot: ChartSnapshot }) {
  const id = useId();
  const bars = s.last20;
  if (bars.length < 2 || !(bars[0].open > 0)) return null;
  const move = s.lastPrice / bars[0].open - 1;
  const quotes = [bars[0].open, ...bars.map((b) => b.close)];
  const low = Math.min(...quotes);
  const range = Math.max(...quotes) - low;
  const points = quotes
    .map((price, i) => `${(i * 50) / bars.length},${range ? 16 - ((price - low) / range) * 13 : 9}`)
    .join(' ');
  return (
    <span
      className={cn(
        'font-tabular inline-flex items-center gap-1.5 text-[11px] font-medium',
        move > 0 ? 'text-buy' : move < 0 ? 'text-sell' : 'text-muted-foreground',
      )}
      title={`最近 ${bars.length} 根 K 线涨跌幅`}
    >
      <svg
        viewBox="0 0 50 20"
        className="hidden h-5 w-[50px] overflow-visible @min-[344px]:block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".26" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={`0,20 ${points} 50,20`} fill={`url(#${id})`} />
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-muted-foreground">{`近 ${bars.length} 根`}</span>
      {signPct(move)}
    </span>
  );
}

function FlowEvidence({ snapshot: s }: { snapshot: ChartSnapshot }) {
  const { oiChangePct: oi, cvdDelta: cvd, last20 } = s;
  const up = last20[0]?.open < s.lastPrice;
  return (
    <p className="font-tabular text-[12px] leading-relaxed text-foreground/80">
      {oi == null ? (
        '缺少同期持仓量数据，无法区分平仓和新开仓。'
      ) : (
        <>
          {`同期持仓量 ${signPct(oi / 100)}。`}
          {up && oi < 0
            ? '价格上涨时持仓量下降，可能有空头回补。'
            : oi > 0
              ? '有新增合约，但仅凭持仓量无法判断哪方主动。'
              : '仅凭持仓量无法确认买卖方向。'}
        </>
      )}
      {cvd != null && cvd !== 0 && (cvd > 0 ? '同期主动买入量更大。' : '同期主动卖出量更大。')}
    </p>
  );
}

function ScenarioPrices({
  plan,
  symbol,
  onMark,
}: {
  plan: ChartScenario;
  symbol: string;
  onMark: (price: number) => void;
}) {
  const { entry, stop, target } = plan.position;
  const cells = [
    {
      price: entry,
      label: '参考位',
      hint: plan.pivot === undefined ? '绘图基准' : plan.long ? '回踩确认' : '反弹确认',
      icon: Crosshair,
      color: 'text-ai',
      surface: 'bg-ai/9 border-ai/20 hover:border-ai/60',
    },
    {
      price: stop,
      label: '防守位',
      hint: `风险 ${pct(stop / entry - 1)}`,
      icon: Shield,
      color: 'text-sell',
      surface: 'bg-sell/7 border-sell/20 hover:border-sell/60',
    },
    {
      price: target,
      label: '目标位',
      hint: `空间 ${pct(target / entry - 1)}`,
      icon: Target,
      color: 'text-buy',
      surface: 'bg-buy/7 border-buy/20 hover:border-buy/60',
    },
  ];
  const wide = cells.some((c) => formatPrice(c.price, symbol).length > 10);
  return (
    <div className={cn('grid gap-1.5', !wide && '@min-[304px]:grid-cols-3')}>
      {cells.map(({ price, label, hint, icon: Icon, color, surface }) => (
        <button
          type="button"
          key={label}
          onClick={() => onMark(price)}
          title={`在主图标记 ${formatPrice(price, symbol)}`}
          className={cn(
            'font-tabular flex min-w-0 items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-left transition-colors',
            !wide && '@min-[304px]:flex-col @min-[304px]:items-start',
            surface,
          )}
        >
          <span className={cn('inline-flex shrink-0 items-center gap-1 text-[11px] font-medium', color)}>
            <Icon className="size-3" />
            {label}
          </span>
          <strong className="break-all text-[13px] font-semibold leading-tight tracking-tight text-foreground @min-[340px]:text-[15px]">
            {formatPrice(price, symbol)}
          </strong>
          <span className="shrink-0 text-[10.5px] text-foreground/70">{hint}</span>
        </button>
      ))}
    </div>
  );
}

function Comparison({
  plan,
  price,
  interval,
  checked,
}: {
  plan: ChartScenario;
  price: number;
  interval: string;
  checked: boolean;
}) {
  const en = useLocaleStore((state) => state.locale === 'en');
  const result = comparePrice(plan, price);
  if (result.state === 'target')
    return <span className="text-buy">价格已到达或越过目标位，原计划的空间已用完。</span>;
  if (result.state === 'invalid')
    return <span className="text-sell">价格已触及或越过防守位，这套推演已失效。</span>;
  const distance = pct(plan.position.entry / price - 1);
  return (
    <>
      {result.state === 'waiting' && (plan.long ? `距回踩区还有 ${distance}。` : `距反弹区还有 ${distance}。`)}
      {result.state === 'outside' && (plan.long ? '价格已跌破支撑。' : '价格已突破压力。')}
      {result.state === 'testing' && (plan.long ? '价格正在测试支撑。' : '价格正在测试压力。')}
      {(checked || result.state !== 'drawing') && (
        <span className="font-tabular font-medium text-foreground">
          {checked ? '按核对价算' : '按快照价算'}
          {result.ratio < 1 ? '，空间小于风险' : '，风险回报为'}
          <span className="whitespace-nowrap">
            {result.ratio < 1 ? (en ? '(' : '（') : ' '}1 : {ratioLabel(result.ratio)}
            {result.ratio < 1 && (en ? ')' : '）')}
          </span>
          {en ? '.' : '。'}
        </span>
      )}
      <span className="block">
        {result.state !== 'drawing' &&
          (plan.long
            ? `回踩后看 ${interval} 能否收回参考位上方。跌至防守位则失效。`
            : `反弹后看 ${interval} 能否收在参考位下方。涨至防守位则失效。`)}
        {result.state === 'drawing' && (plan.long ? '跌至防守位，多头推演失效。' : '涨至防守位，空头推演失效。')}
      </span>
    </>
  );
}

type Props = { snapshot: ChartSnapshot; content: string; question: string };

export const ChartReply = memo(function ChartReply({ snapshot: s, content, question }: Props) {
  const reduced = useReducedMotion();
  const en = useLocaleStore((state) => state.locale === 'en');
  const end = en ? '. ' : '。';
  const plans = useMemo(() => chartScenarios(s), [s]);
  const [side, setSide] = useState<boolean>();
  const [checked, setChecked] = useState<{ price: number; time: number }>();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const notice = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (feedback) notice.current?.scrollIntoView({ block: 'nearest' });
  }, [feedback]);
  const plan = plans.find((p) => p.long === side) ?? plans[0];
  const band = plan && bandHistory(s, plan);
  const fmt = (price: number) => formatPrice(price, s.symbol);
  const prices = [s.lastPrice, s.support, s.resistance, ...Object.values(s.position ?? {})].filter(
    (p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0,
  );

  function mark(value: ChartMark) {
    const ok = useChartBridge.getState().mark?.(s, value);
    setFeedback(
      ok
        ? { ok, message: typeof value === 'number' ? `已在主图标记 ${fmt(value)}` : '已在主图标记三个价位' }
        : { ok: false, message: '请切回原图表、周期和回放位置后再标记。' },
    );
  }
  function check() {
    const price = useChartBridge.getState().check?.(s);
    if (!price || !Number.isFinite(price) || price <= 0) {
      setChecked(undefined);
      setFeedback({ ok: false, message: '请回到原图表和周期，等行情恢复后再核对。' });
      return;
    }
    setChecked({ price, time: Date.now() });
    setFeedback(undefined);
  }
  function chip(price: number, text = fmt(price)) {
    return (
      <button
        type="button"
        title={`在主图标记 ${text}`}
        onClick={() => mark(price)}
        className="font-tabular mx-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-ai/25 bg-ai/10 px-1.5 align-baseline text-[12px] font-semibold leading-[19px] text-ai transition-colors hover:border-ai/60 hover:bg-ai/20"
      >
        <Crosshair className="size-[11px] self-center" />
        {text}
      </button>
    );
  }
  const markdown = (text: string) => (
    <AssistantMarkdown content={text} prices={prices} symbol={s.symbol} renderPrice={chip} />
  );
  const local = s.source === 'local' && s.analyze && s.last20.length >= 2;
  const { support, resistance } = s;
  const flow = /持仓量|平仓|多头|空头|主动|成交|盘口|归因|原因|推动|为什么|驱动|\boi\b|cvd/i.test(question);
  const showSummary =
    local &&
    support !== undefined &&
    resistance !== undefined &&
    support < s.lastPrice &&
    s.lastPrice < resistance;
  const nearSupport =
    support !== undefined && resistance !== undefined && s.lastPrice - support <= resistance - s.lastPrice;
  // A tool receipt starts with the same market and interval as the heading.
  const receipt = s.receipt?.replace(/^\*\*[^\n]+\*\*\n/, '');
  const answer = s.receipt && content.startsWith(s.receipt) ? content.slice(s.receipt.length).trim() : content;
  const timestamp = s.replay ? s.barTime * 1000 : s.capturedAt;
  const result = (
    <div
      ref={notice}
      role="status"
      className={cn(
        'font-tabular flex items-center gap-1 text-[11px]',
        feedback?.ok ? 'text-buy' : 'text-warning',
      )}
    >
      {feedback &&
        (feedback.ok ? <Check className="size-3.5 shrink-0" /> : <Info className="size-3.5 shrink-0" />)}
      {feedback?.message}
    </div>
  );
  return (
    <div data-chart-reply="" className="@container space-y-2.5">
      <div className="font-tabular flex flex-wrap items-center gap-x-2 gap-y-1">
        <Sparkles className="size-4 text-ai" />
        <strong className="font-semibold text-foreground">{s.symbol.replace(/USDT$/, '/USDT')}</strong>
        <span className="text-[11px] font-medium text-muted-foreground">{s.interval}</span>
        <Trend snapshot={s} />
        <span className="ml-auto text-[10.5px] text-muted-foreground" title={new Date(timestamp).toLocaleString()}>
          {s.replay ? '回放' : '快照'} {clock(timestamp)}
        </span>
      </div>
      {s.status && <p className="text-[11px] text-warning">{s.status}</p>}
      {receipt && markdown(receipt)}
      {showSummary ? (
        <>
          {s.fallback && <p className="text-[11px] text-muted-foreground">模型暂不可用，以下为本地统计。</p>}
          <p className="font-tabular text-[13px] leading-[1.95] text-foreground/90">
            {s.replay ? '回放价' : '快照价'}
            {chip(s.lastPrice)}
            {nearSupport ? '距下方支撑' : '距上方压力'}
            {chip(nearSupport ? support : resistance)}
            {`还有 ${pct((nearSupport ? support : resistance) / s.lastPrice - 1)}。`}
            <span className="inline-block">
              {nearSupport ? '上方压力在' : '下方支撑在'}
              {chip(nearSupport ? resistance : support)}
              {end}
            </span>
          </p>
          {flow && <FlowEvidence snapshot={s} />}
          {!plan && <p className="text-muted-foreground">区间过窄或样本不足，暂不推演风险回报。</p>}
        </>
      ) : (
        answer && markdown(answer)
      )}
      {plan && (
        <motion.div
          variants={panelFadeVariants}
          initial={reduced ? false : 'hidden'}
          animate="visible"
          className="space-y-2.5 rounded-2xl border border-ai/20 bg-card bg-linear-to-br from-ai/7 to-transparent p-3 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-0.5 rounded-lg bg-background/55 p-0.5">
              {[...plans]
                .sort((a, b) => Number(b.long) - Number(a.long))
                .map((p) => {
                  const Icon = p.long ? TrendingUp : TrendingDown;
                  return (
                    <button
                      key={String(p.long)}
                      type="button"
                      aria-pressed={p === plan}
                      disabled={plans.length === 1}
                      onClick={() => {
                        setSide(p.long);
                        setFeedback(undefined);
                      }}
                      className={cn(
                        'flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium transition-colors',
                        p !== plan
                          ? 'text-muted-foreground hover:text-foreground'
                          : p.long
                            ? 'bg-buy/14 text-buy'
                            : 'bg-sell/14 text-sell',
                      )}
                    >
                      <Icon className="hidden size-3.5 @min-[330px]:block" />
                      {p.pivot === undefined
                        ? p.long
                          ? '多头推演'
                          : '空头推演'
                        : p.long
                          ? '回踩看多'
                          : '反弹看空'}
                    </button>
                  );
                })}
            </div>
            <span
              className="font-tabular rounded-full border border-warning/20 bg-warning/8 px-2 py-1 text-[11px] font-semibold text-warning"
              title="按参考位计算，未计手续费和滑点"
            >
              <span className="hidden @min-[366px]:inline">参考位风险回报</span>
              <span className="inline @min-[366px]:hidden">按参考位</span>{' '}
              <span className="ml-0.5 text-[12px]">1 : {ratioLabel(plan.riskReward)}</span>
            </span>
          </div>
          <ScenarioPrices plan={plan} symbol={s.symbol} onMark={mark} />
          <p className="font-tabular text-[12px] leading-[1.75] text-foreground/80" aria-live="polite">
            {!checked && !showSummary && (
              <span>
                快照价{chip(s.lastPrice)}
                {end}
              </span>
            )}
            {checked && (
              <span className="mr-1 text-foreground">
                {clock(checked.time)} 核对价{chip(checked.price)}
                {end}
              </span>
            )}
            <Comparison
              plan={plan}
              price={checked?.price ?? s.lastPrice}
              interval={s.interval}
              checked={!!checked}
            />
          </p>
          <div className="flex items-center justify-between gap-2 border-t border-foreground/8 pt-2.5">
            {!s.replay && (
              <button
                type="button"
                onClick={check}
                className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[11.5px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <RefreshCw className="size-3.5" />
                核对现价
              </button>
            )}
            <button
              type="button"
              onClick={() => mark(plan.position)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-ai/12 px-2.5 py-1.5 text-[11.5px] font-medium text-ai transition-colors hover:bg-ai/20"
            >
              <ChartCandlestick className="size-3.5" />
              标到主图
            </button>
          </div>
          {feedback && result}
        </motion.div>
      )}
      {!plan && feedback && result}
      {(showSummary || plan) && (
        <details
          onToggle={(event) => {
            const el = event.currentTarget;
            if (el.open) el.scrollIntoView({ block: 'nearest' });
          }}
          className="group text-[11px] text-muted-foreground"
        >
          <summary className="flex cursor-pointer list-none items-center gap-1 hover:text-foreground">
            <ChevronDown className="size-3.5 group-open:rotate-180" />
            {showSummary ? '分析依据' : '推演依据'}
            {plan && <span className="ml-auto text-[10.5px]">仅作推演 · 未计费用与滑点</span>}
          </summary>
          <div className="mt-2 space-y-2 text-[12px] leading-relaxed">
            {band && (
              <div className="font-tabular rounded-lg bg-background/50 p-2.5 text-[12px] leading-6 text-foreground/85">
                <p className="font-semibold">
                  {plan.long ? '支撑带' : '压力带'} {chip(band.low)} – {chip(band.high)}
                </p>
                {`最近 ${band.count} 根已收盘 K 线中，${band.touches} 根触及该区域。`}
                {band.touches > 0 &&
                  (plan.long
                    ? `其中 ${band.returns} 根收在支撑带上方。`
                    : `其中 ${band.returns} 根收在压力带下方。`)}
              </div>
            )}
            {plan?.pivot !== undefined && (
              <p>{`支撑和压力取自主图最近的高低点，最多看 80 根 K 线。以近 ${s.last20.length} 根 K 线平均高低价差的一半为间距，向区间内取参考位，向外取防守位，目标取另一侧边界。默认显示离快照价较近的一侧。`}</p>
            )}
            {plan && plan.pivot === undefined && <p>三个价位取自主图的盈亏比工具。</p>}
            {plan && (
              <p>
                比例左侧是到防守位的距离，右侧是到目标位的距离。核对只比较这一刻的价格，无法判断期间先触及哪个价位。
              </p>
            )}
            {showSummary && markdown(answer)}
          </div>
        </details>
      )}
    </div>
  );
});
