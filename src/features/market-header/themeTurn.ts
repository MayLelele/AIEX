import { sweepFrom, sweepPage } from '@/components/liquid-glass/glass-sweep';

// Timing and dark palette from the Liquid Glass demo's theme switch.
const TURN = {
  // The band of that demo, not the wave the kit's other turns cross the screen with.
  look: 'band' as const,
  gather: 620,
  hold: 1,
  strike: 1,
  snap: 440,
  release: 220,
  run: 2700,
  tight: 28,
  curve: 0.12,
  alpha: 1.1,
  brightness: 1.15,
  dim: 1.15,
  swell: 0.15,
  tones: 0,
  soft: 1.2,
  dusk: 0.09,
}
const palette = { a: [0.6845, 0.4668, 0.5485], b: [0.3523, 0.3275, 0.4449], c: [0.5, 0.5, 0.5], d: [0.8777, 0.2144, 0.525] };

export function turnTheme(control: Element, change: () => void) {
  const { at, keep, above } = sweepFrom(control, 'center');
  return sweepPage({
    at, keep, above, from: 'top', colors: null,
    tune: { ...TURN, palette }, work: Promise.resolve(), change,
  });
}
