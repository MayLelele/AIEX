import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  WandSparkles,
} from 'lucide-react';
import { cn, formatPrice, formatSignedUsd, formatUsd } from '@/shared/lib/cn';
import { isDeepSeekReady, useDeepSeekStore } from '@/shared/llm/deepseekStore';
import { type BacktestTrade, type OptimizerCandidate } from './backtestEngine';
import { type Report, date, pct, ratio, strategy, tone } from './presentation';

const reasons = { TP: '止盈', SL: '止损', BREAKEVEN: '保本止损', TRAIL: '追踪止损', END: '期末结算' };
const action =
  'flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 hover:bg-accent';
function download(report: Report, rows: BacktestTrade[]) {
  const { symbol, strategyId, startTime } = report.summary;
  const csv = [
    [
      '合约',
      '周期',
      '策略',
      '序号',
      '方向',
      '开仓时间',
      '离场所在K线结束时间',
      '入场价',
      '最终出场价',
      '数量',
      '部分止盈',
      '原因',
      '毛盈亏',
      '手续费',
      '资金费支出',
      '净盈亏',
      'R',
      '权益',
      '信号',
    ],
    ...rows.map((t) => [
      symbol,
      report.setup.interval,
      strategyId,
      t.id,
      t.side,
      date(t.entryTime),
      date(t.exitTime),
      t.entryPrice,
      t.exitPrice,
      t.size,
      t.partialTriggered,
      t.exitReason,
      t.grossPnl,
      t.feePaid,
      report.dataset.fundingRates.length ? t.fundingPaid : '',
      t.netPnl,
      t.rMultiple,
      t.equityAfter,
      t.signalNote,
    ]),
  ]
    .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
    .join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  link.download = `${symbol}-${strategyId}-${date(startTime).slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function Trades({ report }: { report: Report }) {
  const [filter, setFilter] = useState('全部');
  const [page, move] = useState(0);
  const [expanded, expand] = useState<number | null>(null);
  const s = report.summary;
  const rows = s.trades
    .filter(
      (t) =>
        filter === '全部' ||
        (filter === '盈利'
          ? t.netPnl > 0
          : filter === '亏损'
            ? t.netPnl < 0
            : filter === '多头'
              ? t.side === 'LONG'
              : t.side === 'SHORT')
    )
    .reverse();
  const pages = Math.max(1, Math.ceil(rows.length / 12));
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <select
          className="rounded-md border border-border bg-muted px-2 py-1.5"
          aria-label="筛选成交"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            move(0);
          }}
        >
          {['全部', '盈利', '亏损', '多头', '空头'].map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </select>
        <span className="mr-auto text-muted-foreground">{rows.length} 笔</span>
        <button disabled={!rows.length} className={action} onClick={() => download(report, rows)}>
          <ArrowDownToLine key="csv" size={14} />
          导出 CSV
        </button>
      </div>
      <div className="@container">
        <table className="w-full text-right [&_th]:bg-muted [&_th]:font-normal [&_th]:text-muted-foreground [&_th]:px-2 [&_th]:py-2.5 [&_td]:px-2 [&_td]:py-3">
          <thead>
            <tr>
              <th>方向</th>
              <th>净盈亏</th>
              <th className="hidden @sm:table-cell">开仓时间</th>
              <th className="hidden @2xl:table-cell">离场时间</th>
              <th className="hidden @xl:table-cell">入场价</th>
              <th className="hidden @xl:table-cell">最终出场价</th>
              <th className="hidden @md:table-cell">离场原因</th>
              <th className="hidden @3xl:table-cell">手续费</th>
              <th>详情</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(page * 12, page * 12 + 12).map((t) => (
              <Fragment key={t.id}>
                <tr
                  className="cursor-pointer border-b border-border hover:bg-muted"
                  onClick={() => expand(t.id === expanded ? null : t.id)}
                >
                  <td>
                    <span
                      className={cn(
                        'whitespace-nowrap rounded px-2 py-1',
                        t.side === 'LONG' ? 'text-buy bg-buy/10' : 'text-sell bg-sell/10'
                      )}
                    >
                      {t.side === 'LONG' ? '做多' : '做空'}
                    </span>
                  </td>
                  <td className={cn('font-semibold', tone(t.netPnl))}>{formatSignedUsd(t.netPnl)}</td>
                  <td className="hidden @sm:table-cell">{date(t.entryTime).slice(5)}</td>
                  <td className="hidden @2xl:table-cell">{date(t.exitTime).slice(5)}</td>
                  <td className="hidden @xl:table-cell">{formatPrice(t.entryPrice, s.symbol)}</td>
                  <td className="hidden @xl:table-cell">{formatPrice(t.exitPrice, s.symbol)}</td>
                  <td className="hidden @md:table-cell">
                    {t.partialTriggered && '减仓 · '}
                    {reasons[t.exitReason]}
                  </td>
                  <td className="hidden @3xl:table-cell">{formatUsd(t.feePaid)}</td>
                  <td>
                    <button
                      aria-label="成交详情"
                      aria-expanded={expanded === t.id}
                      className="px-1 align-middle"
                    >
                      <ChevronDown size={15} className={cn(expanded === t.id && 'rotate-180')} />
                    </button>
                  </td>
                </tr>
                {expanded === t.id && (
                  <tr className="border-b border-border bg-muted">
                    <td colSpan={9} className="text-left">
                      <p className="px-2 pb-3 font-medium">
                        #{t.id} · {t.signalNote}
                      </p>
                      <dl className="grid grid-cols-2 gap-3 px-2 @lg:grid-cols-4">
                        {[
                          ['开仓时间', date(t.entryTime)],
                          ['离场时间', date(t.exitTime)],
                          ['入场价', formatPrice(t.entryPrice, s.symbol)],
                          ['最终出场价', formatPrice(t.exitPrice, s.symbol)],
                          ['离场原因', reasons[t.exitReason]],
                          ['分批止盈', t.partialTriggered ? '是' : '否'],
                          ['成交数量', t.size.toFixed(6)],
                          ['R 倍数', t.rMultiple.toFixed(2)],
                          ['毛盈亏', formatSignedUsd(t.grossPnl)],
                          ['手续费', formatUsd(t.feePaid)],
                          [
                            '资金费支出',
                            report.dataset.fundingRates.length ? formatSignedUsd(t.fundingPaid) : '—',
                          ],
                          ['结算权益', formatUsd(t.equityAfter)],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <dt className="text-muted-foreground">{k}</dt>
                            <dd className="mt-1 break-words">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="p-6 text-center text-muted-foreground">
          {s.totalTrades ? '没有匹配的成交' : '区间内未触发入场条件。可延长回测区间或更换策略。'}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 p-4">
        <span className="mr-auto text-[11px] text-muted-foreground">
          金额单位 USDT · 离场时间按 K 线结束计
        </span>
        <button className={action} aria-label="上一页" disabled={!page} onClick={() => move(page - 1)}>
          <ChevronLeft size={14} />
        </button>
        {page + 1} / {pages}
        <button
          className={action}
          aria-label="下一页"
          disabled={page + 1 >= pages}
          onClick={() => move(page + 1)}
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </>
  );
}

function Analysis({ report }: { report: Report }) {
  const s = report.summary,
    c = report.setup.config;
  const metrics = [
    ['期初权益', formatUsd(s.initialCapital)],
    ['期末权益', formatUsd(s.finalEquity)],
    ['手续费', formatUsd(s.totalFeesUsd)],
    ['资金费支出', report.dataset.fundingRates.length ? formatSignedUsd(s.totalFundingUsd) : '—'],
    ['平均盈利', s.winTrades ? formatUsd(s.avgWinUsd) : '—'],
    ['平均亏损', s.lossTrades ? formatUsd(-s.avgLossUsd) : '—'],
    ['盈亏比', ratio(s.payoffRatio)],
    [
      '单笔期望',
      s.totalTrades ? formatSignedUsd(s.expectancyUsd) + ' / ' + s.expectancyR.toFixed(2) + 'R' : '—',
    ],
    ['多头笔数 / 胜率', s.longCount ? s.longCount + ' / ' + s.longWinRatePct.toFixed(1) + '%' : '—'],
    ['空头笔数 / 胜率', s.shortCount ? s.shortCount + ' / ' + s.shortWinRatePct.toFixed(1) + '%' : '—'],
    ['年化夏普', ratio(s.sharpeRatio)],
    ['超额收益', pct(s.netReturnPct - s.benchmarkReturnPct)],
    ['单笔风险', c.riskPerTradePct + '%'],
    ['杠杆上限', c.maxLeverage + '×'],
    ['ATR 周期 / 倍数', c.atrPeriod + ' / ' + c.atrStopMult],
    ['平仓冷却', c.cooldownBars],
    ['单边手续费', c.feeRatePct + '%'],
    ['单边滑点', c.slippagePct + '%'],
    [c.strategyId === 'trend_trailing' ? '追踪系数' : '止盈目标', c.tpRewardRatio + 'R'],
    ['分批止盈', c.enablePartialTp && c.strategyId !== 'trend_trailing' ? '开启' : '关闭'],
  ];
  return (
    <div className="p-4">
      <dl className="grid grid-cols-2 gap-4 @xl:grid-cols-4">
        {metrics.map(([label, v]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 space-y-1 border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
        <p>
          金额单位
          USDT。收盘确认信号，下根开盘成交。同根先判止损，移动止损下根生效。未模拟强平、盘口深度和最小下单量。
        </p>
        <p>
          基准按合约价格等额持有，不计交易成本。资金费按结算标记价估算，缺价时用当根开盘价，负支出代表收入。
        </p>
        <p>回撤基于收盘权益。夏普按逐根收益年化，无风险利率取零。历史结果不代表未来表现。</p>
      </div>
    </div>
  );
}

function Audit({ report }: { report: Report }) {
  const [text, set] = useState('');
  const [running, busy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function audit() {
    if (!isDeepSeekReady()) {
      set('请先在设置中启用 DeepSeek 并配置 API Key。');
      return;
    }
    busy(true);
    set('');
    const s = report.summary;
    controller.current = new AbortController();
    try {
      const ds = useDeepSeekStore.getState();
      const { trades, equityCurve: _, ...metrics } = s;
      const sample = [...trades].sort((a, b) => a.netPnl - b.netPnl).slice(0, 5);
      const res = await fetch('/proxy-deepseek/chat/completions', {
        method: 'POST',
        signal: AbortSignal.any([controller.current.signal, AbortSignal.timeout(45000)]),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ds.apiKey.trim() },
        body: JSON.stringify({
          model: ds.model,
          temperature: 0.2,
          messages: [
            {
              role: 'user',
              content:
                '请用中文在260字内解释模拟回测的收益来源、成本、回撤和样本局限，并提出可复测的假设。勿建议实盘交易。' +
                JSON.stringify({
                  setup: report.setup,
                  metrics,
                  sample,
                  fundingIncluded: !!report.dataset.fundingRates.length,
                }),
            },
          ],
        }),
      });
      if (!res.ok) throw new Error();
      set((await res.json()).choices[0].message.content.trim() || '暂无诊断结果');
    } catch {
      set('诊断失败，请检查网络和模型设置后重试。');
    } finally {
      busy(false);
    }
  }
  return (
    <div className="space-y-3 p-4">
      <p className="text-muted-foreground">
        生成诊断会将本次配置、回测指标和净盈亏最低的 5 笔模拟成交发送至 DeepSeek。
      </p>
      <button disabled={running || !report.summary.totalTrades} className={action} onClick={audit}>
        <Sparkles key="audit" className="text-ai" size={14} />
        {running ? '分析中…' : '生成诊断'}
      </button>
      <p className="whitespace-pre-wrap leading-6">{text}</p>
    </div>
  );
}

export const tabs = ['成交明细', '绩效分析', '参数寻优', '运行记录', 'AI 诊断'];
interface Props {
  report: Report;
  history: Report[];
  restore: (r: Report) => void;
  tab: string;
  select: (t: string) => void;
  optimize: () => void;
  apply: (candidate: OptimizerCandidate) => void;
  candidates: OptimizerCandidate[] | null;
  busy: boolean;
}
export function ReportDetails({
  report,
  history,
  restore,
  tab,
  select,
  optimize,
  apply,
  candidates,
  busy,
}: Props) {
  return (
    <section className="min-w-0 bg-card">
      <div className="flex gap-5 overflow-x-auto whitespace-nowrap border-b border-border px-4">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => select(t)}
            className={cn(
              'border-b-2 border-transparent py-3.5 text-[13px] font-medium text-muted-foreground hover:text-foreground',
              t === tab && 'border-foreground text-foreground'
            )}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === tabs[0] && <Trades report={report} />}
      {tab === tabs[1] && <Analysis report={report} />}
      {tab === tabs[2] && (
        <div className="space-y-3 p-4">
          <p className="leading-5 text-muted-foreground">
            使用本报告的资金、风险与成本设置。按前 70% 数据的收益、盈利因子与回撤排名，后 30%
            独立验证。应用后会按原区间重新回测。
          </p>
          <button disabled={busy} onClick={optimize} className={action}>
            <WandSparkles key="run" size={14} />
            开始寻优
          </button>
          {candidates?.length === 0 && <p>训练期内没有组合达到 3 笔成交，请延长区间。</p>}
          {!!candidates?.length && (
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left [&_td]:p-2 [&_th]:p-2 [&_th]:font-normal [&_th]:text-muted-foreground">
                <thead>
                  <tr>
                    {[
                      '排名',
                      '策略',
                      'ATR / R',
                      '分批止盈',
                      '训练收益',
                      '验证收益',
                      '验证笔数',
                      '验证盈利因子',
                      '全期回撤',
                      '操作',
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((c) => (
                    <tr key={c.rank} className="border-t border-border">
                      <td>{c.rank}</td>
                      <td>{c.strategyName}</td>
                      <td>
                        {c.config.atrStopMult} / {c.config.tpRewardRatio}
                      </td>
                      <td>{c.config.enablePartialTp ? '开启' : '关闭'}</td>
                      <td>{pct(c.inSampleReturnPct)}</td>
                      <td className={tone(c.oosReturnPct)}>{pct(c.oosReturnPct)}</td>
                      <td>{c.oosTrades}</td>
                      <td>{ratio(c.oosPF)}</td>
                      <td>{pct(-c.fullMaxDdPct)}</td>
                      <td>
                        <button disabled={busy} className="text-ai" onClick={() => apply(c)}>
                          应用
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {tab === tabs[3] && (
        <div className="px-4">
          <p className="py-3 text-muted-foreground">本次会话最近 6 份报告，可恢复原始参数与行情快照。</p>
          {history.map((r) => (
            <button
              key={r.created}
              disabled={busy}
              onClick={() => restore(r)}
              className="flex w-full flex-wrap items-center gap-3 border-t border-border py-4 text-left hover:bg-muted"
            >
              <span key="time" className="text-muted-foreground">{date(r.created / 1000).slice(5)}</span>
              <b key="symbol">{r.setup.symbol}</b>
              <span key="period">{r.setup.interval} · {r.setup.days} 天</span>
              <span key="strategy">{strategy(r.setup.config.strategyId).name}</span>
              <span key="params" className="text-muted-foreground">
                {formatUsd(r.setup.config.initialCapital)} USDT · {r.setup.config.riskPerTradePct}% · ATR ×
                {r.setup.config.atrStopMult} · {r.setup.config.tpRewardRatio}R
              </span>
              <span key="return" className={cn('ml-auto', tone(r.summary.netReturnPct))}>
                {pct(r.summary.netReturnPct)}
              </span>
              {r === report ? '当前报告' : '查看'}
            </button>
          ))}
        </div>
      )}
      {tab === tabs[4] && <Audit report={report} />}
    </section>
  );
}
