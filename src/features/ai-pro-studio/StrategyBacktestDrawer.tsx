import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  FlaskConical,
  Loader2,
  Play,
  ShieldAlert,
} from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import type { AiStrategy, StrategyInterval } from '@/shared/ai-pro/types';
import type { SymbolCode } from '@/shared/binance/types';
import { useLayoutStore } from '@/shared/layout/layoutStore';
import { cn, formatUsd } from '@/shared/lib/cn';
import { fetchCustomBars, simulateDetailedBacktest, type ExtendedBacktestDetail } from './strategyBacktest';
import { TunePanel } from './TunePanel';
import {
  btnGhost,
  btnPrimary,
  btnSecondary,
  EmptyState,
  Field,
  fieldClass,
  MetricStrip,
  Rows,
  Section,
  Segmented,
  splitAsideClass,
  splitClass,
  splitMainClass,
  StepBar,
} from './studioUi';

const SYMBOLS: SymbolCode[] = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const INTERVALS: StrategyInterval[] = ['15m', '1h', '4h'];
const RANGE_PRESETS = [
  { id: '7d', label: '近 7 天', days: 7 },
  { id: '30d', label: '近 30 天', days: 30 },
  { id: '90d', label: '近 90 天', days: 90 },
  { id: '180d', label: '近 180 天', days: 180 },
] as const;

interface StrategyBacktestDrawerProps {
  strategy: AiStrategy;
  marked?: boolean;
  onBackToCanvas?: () => void;
  onProceedToDeploy?: () => void;
}

export function StrategyBacktestDrawer({
  strategy,
  onBackToCanvas,
  onProceedToDeploy,
}: StrategyBacktestDrawerProps) {
  const saveBacktestMetrics = useAiProStore((s) => s.saveBacktestMetrics);
  const setActivePage = useLayoutStore((s) => s.setActivePage);

  const [symbol, setSymbol] = useState<SymbolCode>(strategy.symbol);
  const [interval, setInterval] = useState<StrategyInterval>(strategy.interval);
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [initialCapital, setInitialCapital] = useState<number>(10_000);
  const [feeRatePct, setFeeRatePct] = useState<number>(0.04);
  const [running, setRunning] = useState(false);
  const [detail, setDetail] = useState<ExtendedBacktestDetail | null>(null);

  const metrics = strategy.backtestMetrics;

  /** 采用调优参数后，用新版本在策略自身的标的和周期上重新回测 */
  function handleTuned() {
    const latest = useAiProStore.getState().strategies.find((s) => s.id === strategy.id);
    if (!latest) return;
    setSymbol(latest.symbol);
    setInterval(latest.interval);
    void handleRun(latest, latest.symbol, latest.interval);
  }

  async function handleRun(target = strategy, sym = symbol, iv = interval) {
    setRunning(true);
    try {
      const { bars, real } = await fetchCustomBars(sym, iv, rangeDays);
      const res = simulateDetailedBacktest(target, bars, real, initialCapital, feeRatePct);
      setDetail(res.detail);
      if (
        useAiProStore.getState().strategies.find((s) => s.id === target.id)?.version ===
        target.version
      ) {
        saveBacktestMetrics(target.id, res.metrics);
      }
    } finally {
      setRunning(false);
    }
  }

  // 生成净值与基准双折线
  let strategyLine = '';
  let benchmarkLine = '';
  if (metrics && metrics.equityCurve.length > 1) {
    const bench = detail?.benchmarkCurve ?? [];
    const allVals = [...metrics.equityCurve, ...bench];
    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const range = Math.max(max - min, 1);

    strategyLine = metrics.equityCurve
      .map((val, idx) => {
        const x = (idx / (metrics.equityCurve.length - 1)) * 600;
        const y = 130 - ((val - min) / range) * 110;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    if (bench.length > 1) {
      benchmarkLine = bench
        .map((val, idx) => {
          const x = (idx / (bench.length - 1)) * 600;
          const y = 130 - ((val - min) / range) * 110;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    }
  }
  const alphaPct = metrics
    ? (detail?.alphaPct ?? metrics.netReturnPct - metrics.benchmarkReturnPct)
    : 0;
  const signed = (v: number, digits: number) => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
  const tone = (v: number) => (v >= 0 ? 'text-buy' : 'text-sell');
  const sideRow = (label: string, trades: number, wins: number, pnl: number) => ({
    label,
    value: trades > 0 ? (
      <>
        {trades} 笔 · 胜率 {((wins / trades) * 100).toFixed(1)}% ·{' '}
        <span className={tone(pnl)}>
          {pnl >= 0 ? '+' : ''}
          {formatUsd(pnl)} U
        </span>
      </>
    ) : (
      '无开仓'
    ),
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StepBar
        actions={
          <>
            {onBackToCanvas && (
              <button type="button" onClick={onBackToCanvas} className={btnGhost}>
                <ArrowLeft className="h-3.5 w-3.5" />
                上一步
              </button>
            )}
            <button type="button" onClick={() => setActivePage('backtest')} className={btnSecondary}>
              完整实验室
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            {onProceedToDeploy && (
              <button type="button" onClick={onProceedToDeploy} className={btnPrimary}>
                下一步：批准并运行
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        }
      />

      <div className={cn(splitClass, 'flex flex-col')}>
        {/* 回测设置：宽面板在右，窄面板在上 */}
        <aside
          className={cn(
            splitAsideClass,
            'order-first shrink-0 border-t-0 border-b @3xl/studio:order-last @3xl/studio:border-b-0'
          )}
        >
          <Section title="回测设置">
            <div className="grid grid-cols-2 gap-3 @2xl/studio:grid-cols-4 @3xl/studio:grid-cols-2">
              <Field label="回测币种">
                <select
                  aria-label="回测币种"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value as SymbolCode)}
                  className={fieldClass}
                >
                  {SYMBOLS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="K 线周期">
                <select
                  aria-label="K 线周期"
                  value={interval}
                  onChange={(e) => setInterval(e.target.value as StrategyInterval)}
                  className={fieldClass}
                >
                  {INTERVALS.map((iv) => (
                    <option key={iv} value={iv}>
                      {iv}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="初始资金" extra="USDT">
                <input
                  type="number"
                  aria-label="初始资金"
                  min={1000}
                  step={1000}
                  value={initialCapital}
                  onChange={(e) => setInitialCapital(Math.max(1000, Number(e.target.value)))}
                  className={fieldClass}
                />
              </Field>
              <Field label="单边费率" extra="%">
                <input
                  type="number"
                  aria-label="单边费率"
                  min={0}
                  max={0.2}
                  step={0.01}
                  value={feeRatePct}
                  onChange={(e) => setFeeRatePct(Math.max(0, Number(e.target.value)))}
                  className={fieldClass}
                />
              </Field>
              <div className="col-span-full">
                <Field label="回测时间范围">
                  <Segmented
                    label="回测时间范围"
                    className="flex w-full"
                    value={rangeDays}
                    onChange={setRangeDays}
                    options={RANGE_PRESETS.map((p) => ({ id: p.days as number, label: `${p.days} 天` }))}
                  />
                </Field>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={running}
              className={cn(metrics ? btnSecondary : btnPrimary, 'mt-4 h-8 w-full')}
            >
              {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {running ? '计算中...' : metrics ? '重新运行回测' : '运行回测'}
            </button>
          </Section>

          <p className="flex items-start gap-2 px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            历史回测基于 K 线收盘价与设定手续费估算，不代表未来实际收益；建议先进入第 4 步开启模拟盘验证实时盘口表现。
          </p>
        </aside>

        <div className={cn(splitMainClass, 'flex flex-col @3xl/studio:order-first')}>
          {!metrics ? (
            <EmptyState
              icon={<FlaskConical className="h-8 w-8" />}
              title={`设定回测参数，验证当前策略 (${strategy.version})`}
              hint="将输出净值与现货基准对比、多空拆分、最大回撤、夏普/卡尔玛比率以及逐笔成交明细。"
            />
          ) : (
            <>
              <MetricStrip
                className="@5xl/studio:grid-cols-6"
                items={[
                  {
                    label: '策略净收益率',
                    value: signed(metrics.netReturnPct, 2),
                    tone: tone(metrics.netReturnPct),
                    sub: (
                      <>
                        超额 Alpha <span className={tone(alphaPct)}>{signed(alphaPct, 1)}</span>
                      </>
                    ),
                  },
                  {
                    label: '胜率',
                    value: `${metrics.winRatePct.toFixed(1)}%`,
                    sub: `共 ${metrics.totalTrades} 笔成交`,
                  },
                  {
                    label: '最大回撤',
                    value: `-${metrics.maxDrawdownPct.toFixed(2)}%`,
                    tone: 'text-sell',
                    sub: detail ? `卡尔玛 ${detail.calmarRatio.toFixed(2)}` : '收盘权益',
                  },
                  {
                    label: '盈利因子',
                    value: metrics.profitFactor.toFixed(2),
                    sub: metrics.profitFactor >= 1.2 ? '正期望' : '偏弱',
                  },
                  { label: '夏普比率', value: metrics.sharpeRatio.toFixed(2), sub: '风险调整收益' },
                  {
                    label: '行情样本',
                    value: `${metrics.barsCount} 根`,
                    sub: (
                      <span className={metrics.dataSource === 'BINANCE_REAL' ? 'text-buy' : 'text-warning'}>
                        {metrics.dataSource === 'BINANCE_REAL' ? '币安真实历史' : '离线仿真数据'}
                      </span>
                    ),
                  },
                ]}
              />

              <Section
                title="策略净值 vs 同期现货持有"
                extra={
                  <span className="flex flex-wrap items-center gap-3 font-tabular">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={cn('h-0.5 w-3', metrics.netReturnPct >= 0 ? 'bg-buy' : 'bg-sell')} />
                      策略净值
                    </span>
                    {benchmarkLine && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 border-t border-dashed border-muted-foreground" />
                        现货持有 {signed(metrics.benchmarkReturnPct, 1)}
                      </span>
                    )}
                  </span>
                }
              >
                <svg
                  viewBox="0 0 600 140"
                  preserveAspectRatio="none"
                  className="h-48 w-full overflow-visible"
                  role="img"
                  aria-label="策略净值与现货持有对比曲线"
                >
                  <defs>
                    <linearGradient id="studio-equity" x1="0" y1="0" x2="0" y2="1">
                      <stop stopColor={metrics.netReturnPct >= 0 ? 'var(--buy)' : 'var(--sell)'} stopOpacity="0.28" />
                      <stop
                        offset="1"
                        stopColor={metrics.netReturnPct >= 0 ? 'var(--buy)' : 'var(--sell)'}
                        stopOpacity="0"
                      />
                    </linearGradient>
                  </defs>
                  {strategyLine && <polygon points={`0,140 ${strategyLine} 600,140`} fill="url(#studio-equity)" />}
                  <line
                    x1="0"
                    y1="70"
                    x2="600"
                    y2="70"
                    stroke="var(--border)"
                    strokeDasharray="4 4"
                    vectorEffect="non-scaling-stroke"
                  />
                  {benchmarkLine && (
                    <polyline
                      fill="none"
                      stroke="var(--muted-foreground)"
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                      opacity="0.7"
                      vectorEffect="non-scaling-stroke"
                      points={benchmarkLine}
                    />
                  )}
                  <polyline
                    fill="none"
                    stroke={metrics.netReturnPct >= 0 ? 'var(--buy)' : 'var(--sell)'}
                    strokeWidth="1.8"
                    vectorEffect="non-scaling-stroke"
                    points={strategyLine}
                  />
                </svg>
              </Section>

              <TunePanel
                strategy={strategy}
                days={rangeDays}
                capital={initialCapital}
                feePct={feeRatePct}
                onApplied={handleTuned}
              />

              {detail && (
                <div className="grid shrink-0 border-b border-border @5xl/studio:grid-cols-2 @5xl/studio:divide-x @5xl/studio:divide-border">
                  <Section title="多空拆分" className="@5xl/studio:border-b-0">
                    <Rows
                      items={[
                        sideRow('做多', detail.longTrades, detail.longWins, detail.longPnlUsd),
                        sideRow('做空', detail.shortTrades, detail.shortWins, detail.shortPnlUsd),
                      ]}
                    />
                  </Section>
                  <Section title="交易效率与极端风险">
                    <Rows
                      items={[
                        {
                          label: '最大连胜 / 连亏',
                          value: `${detail.maxConsecutiveWins} 次 / ${detail.maxConsecutiveLosses} 次`,
                        },
                        { label: '平均持仓时长', value: `${detail.avgBarsHeld.toFixed(1)} 根 K 线` },
                        { label: '手续费总损耗', value: `-${formatUsd(detail.totalFeeUsd)} U` },
                      ]}
                    />
                  </Section>
                </div>
              )}

              {detail && detail.trades.length > 0 && (
                <Section title="最近成交明细" extra={`最新 ${Math.min(10, detail.trades.length)} 笔`}>
                  <div className="overflow-x-auto" data-scroll-x>
                    <table className="w-full min-w-120 text-left text-[11px] font-tabular">
                      <thead className="text-muted-foreground">
                        <tr className="border-b border-border">
                          {['#', '方向', '开仓价', '平仓价', '持仓周期', '平仓原因'].map((h) => (
                            <th key={h} className="py-2 pr-3 font-normal">
                              {h}
                            </th>
                          ))}
                          <th className="py-2 text-right font-normal">净盈亏 (USDT)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {detail.trades.slice(0, 10).map((t) => (
                          <tr key={t.id}>
                            <td className="py-2 pr-3 text-muted-foreground">{t.id}</td>
                            <td className={cn('py-2 pr-3 font-medium', t.side === 'LONG' ? 'text-buy' : 'text-sell')}>
                              {t.side === 'LONG' ? '做多' : '做空'}
                            </td>
                            <td className="py-2 pr-3">{t.entryPrice.toFixed(2)}</td>
                            <td className="py-2 pr-3">{t.exitPrice.toFixed(2)}</td>
                            <td className="py-2 pr-3 text-muted-foreground">{t.barsHeld} 根</td>
                            <td className="py-2 pr-3">{t.reason}</td>
                            <td className={cn('py-2 text-right font-semibold', tone(t.pnlUsd))}>
                              {t.pnlUsd >= 0 ? '+' : ''}
                              {formatUsd(t.pnlUsd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
