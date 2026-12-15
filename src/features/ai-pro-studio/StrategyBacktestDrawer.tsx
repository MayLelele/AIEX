import { useState } from 'react';
import { ArrowUpRight, FlaskConical, Loader2, Play, ShieldAlert } from 'lucide-react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { closedBars, crossAt, ema } from '@/shared/ai-pro/paperSignal';
import type { AiStrategy, StrategyBacktestMetrics, StrategyInterval } from '@/shared/ai-pro/types';
import { useLayoutStore } from '@/shared/layout/layoutStore';
import { cn } from '@/shared/lib/cn';

interface SimpleBar {
  time: number;
  close: number;
  high: number;
  low: number;
}

async function fetchQuickBars(symbol: string, interval: StrategyInterval): Promise<{ bars: SimpleBar[]; real: boolean }> {
  try {
    const res = await fetch(
      `/binance-fapi/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=300`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = (await res.json()) as Array<[number, string, string, string, string]>;
    if (!Array.isArray(raw) || raw.length < 60) throw new Error('insufficient bars');
    return {
      bars: closedBars(raw.map((r) => ({
        time: Math.floor(r[0] / 1000),
        high: Number(r[2]),
        low: Number(r[3]),
        close: Number(r[4]),
      })), interval, Date.now()),
      real: true,
    };
  } catch {
    // 无外网时的确定性高仿真行情兜底
    const base = symbol === 'BTCUSDT' ? 88000 : symbol === 'ETHUSDT' ? 3100 : 185;
    const bars: SimpleBar[] = [];
    let price = base;
    let seed = symbol.charCodeAt(0) * 97 + interval.charCodeAt(0) * 31;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296 - 0.492;
    };
    for (let i = 0; i < 300; i++) {
      const delta = rand() * 0.018;
      price = Math.max(base * 0.6, price * (1 + delta));
      bars.push({
        time: i,
        close: price,
        high: price * 1.006,
        low: price * 0.994,
      });
    }
    return { bars, real: false };
  }
}

function simulateStrategyBacktest(
  strategy: AiStrategy,
  bars: SimpleBar[],
  real: boolean
): StrategyBacktestMetrics {
  const sigNode = strategy.nodes.find((n) => n.id === 'node-signal');
  const execNode = strategy.nodes.find((n) => n.id === 'node-exec');
  const exitNode = strategy.nodes.find((n) => n.id === 'node-exit');

  const emaFastP = Number(sigNode?.params.find((p) => p.key === 'emaFast')?.value ?? 20);
  const emaSlowP = Number(sigNode?.params.find((p) => p.key === 'emaSlow')?.value ?? 50);
  const lev = Math.min(20, Math.max(1, Number(execNode?.params.find((p) => p.key === 'leverage')?.value ?? 5)));
  const slPct = Number(exitNode?.params.find((p) => p.key === 'stopLossPct')?.value ?? 2.0) / 100;
  const tpPct = Number(exitNode?.params.find((p) => p.key === 'takeProfitPct')?.value ?? 5.0) / 100;

  const closes = bars.map((b) => b.close);
  const fast = ema(closes, emaFastP);
  const slow = ema(closes, emaSlowP);

  let equity = 10_000;
  let peak = equity;
  let maxDd = 0;
  let wins = 0;
  let losses = 0;
  let grossWin = 0;
  let grossLoss = 0;
  const curve: number[] = [equity];
  const returns: number[] = [];

  let inPos: { entry: number; side: 'LONG' | 'SHORT' } | null = null;
  const feeRoundtrip = 0.0008;

  for (let i = Math.max(emaSlowP, 20); i < bars.length; i++) {
    const bar = bars[i];
    const cross = crossAt(fast, slow, i);
    if (inPos) {
      const dir = inPos.side === 'LONG' ? 1 : -1;
      const move = ((bar.close - inPos.entry) / inPos.entry) * dir;
      const hitTp = move >= tpPct;
      const hitSl = move <= -slPct;
      const crossExit = cross !== null && cross !== inPos.side;

      if (hitTp || hitSl || crossExit) {
        const netMove = (hitTp ? tpPct : hitSl ? -slPct : move) - feeRoundtrip;
        const posNotional = Math.min(equity * 0.25 * lev, equity * lev * 0.6);
        const pnl = posNotional * netMove;
        const prevEq = equity;
        equity = Math.max(500, equity + pnl);
        returns.push(pnl / Math.max(prevEq, 1));
        if (pnl >= 0) {
          wins++;
          grossWin += pnl;
        } else {
          losses++;
          grossLoss += Math.abs(pnl);
        }
        inPos = null;
      }
    } else {
      if (cross) inPos = { entry: bar.close, side: cross };
    }

    peak = Math.max(peak, equity);
    const dd = ((peak - equity) / peak) * 100;
    if (dd > maxDd) maxDd = dd;
    curve.push(equity);
  }

  const totalTrades = wins + losses;
  const netReturnPct = ((equity - 10_000) / 10_000) * 100;
  const benchmarkReturnPct =
    bars.length > 1 ? ((bars[bars.length - 1].close - bars[0].close) / bars[0].close) * 100 : 0;
  const winRatePct = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 3.5 : 0;
  const avgR = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const stdR =
    returns.length > 1
      ? Math.sqrt(returns.reduce((a, r) => a + (r - avgR) ** 2, 0) / returns.length)
      : 1;
  const sharpeRatio = stdR > 0 ? (avgR / stdR) * Math.sqrt(Math.max(totalTrades, 1)) : 0;

  return {
    netReturnPct,
    benchmarkReturnPct,
    winRatePct,
    maxDrawdownPct: maxDd,
    profitFactor,
    sharpeRatio,
    totalTrades,
    barsCount: bars.length,
    equityCurve: curve,
    dataSource: real ? 'BINANCE_REAL' : 'SIMULATED_FALLBACK',
    ranAt: Date.now(),
  };
}

export function StrategyBacktestDrawer({ strategy, marked }: { strategy: AiStrategy; marked: boolean }) {
  const saveBacktestMetrics = useAiProStore((s) => s.saveBacktestMetrics);
  const setActivePage = useLayoutStore((s) => s.setActivePage);
  const [running, setRunning] = useState(false);

  const metrics = strategy.backtestMetrics;

  async function handleRun() {
    setRunning(true);
    try {
      const { bars, real } = await fetchQuickBars(strategy.symbol, strategy.interval);
      const res = simulateStrategyBacktest(strategy, bars, real);
      if (useAiProStore.getState().strategies.find((s) => s.id === strategy.id)?.version === strategy.version) {
        saveBacktestMetrics(strategy.id, res);
      }
    } finally {
      setRunning(false);
    }
  }

  // 生成 SVG 折线路径
  let polyline = '';
  if (metrics && metrics.equityCurve.length > 1) {
    const min = Math.min(...metrics.equityCurve);
    const max = Math.max(...metrics.equityCurve);
    const range = Math.max(max - min, 1);
    polyline = metrics.equityCurve
      .map((val, idx) => {
        const x = (idx / (metrics.equityCurve.length - 1)) * 600;
        const y = 130 - ((val - min) / range) * 110;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
      <div className={cn('rounded-lg border p-2 text-xs text-muted-foreground', marked ? 'border-dashed border-sell' : 'border-border')} data-review="shared-signal">
        {marked && <span className="mr-2 font-semibold text-sell">新增 03</span>}同一 EMA 收盘交叉信号 · 历史估算不等同实时模拟成交
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-ai" />
          <div>
            <div className="text-xs font-semibold text-foreground">
              历史行情快速回测 · {strategy.symbol} ({strategy.interval} · 近 300 根 K 线)
            </div>
            <div className="text-[11px] text-muted-foreground">
              直连币安公开历史 K 线回放当前画布参数（含双边手续费 0.08% 损耗估算）
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActivePage('backtest')}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            完整回测实验室
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? '回测计算中...' : '运行画布回测'}
          </button>
        </div>
      </div>

      {!metrics ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border p-8 text-center">
          <FlaskConical className="mb-2 h-8 w-8 text-muted-foreground/50" />
          <p className="text-xs font-medium text-foreground">尚未对当前版本 ({strategy.version}) 运行历史回测</p>
          <p className="mt-1 max-w-md text-[11px] text-muted-foreground">
            建议先通过历史回测与模拟盘验证策略逻辑与最大回撤，再提交实盘子账户审批部署。
          </p>
          <button
            type="button"
            onClick={() => void handleRun()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-ai px-3.5 py-1.5 text-xs font-medium text-ai-foreground hover:opacity-90 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            立即运行历史回测
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 font-tabular">
            <div className="rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] text-muted-foreground">策略净收益率</div>
              <div
                className={cn(
                  'mt-1 text-base font-bold',
                  metrics.netReturnPct >= 0 ? 'text-buy' : 'text-sell'
                )}
              >
                {metrics.netReturnPct >= 0 ? '+' : ''}
                {metrics.netReturnPct.toFixed(2)}%
              </div>
              <div className="text-[10px] text-muted-foreground">
                同期现货 {metrics.benchmarkReturnPct >= 0 ? '+' : ''}
                {metrics.benchmarkReturnPct.toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] text-muted-foreground">真实胜率</div>
              <div className="mt-1 text-base font-bold text-foreground">
                {metrics.winRatePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-muted-foreground">共 {metrics.totalTrades} 笔成交</div>
            </div>

            <div className="rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] text-muted-foreground">最大回撤</div>
              <div className="mt-1 text-base font-bold text-sell">
                -{metrics.maxDrawdownPct.toFixed(2)}%
              </div>
              <div className="text-[10px] text-muted-foreground">初始 10,000 U</div>
            </div>

            <div className="rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] text-muted-foreground">盈利因子 (PF)</div>
              <div className="mt-1 text-base font-bold text-foreground">
                {metrics.profitFactor.toFixed(2)}
              </div>
              <div className="text-[10px] text-muted-foreground">{metrics.profitFactor >= 1.2 ? '正期望' : '偏弱'}</div>
            </div>

            <div className="rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] text-muted-foreground">夏普比率</div>
              <div className="mt-1 text-base font-bold text-foreground">
                {metrics.sharpeRatio.toFixed(2)}
              </div>
              <div className="text-[10px] text-muted-foreground">风险调整收益</div>
            </div>

            <div className="rounded-lg border border-border bg-card p-2.5">
              <div className="text-[11px] text-muted-foreground">数据源</div>
              <div className="mt-1 text-xs font-semibold text-buy">
                {metrics.dataSource === 'BINANCE_REAL' ? '币安真实历史' : '离线仿真数据'}
              </div>
              <div className="text-[10px] text-muted-foreground">{metrics.barsCount} 根 K 线</div>
            </div>
          </div>

          {/* 净值曲线 */}
          <div className="rounded-xl border border-border bg-card p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">策略净值曲线（基准 10,000 USDT）</span>
              <span className="text-[11px] text-muted-foreground font-tabular">
                最新更新：{new Date(metrics.ranAt).toLocaleTimeString()}
              </span>
            </div>
            <svg viewBox="0 0 600 140" className="h-36 w-full overflow-visible">
              <line x1="0" y1="70" x2="600" y2="70" stroke="var(--border)" strokeDasharray="4 4" />
              <polyline
                fill="none"
                stroke={metrics.netReturnPct >= 0 ? 'var(--buy)' : 'var(--sell)'}
                strokeWidth="2.2"
                points={polyline}
              />
            </svg>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-[11px] text-warning">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              快速回测与自动模拟共用 EMA 收盘交叉信号；回测按历史收盘估算，模拟盘用当时行情报价并实时监测止盈止损，成交与收益不可直接等同。离线仿真结果不会触发模拟下单。
            </span>
          </div>
        </>
      )}
    </div>
  );
}
