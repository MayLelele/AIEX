import { useContext, useState, type PointerEvent } from 'react';
import { motion } from 'motion/react';
import { ChartCandlestick, ChartNoAxesCombined, ChartSpline, ChevronDown } from 'lucide-react';
import { useMarketStore } from '@/shared/binance/marketStore';
import type { CandleBar } from '@/shared/binance/types';
import { Immediate, Frame, Scan, useCue } from './Sequence';
import { indicators, price, timeLabel } from './hudData';


function SymbolPicker({ asset }: { asset: string }) {
  const [open, setOpen] = useState(false);
  const pairs = useMarketStore(s => s.contracts);
  const change = useMarketStore(s => s.setActiveSymbol);
  return (
    <div className="hud-symbol"
      onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button aria-expanded={open} aria-label="切换交易对" onClick={() => setOpen(!open)}>
        {asset}<span>/USDT</span><ChevronDown size={16} />
      </button>
      {open && <div style={{ maxHeight: "45vh", overflowY: "auto" }}>{pairs.map(pair => (
        <button key={pair} aria-pressed={(pair === asset + 'USDT')} onClick={() => {
          if (!(pair === asset + 'USDT')) change(pair);
          setOpen(false);
        }}>{pair.slice(0, -4)} / USDT</button>
      ))}</div>}
    </div>
  );
}

function Grid({ lines }: { lines: number }) {
  const cue = useCue();
  return (
    <div aria-hidden className="hud-grid">
      {Array.from({ length: lines }, (_, i) => (
        <motion.div key={i} {...cue((lines === 6 ? 0.56 : 1.22) + 0.047 * i, 0.4, { scaleX: 0 }, { scaleX: 1 })}>
          {Array.from({ length: 6 }, (_, j) => <i key={j} />)}
        </motion.div>
      ))}
    </div>
  );
}

function Trace({ d, at, color }: { d: string; at: number; color: string }) {
  const cue = useCue();
  return <motion.path d={d} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="1.45" stroke={color}
    strokeLinejoin="round" {...cue(at, 1.1, { pathLength: 0 }, { pathLength: 1 })} />;
}

type Props = {
  showSignal: boolean;
  sample: boolean;
  all: CandleBar[];
  signals: ReturnType<typeof indicators>;
  minutes: number;
  setMinutes: (v: number) => void;
  asset: string;
};

export function Charts({ showSignal, sample, all, signals, minutes, setMinutes, asset }: Props) {
  const cue = useCue();
  const instant = useContext(Immediate);
  const [line, setLine] = useState(false);
  const [ema, setEma] = useState(true);
  const [touched, setTouched] = useState(false);
  const [cursor, setCursor] = useState<number>();
  const bars = all.slice(-96);
  const n = bars.length;
  if (!n) return <div><SymbolPicker asset={asset} /> 等待行情…</div>;
  const last = bars[n - 1];
  const index = cursor == null ? n - 1 : Math.min(n - 1, cursor);
  const active = bars[index];
  const pos = all.length - n + index;
  const high = Math.max(...bars.map(b => b.high));
  const low = Math.min(...bars.map(b => b.low));
  const change = (last.close / bars[0].open - 1) * 100;
  const volumeMax = Math.max(...bars.map(b => b.volume), 0.001);
  const top = ema ? Math.max(high, ...signals.slow.slice(-n), ...signals.fast.slice(-n)) : high;
  const bottom = ema ? Math.min(low, ...signals.slow.slice(-n), ...signals.fast.slice(-n)) : low;
  const range = top - bottom || 1;
  const y = (v: number) => 35 + (top - v) / range * 320;
  const x = (i: number) => (i + 0.5) * 980 / n;
  const w = 615 / n;
  const trace = (values: number[], scale = y) => values.slice(-n).map((value, i) => `${i ? 'L' : 'M'}${x(i)},${scale(value)}`).join(' ');
  const { fast, slow, dif, dea, hist } = signals;
  const amplitude = Math.max(0.00001, ...[...hist.slice(-n), ...dif.slice(-n), ...dea.slice(-n)].map(Math.abs));
  const macdY = (v: number) => 100 - v / amplitude * 94;
  const update = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setCursor(Math.max(0, Math.floor((event.clientX - rect.left) / rect.width * n / 0.98)));
  };
  const tracking = { onPointerMove: update, onPointerLeave: () => setCursor(undefined) };
  const crosshair = cursor !== undefined && <i className="hud-cross" style={{ left: x(index) / 10 + '%' }} />;
  const label = (i: number) => timeLabel(bars[Math.round((n - 1) * i / 6)].time);
  const digits = asset === 'BTC' ? 2 : 4;

  return (
    <>
      <Frame name="market" at={0.14}>
        <div className="hud-quote">
          <SymbolPicker asset={asset} /><small data-sample={sample}>{sample ? '历史样本' : '永续'}</small>
          <motion.strong {...cue(0.67, 0.55, { clipPath: 'inset(-20px 100% -20px -18px)' }, { clipPath: 'inset(-20px -18px -20px -18px)' })}>{price(last.close)}</motion.strong>
          <span className="hud-change hud-color" data-buy={change >= 0} title="图中首根开盘价至最新收盘价的涨跌幅">{change >= 0 ? '+' : ''}{change.toFixed(2)}%</span>
          <div className="hud-extremes">
            <span>区间最高<b>{price(high)}</b></span><span>区间最低<b>{price(low)}</b></span>
          </div>
        </div>
        <div className="hud-controls">
          {[1, 3, 5].map(m => <button key={m} aria-pressed={m === minutes} onClick={() => setMinutes(m)}>{m}m</button>)}
          <i/>
          <button aria-label="蜡烛图" aria-pressed={!line} onClick={() => { setLine(false); setTouched(true); }}><ChartCandlestick /></button>
          <button aria-label="分时线" aria-pressed={line} onClick={() => { setLine(true); setTouched(true); }}><ChartSpline /></button>
          <i/>
          <button aria-pressed={ema} onClick={() => { setEma(!ema); setTouched(true); }}>EMA</button>
          {ema && <div className="hud-legend"><span>EMA12　{price(fast[pos])}</span><span>EMA26　{price(slow[pos])}</span></div>}
        </div>
        <div className="hud-chart" {...tracking}>
          <Grid lines={6} />
          <Scan at={0.74}>
            <svg className="hud-svg" viewBox="0 0 1000 450" preserveAspectRatio="none" aria-hidden>
              <defs><linearGradient id="hud-gradient" x2="0" y2="1"><stop stopColor="var(--ai)" stopOpacity=".36"/><stop offset="1" stopColor="var(--ai)" stopOpacity="0"/></linearGradient></defs>
              {line && <path d={trace(bars.map(b => b.close)) + `L${x(n-1)},370 L${x(0)},370Z`} fill="url(#hud-gradient)" />}
              {bars.map((b, i) => (
                <g key={i} data-buy={b.close >= b.open} fill="var(--side)">
                  {!line && <>
                    <line x1={x(i)} x2={x(i)} y1={y(b.low)} y2={y(b.high)} stroke="var(--side)" vectorEffect="non-scaling-stroke" />
                    <rect x={x(i)-w/2} y={y(Math.max(b.open,b.close))} width={w} height={Math.max(1.5, Math.abs(y(b.open)-y(b.close)))} />
                  </>}
                  <rect x={x(i)-w/2} y={450 - b.volume / volumeMax * 65} width={w} height={b.volume / volumeMax * 65} opacity=".5" />
                </g>
              ))}
              {line && <Trace d={trace(bars.map(b => b.close))} at={0} color="var(--ai)" />}
            </svg>
          </Scan>
          {ema && <svg className="hud-svg" viewBox="0 0 1000 450" preserveAspectRatio="none" aria-hidden>
            <Immediate.Provider value={touched || instant}>
              <Trace d={trace(fast)} color="var(--ai)" at={1.03}/>
              <Trace d={trace(slow)} color="var(--warning)" at={1.18}/>
            </Immediate.Provider>
          </svg>}
          {Array.from({ length: 6 }, (_, i) => (
            <motion.span key={i} className="hud-axis" {...cue(0.72 + i * 0.055, 0.22, { opacity: 0 }, { opacity: 1 })} style={{ top: i * 20 + '%', visibility: Math.abs(i * 90 - y(last.close)) < 33 ? 'hidden' : 'visible' }}>
              {i === 5 ? 'VOL' : price(top - (i * 90 - 35) / 320 * range)}
            </motion.span>
          ))}
          <motion.div className="hud-last" style={{ top: y(last.close) / 4.5 + '%' }} data-buy={last.close >= last.open}
            {...cue(1.57, 0.35, { scaleX: 0 }, { scaleX: 1 })}><span>{price(last.close)}</span></motion.div>
          {sample && <div className="hud-watermark">历史样本 · {new Date(last.time * 1000).toISOString().slice(0, 10)}</div>}
          {crosshair}
          {cursor !== undefined && <>
            <i className="hud-track" style={{ top: y(active.close) / 4.5 + '%' }} />
            <div className="hud-tooltip" style={{ [index > n / 2 ? 'left' : 'right']: 6 }}>
              <b>{timeLabel(active.time)} UTC</b>
              <span>开 {price(active.open)}</span><span>高 {price(active.high)}</span>
              <span>收 {price(active.close)}</span><span>低 {price(active.low)}</span>
              <span>量 {price(active.volume)} {asset}</span>
            </div>
          </>}
        </div>
        <div className="hud-time">{Array.from({ length: 7 }, (_, i) => <span key={i}>{label(i)}</span>)}</div>
      </Frame>
      {showSignal && <Frame name="signal" at={0.8}>
        <h2><ChartNoAxesCombined/>MACD <span>12 / 26 / 9</span>
          <div className="hud-legend"><span>DIF　{dif[pos].toFixed(digits)}</span><span>DEA　{dea[pos].toFixed(digits)}</span></div>
        </h2>
        <div className="hud-chart" {...tracking}>
          <Grid lines={3} />
          <Scan at={1.39}>
            <svg className="hud-svg" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden>
              {hist.slice(-n).map((value, i) => (
                <rect key={i} x={x(i)-w/2} y={Math.min(macdY(value), 100)} width={w} height={Math.abs(macdY(value) - 100)}
                  data-buy={value >= 0} fill="var(--side)" opacity=".62" />
              ))}
            </svg>
          </Scan>
          <svg className="hud-svg" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden>
            <Trace d={trace(dif, macdY)} color="var(--ai)" at={1.55} />
            <Trace d={trace(dea, macdY)} color="var(--warning)" at={1.72} />
          </svg>
          {crosshair}
          {[1,0,-1].map(t => <span className="hud-axis" key={t} style={{ top: 50 - t * 50 + '%' }}>{(t * amplitude / 0.94).toFixed(digits)}</span>)}
        </div>
      </Frame>}
    </>
  );
}
