import { useContext, useLayoutEffect } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { Activity, Layers3, AudioLines } from 'lucide-react';
import { useMarketStore } from '@/shared/binance/marketStore';
import type { CandleBar } from '@/shared/binance/types';
import { Frame, Immediate, useCue } from './Sequence';
import { price, timeLabel } from './hudData';

function point(r: number, deg: number) {
  const angle = deg * Math.PI / 180;
  return `${r * Math.sin(angle)},${-r * Math.cos(angle)}`;
}

function arc(r: number, start: number, end: number) {
  return `M${point(r, start)} A${r} ${r} 0 ${end - start > 180 ? 1 : 0} 1 ${point(r, end)}`;
}

const ticks = Array.from({ length: 101 }, (_, i) => {
  const angle = -140 + 2.8 * i;
  return (
    <g key={i}>
      <path d={`M${point(104, angle)} L${point(i % 10 === 0 ? 96 : i % 5 ? 101 : 99, angle)}`}
        stroke="currentColor" opacity={i % 5 ? 0.52 : 1} />
      {i % 10 === 0 && <text x="0" y="0" fill="currentColor" textAnchor="middle" dominantBaseline="central"
        fontSize="8.5" transform={`translate(${point(86, angle)})`}>{i}</text>}
    </g>
  );
});

export function Momentum({ value, minutes }: { value: number; minutes: number }) {
  const cue = useCue();
  const instant = useContext(Immediate);
  // Keep the sweep independent of ticker updates, which can arrive faster than the intro.
  const sweep = useMotionValue(instant ? 1 : 0);
  const target = useMotionValue(value);
  const fraction = useTransform(() => sweep.get() * target.get() / 100);
  const angle = useTransform(fraction, [0, 1], [-140, 140]);
  useLayoutEffect(() => { target.set(value); }, [target, value]);
  useLayoutEffect(() => {
    if (instant) return;
    const animation = animate(sweep, 1, { delay: 1.42, duration: 1.1, ease: [0.2, 0.72, 0.2, 1] });
    return () => animation.stop();
  }, [instant, sweep]);
  return (
    <Frame name="momentum" at={0.44}>
      <h2><Activity />相对强弱<span>RSI / 14</span></h2>
      <div className="hud-dial">
        <svg viewBox="-155 -140 310 280" fill="none" aria-hidden>
          <defs>
            <radialGradient id="hud-halo">
              <stop stopColor="var(--ai)" stopOpacity=".15" />
              <stop offset=".76" stopColor="var(--ai)" stopOpacity=".015" />
              <stop offset=".99" stopColor="var(--ai)" stopOpacity=".09" />
            </radialGradient>
          </defs>
          <motion.g {...cue(0.83, 0.9, { scale: 0.35, opacity: 0, rotate: -85 }, { scale: 1, opacity: 1, rotate: 0 })}>
            <circle r="123" fill="url(#hud-halo)" />
            <circle r="126" stroke="currentColor" opacity=".25" />
            <circle r="132" stroke="currentColor" strokeDasharray="1 6.91" opacity=".55" strokeWidth="3" />
            <circle r="127" stroke="currentColor" strokeWidth="2" strokeDasharray="36 5 4 5 6 143.5" />
            <circle r="66" stroke="currentColor" opacity=".42" strokeDasharray="1 3" strokeWidth="4" />
            <circle r="60" stroke="currentColor" opacity=".32" />
          </motion.g>
          <motion.g {...cue(0.92, 0.92, { rotate: 90, opacity: 0, scale: 1.2 }, { rotate: 0, opacity: 1, scale: 1 })}>
            {ticks}
            <path d={arc(113, -140, 140)} stroke="currentColor" opacity=".19" strokeWidth="9" />
            <path d={arc(120, 57, 140)} stroke="var(--sell)" strokeWidth="2.2" />
            <path d={arc(120, -140, -57)} stroke="var(--buy)" strokeWidth="2.2" />
            <path d={arc(113, -140, 140)} stroke="currentColor" strokeWidth="9" strokeDasharray="1 4.5" opacity=".4" />
          </motion.g>
          <motion.path d={arc(113, -140, 140)} stroke="var(--ai)" strokeWidth="8" className="hud-glow"
            style={{ pathLength: fraction }} />
          <motion.g style={{ rotate: angle }}
            {...cue(1.39, 0.2, { opacity: 0 }, { opacity: 1 })}>
            {/* Symmetric bounds keep the SVG rotation pivot on the dial center. */}
            <circle r="121" fill="none" />
            <path d="M-4 -100H4L0 -91Z" fill="var(--foreground)" />
            <path d="M0 -106V-120" stroke="var(--foreground)" strokeWidth="3" className="hud-glow" />
          </motion.g>
          <motion.g {...cue(1.35, 0.45, { opacity: 0 }, { opacity: 1 })}>
            {[1,-1].map(side => (
              <g key={side} transform={`scale(${side},1)`} stroke="currentColor">
                <path d="M136 -4l4 4 -4 4m6 -8 4 4 -4 4M-3 -76H3" />
                <path d="M0 72h26l18 18h8" opacity=".6" />
                <path d="M4 78h20l6 6H4Z" fill="currentColor" stroke="none" />
              </g>
            ))}
          </motion.g>
          {!instant && <motion.circle r="71" stroke="currentColor" strokeWidth="1.5" strokeDasharray="34 5 5 67.53"
            initial={{ opacity: 0 }} animate={{ rotate: 360, opacity: 0.88 }}
            transition={{ rotate: { duration: 40, ease: 'linear', repeat: Infinity }, opacity: { delay: 1.33 } }} />}
        </svg>
        <motion.div className="hud-reading" {...cue(1.62, 0.55, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1 })}>
          <small>RSI · {minutes}m</small>
          <strong>{value.toFixed(1)}</strong>
          <span>{value >= 70 ? '超买' : value <= 30 ? '超卖' : '中性'}</span>
        </motion.div>
      </div>
      <div className="hud-threshold"><span>超卖　30</span><i/><span>70　超买</span></div>
    </Frame>
  );
}

export function Flow({ bars, sample, asset }: { bars: CandleBar[]; sample: boolean; asset: string }) {
  const bids = useMarketStore(s => s.bids);
  const asks = useMarketStore(s => s.asks);
  const cue = useCue();
  const depth = !sample && bids.length >= 5 && asks.length >= 5;
  const rows: { price: number; qty: number; total: number; buy: boolean; time?: number }[] = depth
    ? [...asks.slice(0, 5).reverse().map(level => ({ ...level, buy: false })),
       ...bids.slice(0, 5).map(level => ({ ...level, buy: true }))]
    : bars.slice(-10).reverse().map(b => ({
      price: b.close, qty: b.volume, total: b.volume, buy: b.close >= b.open, time: b.time,
    }));
  const max = Math.max(...rows.map(r => r.total), 0.001);
  return (
    <Frame name="flow" at={1.1}>
      <h2>{depth ? <Layers3 /> : <AudioLines />}{depth ? '盘口深度' : '分钟行情'}<span>{depth ? 'DEPTH / 05' : 'TAPE / 1M'}</span></h2>
      <div className="hud-levels">
        <div className="hud-cols"><span>{depth ? '价格' : '时间'}</span><span>{depth ? `数量 (${asset})` : '收盘价'}</span><span>{depth ? '累计' : `成交量 (${asset})`}</span></div>
        {rows.map((r, i) => (
          <motion.div className="hud-row hud-cols" data-buy={r.buy} key={i}
            {...cue(1.58 + 0.079 * i, 0.32, { opacity: 0, x: 14 }, { opacity: 1, x: 0 })}>
            <motion.i style={{ width: `${r.total / max * 100}%` }} {...cue(1.68 + 0.079 * i, 0.47, { scaleX: 0 }, { scaleX: 1 })} />
            {r.time !== undefined ? (
              <><span>{timeLabel(r.time)}</span><span className="hud-color">{price(r.price)}</span><span>{price(r.qty)}</span></>
            ) : (
              <><span className="hud-color">{price(r.price)}</span><span>{r.qty.toFixed(3)}</span><span>{r.total.toFixed(3)}</span></>
            )}
          </motion.div>
        ))}
      </div>
    </Frame>
  );
}
