import { memo, useRef } from 'react';
import { motion, useAnimationFrame, useReducedMotion } from 'motion/react';

// The core is a stack of projected, rippling latitude rings. Keep all the
// drawing local to this small canvas, independent of quote renders.
function paint(canvas: HTMLCanvasElement, phase: number, running: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { sin, cos, PI } = Math;
  const styles = getComputedStyle(canvas);
  const accent = styles.getPropertyValue('--ai');
  const light = styles.getPropertyValue('--foreground');
  const tint = running ? styles.getPropertyValue('--buy') : accent;
  const dark = document.documentElement.classList.contains('dark');
  ctx.setTransform(3, 0, 0, 3, 180, 144);
  ctx.clearRect(-60, -48, 120, 96);
  ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

  const halo = (radius: number, opacity: number) => {
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    glow.addColorStop(0, light);
    glow.addColorStop(0.36, accent);
    glow.addColorStop(1, `color-mix(in srgb, ${accent}, transparent 100%)`);
    ctx.fillStyle = glow;
    ctx.globalAlpha = dark ? opacity : opacity * 0.32;
    ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  };

  halo(46, 0.35);
  halo(18 + 2 * sin(phase * 2), 0.45);
  const ink = ctx.createLinearGradient(-21, -20, 20, 21);
  ink.addColorStop(0, light);
  ink.addColorStop(0.24, accent);
  ink.addColorStop(0.55, tint);
  ink.addColorStop(0.82, accent);
  ink.addColorStop(1, light);

  ctx.strokeStyle = ink;
  ctx.rotate(-0.52 + 0.2 * sin(phase * 0.63));
  for (let band = 0; band < 48; band++) {
    const u = (band + 0.5) / 48;
    const lat = PI * u;
    const radius = 25 * sin(lat);
    const y = 25 * cos(lat);
    ctx.beginPath();
    for (let k = 0; k <= 84; k++) {
      const a = k * PI / 42;
      const wave = sin(3 * a - phase + 4 * u) + 0.55 * sin(2 * a + phase - 8 * u);
      const r = radius * (1 + 0.09 * wave);
      const height = y + sin(lat) * (4 * wave + 2 * sin(phase + a + 11 * u));
      ctx.lineTo(r * cos(a), height * 0.82 + r * sin(a) * 0.57);
    }
    ctx.closePath();
    ctx.lineWidth = band % 6 === 0 ? 0.82 : 0.44;
    ctx.globalAlpha = (0.23 + 0.17 * cos(16 * u + phase)) * (dark ? 1 : 1.45);
    ctx.stroke();
  }
  // Two fine, inclined orbits and a sparse shell of points.
  ctx.fillStyle = ink;
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 36 + i * 2, 13 + 4 * sin(phase + i), i * 1.38, 0, 2 * PI);
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }
  for (let i = 0; i < 144; i++) {
    const a = i * 2.4 + phase * (0.35 + (i % 3) * 0.1);
    const r = 24 + (i % 17) * 0.92 + 1.5 * sin(phase + i);
    ctx.beginPath();
    ctx.arc(r * cos(a), r * sin(a) * 0.87, i % 13 ? 0.44 : 1, 0, PI * 2);
    ctx.globalAlpha = 0.48 + 0.39 * sin(i + phase * 1.9);
    ctx.fill();
  }
}

function MovingCore({ running }: { running: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef(-Infinity);
  const phase = useRef(0);
  useAnimationFrame((time) => {
    if (!canvas.current || time - last.current < (running ? 39 : 80)) return;
    phase.current += Math.min(100, time - last.current) * (running ? 0.0015 : 0.00042);
    last.current = time;
    paint(canvas.current, phase.current, running);
  });
  return <canvas ref={canvas} width="360" height="288" className="size-full" />;
}

export const TradingCore = memo(function TradingCore({ running, tick }: { running: boolean; tick: number | null }) {
  const reduced = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-[120px] -translate-1/2 @max-[300px]:scale-80">
      {reduced ? (
        <canvas ref={node => { if (node) paint(node, 1.3, running); }} width="360" height="288" className="size-full" />
      ) : (
        <MovingCore running={running} />
      )}
      {running && tick && !reduced && (
        <motion.div
          key={tick}
          className="absolute inset-x-8 inset-y-5 rounded-full border border-ai"
          initial={{ scale: 0.8, opacity: 0.65 }}
          animate={{ scale: 1.65, opacity: 0 }}
          transition={{ duration: 1.15, ease: 'easeOut' }}
        />
      )}
    </div>
  );
});
