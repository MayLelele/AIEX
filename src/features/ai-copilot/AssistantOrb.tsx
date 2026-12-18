import { useRef } from 'react';
import { motion, useAnimationFrame, useReducedMotion } from 'motion/react';
import { ToobitMark } from '@/components/ToobitMark';
import type { WhisperLevel } from './useProactiveAlerts';

// A small transparent canvas behind the 46px lens. The strands leave the rim,
// curl above it and fade out. No React state updates on animation frames.
function paintHalo(canvas: HTMLCanvasElement, time: number, strength: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const styles = getComputedStyle(canvas);
  const ink = styles.color;
  const ai = styles.getPropertyValue('--ai');
  const light = styles.getPropertyValue('--foreground');
  const dark = document.documentElement.classList.contains('dark');
  const { sin, cos, PI } = Math;
  ctx.setTransform(2, 0, 0, 2, 96, 118);
  ctx.clearRect(-48, -59, 96, 96);
  ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
  const gradient = ctx.createLinearGradient(-29, 0, 29, 0);
  gradient.addColorStop(0, ai);
  gradient.addColorStop(0.29, ink);
  gradient.addColorStop(0.48 + 0.13 * sin(time * 2.1), light);
  gradient.addColorStop(0.74, ink);
  gradient.addColorStop(1, ai);
  // A diffuse core behind the sharper filaments.
  const core = ctx.createRadialGradient(0, -24, 0, 0, -24, 24);
  core.addColorStop(0, ink);
  core.addColorStop(1, 'transparent');
  ctx.fillStyle = core;
  ctx.globalAlpha = 0.25 + 0.12 * strength;
  ctx.fillRect(-24, -48, 48, 48);
  ctx.strokeStyle = gradient;
  ctx.lineCap = 'round';

  const t = time * 1.17;
  const plume = (13 + 11 * strength) * (1 + 0.13 * sin(2.6 * t));
  for (let i = 0; i < 32; i++) {
    const u = i / 32;
    ctx.beginPath();
    for (let j = 0; j <= 72; j++) {
      const a = (j / 72 - 0.5) * PI * 1.35;
      const falloff = Math.max(0, cos(a * 0.74));
      const twist = 3 * a + 5 * u - 2 * t;
      const wave = 0.68 + 0.22 * sin(twist) + 0.13 * sin(7 * a - 4 * u + 2.8 * t);
      const lift = plume * falloff ** 3 * (0.14 + u) * wave;
      const r = 21 + falloff * (3 + 4 * u * sin(4 * a + t + u * 3));
      const x = r * sin(a) + lift * (0.38 * sin(2.8 * u + t) + 0.22 * cos(twist));
      const y = -r * cos(a) - lift;
      ctx.lineTo(x, y);
    }
    ctx.lineWidth = i % 4 ? 3 : 0.55;
    ctx.globalAlpha = (i % 4 ? 0.09 : 0.28) * (1 - u ** 3) * (dark ? 1 : 1.1);
    ctx.stroke();
  }
  // Embers follow the rising strands, never the text or the drag target.
  ctx.fillStyle = gradient;
  for (let i = 0; i < 22; i++) {
    const age = (i * 0.618 + t * 0.38) % 1;
    const a = 1.24 * sin(i * 71) + 0.22 * cos(t + 4 * age);
    const radius = 23 + age * (6 + plume * 0.9 * cos(a));
    ctx.globalAlpha = sin(age * PI) * (0.45 + 0.4 * strength);
    ctx.beginPath();
    ctx.arc(radius * sin(a), -radius * cos(a), 0.32 + (0.45 * (i % 3)) / 2, 0, 2 * PI);
    ctx.fill();
  }
}

function Halo({ strength }: { strength: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef(-Infinity);
  useAnimationFrame((time) => {
    if (!canvas.current || time - last.current < (strength ? 32 : 64)) return;
    last.current = time;
    paintHalo(canvas.current, time / 1000, strength);
  });
  return <canvas ref={canvas} width="192" height="192" className="orb-halo absolute" />;
}

const intensity = { info: 0.48, watch: 0.64, move: 0.82, risk: 1 };

export function AssistantOrb({ level, muted }: { level?: WhisperLevel; muted: boolean }) {
  const reduced = useReducedMotion();
  const strength = level ? intensity[level] : 0;
  return (
    <span
      aria-hidden="true"
      data-level={level ?? 'info'}
      className="assistant-orb pointer-events-none relative grid size-[46px] place-items-center rounded-full"
    >
      {!reduced && !muted && <Halo strength={strength} />}
      <ToobitMark className="relative size-full" />
      <motion.span
        className="orb-orbit absolute inset-0 rounded-full"
        animate={reduced || muted ? { rotate: 0 } : { rotate: [0, 360] }}
        transition={
          reduced || muted ? { duration: 0 } : { duration: 8 - 4 * strength, ease: 'linear', repeat: Infinity }
        }
      />
    </span>
  );
}
