import { usePaperStore } from './paperStore';

function drop(ctx: AudioContext, start: number, pitch: number, volume: number) {
  // A short upward sweep with a faint, faster fading overtone.
  for (const [ratio, level, decay] of [[1, volume, 0.19], [2.35, volume * 0.16, 0.055]]) {
    const wave = ctx.createOscillator();
    const gain = ctx.createGain();
    const hz = pitch * ratio;
    wave.frequency.setValueAtTime(hz * 0.56, start);
    wave.frequency.exponentialRampToValueAtTime(hz, start + 0.035);
    wave.frequency.exponentialRampToValueAtTime(hz * 1.08, start + decay);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    wave.connect(gain).connect(ctx.destination);
    wave.start(start);
    wave.stop(start + decay);
  }
}

export function listenForTradeSounds() {
  if (!window.AudioContext) return;
  let ctx: AudioContext | undefined;
  function unlock() {
    try {
      ctx ??= new AudioContext();
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    } catch {
      // Audio can be unavailable in restricted browser contexts.
    }
  }

  let lastOpen = -1;
  let lastClose = -1;
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('click', unlock, true);
  window.addEventListener('keydown', unlock, true);
  const unsubscribe = usePaperStore.subscribe(({ tradeHistory }, previous) => {
    const fill = tradeHistory[0];
    if (!fill || fill.id === previous.tradeHistory[0]?.id || ctx?.state !== 'running') return;
    const opening = fill.action.startsWith('OPEN_');
    const now = ctx.currentTime;
    // Multiple positions can settle on one tick. Avoid stacking identical sounds.
    if (now - (opening ? lastOpen : lastClose) < 0.12) return;
    if (opening) lastOpen = now;
    else lastClose = now;
    drop(ctx, now, opening ? 740 : 830, 0.11);
    drop(ctx, now + 0.105, opening ? 1110 : 554, 0.085);
  });

  return () => {
    unsubscribe();
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('click', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    void ctx?.close().catch(() => {});
  };
}
