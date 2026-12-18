import { createContext, useContext, type ReactNode } from 'react';
import { motion, useReducedMotion, type Target } from 'motion/react';

export const Immediate = createContext(false);
const ease = [0.2, 0.72, 0.2, 1] as const;

export function useCue() {
  const instant = useContext(Immediate);
  return (at: number, duration: number, from: Target, to: Target) => ({
    initial: instant ? false as const : from,
    animate: to,
    transition: { delay: instant ? 0 : at, duration: instant ? 0 : duration, ease },
  });
}

export function Frame({ name, at, children }: { name: string; at: number; children: ReactNode }) {
  const cue = useCue();
  const quiet = useReducedMotion();
  const switching = useContext(Immediate) && !quiet;
  return (
    <motion.section layout={quiet ? false : 'position'}
      initial={switching ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, ease }}
      className={`hud-frame hud-${name}`}>
      <motion.div aria-hidden className="hud-plate"
        {...cue(at, 0.55, { scaleY: 0.004, scaleX: 0.22, opacity: 0 }, { scaleX: [0.22, 1, 1], scaleY: [0.004, 0.004, 1], opacity: [0, 1, 1] })} />
      {['nw', 'ne', 'sw', 'se'].map((corner, i) => (
        <motion.i aria-hidden key={corner} className={`hud-corner ${corner}`}
          {...cue(at + 0.12, 0.46, { opacity: 0, x: i % 2 ? -32 : 32, y: i < 2 ? 24 : -24 }, { opacity: 1, x: 0, y: 0 })} />
      ))}
      <motion.div aria-hidden className="hud-edge"
        {...cue(at + 0.25, 0.55, { scaleY: 0.01, opacity: 0 }, { scaleY: [0.01, 1, 1], opacity: [0, 0.8, 0] })} />
      <motion.div aria-hidden className="hud-ruler" {...cue(at + 0.39, 0.46, { scaleX: 0 }, { scaleX: 1 })} />
      <motion.div className="hud-content" {...cue(at + 0.36, 0.35, { opacity: 0, y: 6 }, { opacity: 1, y: 0 })}>
        {children}
      </motion.div>
    </motion.section>
  );
}

export function Scan({ at, children }: { at: number; children: ReactNode }) {
  const cue = useCue();
  return (
    <>
      <motion.div className="absolute inset-0" {...cue(at, 0.93, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' })}>
        {children}
      </motion.div>
      {!useContext(Immediate) && <motion.div aria-hidden className="hud-scan"
        {...cue(at, 0.93, { left: '0%', opacity: 0 }, { left: '100%', opacity: [0, 1, 0.95, 0] })} />}
    </>
  );
}
