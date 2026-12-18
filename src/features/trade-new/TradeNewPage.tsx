import { useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { ChevronsRight } from 'lucide-react';
import { Immediate } from './Sequence';
import './hud.css';
import { Terminal } from './Terminal';

type Stage = 'intro' | 'assemble' | 'instant';

// Draw paired rails out of the center line, then route the pulse to four docking points.
function Rails() {
  return (
    <svg className="hud-route" aria-hidden viewBox="0 0 1000 600" preserveAspectRatio="none" fill="none" stroke="currentColor">
      {[-1, 1].flatMap(x => [-1, 1].map(y => (
        <g key={x + ':' + y} transform={`translate(500 300) scale(${x} ${y})`}>
          <motion.path d="M206 0H273L308 35H401L438 72V174L469 205V255"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
            transition={{ delay: y === 1 ? 2.37 : 2.04, duration: 0.85, ease: 'easeInOut' }} />
          <motion.path d="M317 40H400L432 72V118" strokeWidth="2" opacity=".5"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
            transition={{ delay: 2.7, duration: 0.44 }} />
          <motion.g initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 3.03, duration: 0.36 }}>
            <path d="M462 255h14m-7 -7v14M422 265h-30" />
            <path d="M428 264h20" strokeDasharray="2 3" strokeWidth="4" />
          </motion.g>
          <motion.path d="M206 0H273L308 35H401L438 72V174L469 205V255" className="hud-pulse"
            initial={{ pathLength: 0.055, pathOffset: -0.1, opacity: 0 }}
            animate={{ pathOffset: 1.04, opacity: [0, 1, 1, 0] }}
            transition={{ delay: 3.13, duration: 0.91, ease: 'easeInOut' }} />
        </g>
      )))}
    </svg>
  );
}

function Startup({ onStage }: { onStage: (stage: Stage) => void }) {
  const present = useIsPresent();
  const playerHost = useRef<HTMLDivElement>(null);
  const progress = useMotionValue(0);
  const smoothProgress = useSpring(progress, { stiffness: 200, damping: 25 });
  useLayoutEffect(() => {
    if (!present) return;
    const host = playerHost.current;
    const template = document.querySelector<HTMLTemplateElement>('#trade-new-video');
    const player = host?.querySelector('video') ?? document.querySelector('#trade-new-start video')
      ?? template?.content.querySelector('video')?.cloneNode(true);
    const finish = () => onStage('assemble');
    if (!host || !(player instanceof HTMLVideoElement)) {
      finish();
      return;
    }
    // Reuse the preboot player on refresh and the adopted node on StrictMode remount.
    player.muted = true;
    if (player.parentNode !== host) host.append(player);
    if (player.ended || player.error) {
      finish();
      return;
    }
    let fallback: number;
    const sync = () => {
      window.clearTimeout(fallback);
      fallback = window.setTimeout(finish, 3500);
      if (player.duration) progress.set(player.currentTime / player.duration);
    };
    sync();
    player.addEventListener('timeupdate', sync);
    player.addEventListener('ended', finish);
    player.addEventListener('error', finish);
    // A browser may block autoplay, or the video request may stall.
    let disposed = false;
    if (player.paused) void player.play().catch(() => {
      if (!disposed) finish();
    });
    return () => {
      disposed = true;
      player.removeEventListener('ended', finish);
      player.removeEventListener('error', finish);
      player.removeEventListener('timeupdate', sync);
      window.clearTimeout(fallback);
    };
  }, [onStage, progress, present]);

  return (
    <motion.div className="hud-start" exit={{ opacity: 0, transition: { duration: 0.32 } }}>
      <motion.div ref={playerHost} className="absolute inset-0 grid place-items-center"
        exit={{ scaleY: 0.01, transition: { duration: 0.17 } }} />
      <Rails />
      <motion.div aria-hidden className="hud-optics"
        exit={{ scale: 1.2, transition: { duration: 0.36 } }}
        initial={{ opacity: 0, scale: 0.77 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.24, duration: 0.75 }}>
        <svg viewBox="-200 -200 400 400" fill="none" stroke="currentColor">
          {[178, 150, 136].map((r, i) => (
            <motion.circle key={r} r={r} strokeWidth={[1, 6, 1][i]} strokeDasharray={['2 12 2 12 2 82', '1 5', '28 5 3 5 90 83'][i]}
              opacity={[0.55, 0.48, 0.6][i]} initial={{ rotate: 0, scale: 1.3 }}
              animate={{ rotate: i === 1 ? -100 : 125, scale: 1 }} transition={{ duration: 3.9, ease: 'easeOut' }} />
          ))}
          <motion.circle r="161" opacity=".28" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.15 }} />
          <circle r="161" strokeWidth="2.4" strokeDasharray="43 210" />
          {[-1, 1].map(side => (
            <g key={side} transform={`scale(${side},1)`}>
              <path d="M130 0h58m-21 -5v10M120 0l6 -4v8z" />
              <path d="M0 125v44M-5 158h10" transform={`scale(1,${side})`} />
            </g>
          ))}
        </svg>
        <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 1.55, duration: 0.6 }} />
      </motion.div>
      <div className="hud-progress"><motion.div style={{ scaleX: smoothProgress }} /></div>
      <button disabled={!present} className="hud-skip" onClick={() => onStage('instant')}>跳过 <ChevronsRight size={15} /></button>
    </motion.div>
  );
}

export function TradeNewPage() {
  const reduceMotion = useReducedMotion();
  const [stage, setStage] = useState<Stage>(reduceMotion ? 'instant' : 'intro');
  useLayoutEffect(() => {
    if (reduceMotion) {
      document.querySelector('#trade-new-start video')?.remove();
      setStage('instant');
    }
  }, [reduceMotion]);

  return (
    <main aria-label="新版交易台" className="hud font-tabular">
      <AnimatePresence>
        {stage === 'intro' && <Startup key="intro" onStage={setStage} />}
      </AnimatePresence>
      {stage !== 'intro' && (
        <Immediate.Provider value={stage === 'instant'}>
          {stage === 'assemble' && (
            <motion.div aria-hidden className="hud-ignition" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.7 }}>
              <motion.div initial={{ scaleX: 0.01 }} animate={{ scaleX: 1 }} transition={{ duration: 0.38 }} />
              <motion.i initial={{ scale: 0.4 }} animate={{ scale: 2.2 }} transition={{ duration: 0.6 }} />
            </motion.div>
          )}
          <Terminal replay={reduceMotion ? undefined : () => setStage('intro')} />
        </Immediate.Provider>
      )}
    </main>
  );
}
