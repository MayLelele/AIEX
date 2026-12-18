import type { SymbolCode } from '@/shared/binance/types';
import { useLocaleStore } from '@/shared/i18n/localeStore';
import { translate } from '@/shared/i18n/translate';
import type { OrderSide } from '@/shared/paper-engine/paperStore';

export interface TrendPoint {
  t: number;
  p: number;
}

export interface ReplayMilestone {
  progress: number;
  label: string;
  sub: string;
  tone: 'buy' | 'sell' | 'ai';
  price: number;
  averageEntry: number;
  openSize: number;
  settledPnl: number;
}

export interface ReplayDetails {
  symbol: SymbolCode;
  side: OrderSide;
  leverage?: number;
  entryPrice: number;
  endPrice: number;
  realizedPnl: number;
  hasRecordedSettlement: boolean;
  durationText: string;
  triggerText: string;
  milestones: ReplayMilestone[];
}

export interface ReplayScene extends ReplayDetails {
  points: TrendPoint[];
  fromMarket: boolean;
}

export const CANVAS_W = 960;
export const CANVAS_H = 540;
export const REPLAY_DURATION_MS = 10000;
export const REPLAY_TRACE_END = 0.9;
export const EXPORT_WIDTH = 1920;

export function createReplayRenderer(canvas: HTMLCanvasElement, scene: ReplayScene) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const style = getComputedStyle(document.documentElement);
  const palette = {
    background: style.getPropertyValue('--background').trim(),
    card: style.getPropertyValue('--card').trim(),
    foreground: style.getPropertyValue('--foreground').trim(),
    muted: style.getPropertyValue('--muted-foreground').trim(),
    buy: style.getPropertyValue('--buy').trim(),
    sell: style.getPropertyValue('--sell').trim(),
    ai: style.getPropertyValue('--ai').trim(),
  };

  const { points, entryPrice, endPrice, symbol, side, realizedPnl, milestones } = scene;
  const prices = [...points.map((point) => point.p), ...milestones.map((event) => event.price), entryPrice, endPrice];
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const padding = Math.max((max - min) * 0.18, entryPrice * 0.0008);
  const low = min - padding;
  const high = max + padding;

  const left = 86;
  const right = CANVAS_W - 36;
  const top = 117;
  const bottom = CANVAS_H - 89;
  const chartWidth = right - left;
  const chartHeight = bottom - top;
  const xOf = (progress: number) => left + progress * chartWidth;
  const yOf = (price: number) => bottom - ((price - low) / Math.max(1e-9, high - low)) * chartHeight;

  const precision = symbol === 'SOLUSDT' ? 3 : symbol === 'BTCUSDT' ? 1 : 2;
  const priceFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision });
  const clockFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const sans = '-apple-system, BlinkMacSystemFont, sans-serif';
  const mono = 'ui-monospace, monospace';
  const directionLabel = side === 'LONG' ? '做多' : '做空';
  const source = scene.fromMarket ? 'Binance 走势' : '成交价之间的估算走势';
  const direction = side === 'LONG' ? 1 : -1;

  const grid = new Path2D();
  const axis = Array.from({ length: 5 }, (_, i) => {
    const y = top + (i / 4) * chartHeight;
    grid.moveTo(left, y);
    grid.lineTo(right, y);
    return { y, label: priceFormat.format(high - ((high - low) * i) / 4) };
  });
  const trend = new Path2D();
  trend.moveTo(left, yOf(points[0].p));
  for (let i = 1; i < points.length; i++) {
    trend.lineTo(xOf(i / (points.length - 1)), yOf(points[i].p));
  }
  const area = new Path2D(trend);
  area.lineTo(right, bottom);
  area.lineTo(left, bottom);
  area.closePath();

  const annotations = milestones.map((event) => {
    const x = xOf(event.progress);
    const y = yOf(event.price);
    return { ...event, x, y };
  });

  const backdrop = document.createElement('canvas');
  const background = backdrop.getContext('2d', { alpha: false });
  if (!background) return null;

  const fills = new Map([palette.buy, palette.sell].map((color) => {
    const fill = ctx.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, `color-mix(in srgb, ${color} 24%, transparent)`);
    fill.addColorStop(1, `color-mix(in srgb, ${color} 2%, transparent)`);
    return [color, fill] as const;
  }));

  let backdropReady = false;
  const drawBackdrop = () => {
    backdropReady = true;
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    background.setTransform(canvas.width / CANVAS_W, 0, 0, canvas.height / CANVAS_H, 0, 0);
    const layer = background;
    layer.fillStyle = palette.background;
    layer.fillRect(0, 0, CANVAS_W, CANVAS_H);
    layer.fillStyle = palette.card;
    layer.fillRect(left, top, chartWidth, chartHeight);
    layer.textAlign = 'right';
    layer.font = `12px ${mono}`;
    layer.fillStyle = palette.muted;
    for (const tick of axis) layer.fillText(tick.label, left - 10, tick.y + 4, left - 14);
    layer.globalAlpha = 0.2;
    layer.strokeStyle = palette.muted;
    layer.stroke(grid);
    layer.stroke(trend);
    layer.globalAlpha = 1;
    layer.textAlign = 'center';
    for (let tick = 0; tick <= 4; tick++) {
      const index = Math.round((points.length - 1) * tick / 4);
      layer.fillText(clockFormat.format(points[index].t), xOf(tick / 4), bottom + 21);
    }
  };

  let locale = useLocaleStore.getState().locale;
  const localizedLabels = () => ({
    title: `${symbol} · ${translate(directionLabel, locale)}${scene.leverage ? ` ${scene.leverage}×` : ''}`,
    source: translate(source, locale),
    trigger: translate(scene.triggerText, locale),
    current: translate('当前', locale),
    average: translate('开仓均价', locale),
    result: translate('回放盈亏（估算）', locale),
    settlement: translate('已实现盈亏', locale),
    annotations: annotations.map((event) => ({
      ...event,
      label: translate(event.label, locale),
      sub: translate(event.sub, locale),
    })),
  });
  let labels = localizedLabels();

  return (elapsedMs: number) => {
    const currentLocale = useLocaleStore.getState().locale;
    if (currentLocale !== locale) {
      locale = currentLocale;
      labels = localizedLabels();
    }

    const progress = Math.max(0, Math.min(1, elapsedMs / REPLAY_DURATION_MS));
    const lineProgress = Math.min(1, progress / REPLAY_TRACE_END);
    const index = lineProgress * (points.length - 1);
    const previous = points[Math.floor(index)];
    const next = points[Math.ceil(index)];
    const fraction = index % 1;
    const price = previous.p + (next.p - previous.p) * fraction;
    const time = previous.t + (next.t - previous.t) * fraction;
    let active = labels.annotations[0];
    for (const event of labels.annotations) {
      if (lineProgress < event.progress) break;
      active = event;
    }
    const pnl = lineProgress === 1 ? realizedPnl : active.settledPnl + (price - active.averageEntry) * active.openSize * direction;
    const accent = pnl >= 0 ? palette.buy : palette.sell;
    const x = xOf(lineProgress);
    const y = yOf(price);

    if (backdrop.width !== canvas.width || backdrop.height !== canvas.height || !backdropReady) drawBackdrop();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(backdrop, 0, 0);
    ctx.setTransform(canvas.width / CANVAS_W, 0, 0, canvas.height / CANVAS_H, 0, 0);

    ctx.save();
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = palette.ai;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(left, yOf(active.averageEntry));
    ctx.lineTo(right, yOf(active.averageEntry));
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 2, top, x - left + 2, chartHeight + 2);
    ctx.clip();
    ctx.fillStyle = fills.get(accent) ?? accent;
    ctx.fill(area);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke(trend);
    ctx.restore();

    for (const event of labels.annotations) {
      if (lineProgress < event.progress) continue;
      const color = palette[event.tone];
      ctx.beginPath();
      ctx.arc(event.x, event.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }

    ctx.save();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 8 + (elapsedMs % 1000) / 125, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = palette.foreground;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = palette.foreground;
    ctx.font = `700 24px ${sans}`;
    ctx.fillText(labels.title, left, 45);
    ctx.fillStyle = palette.muted;
    ctx.font = `14px ${sans}`;
    ctx.fillText(labels.trigger, left, 72, 420);
    ctx.fillText(`${labels.average} ${priceFormat.format(active.averageEntry)}`, left, 95, 420);
    ctx.textAlign = 'right';
    ctx.fillText(lineProgress === 1 && scene.hasRecordedSettlement ? labels.settlement : labels.result, right, 24);

    ctx.textAlign = 'right';
    ctx.fillStyle = accent;
    ctx.font = `700 32px ${mono}`;
    ctx.fillText(`${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)} USDT`, right, 57, 340);
    ctx.fillStyle = palette.foreground;
    ctx.font = `13px ${mono}`;
    ctx.fillText(`${labels.current} ${priceFormat.format(price)} USDT · ${clockFormat.format(time)}`, right, 81, 360);
    ctx.textAlign = 'left';

    ctx.fillStyle = palette.card;
    ctx.fillRect(left, CANVAS_H - 54, chartWidth, 42);
    ctx.fillStyle = palette[active.tone];
    ctx.fillRect(left, CANVAS_H - 54, 3, 42);
    ctx.font = `600 14px ${sans}`;
    ctx.fillText(active.label, left + 14, CANVAS_H - 29, 240);
    ctx.fillStyle = palette.foreground;
    ctx.font = `13px ${mono}`;
    ctx.fillText(active.sub, left + 266, CANVAS_H - 29, 255);
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.muted;
    ctx.fillText(labels.source, right - 12, CANVAS_H - 29, 240);
    ctx.textAlign = 'left';
  };
}

export function playReplay(draw: (elapsed: number) => void, onFinished?: () => void, offset = 0) {
  let frameId = 0;
  let startAt: number | undefined;

  const render = (now: number) => {
    startAt ??= now;
    const elapsed = Math.min(REPLAY_DURATION_MS, offset + now - startAt);
    draw(elapsed);
    if (elapsed < REPLAY_DURATION_MS) frameId = requestAnimationFrame(render);
    else onFinished?.();
  };

  draw(offset);
  frameId = requestAnimationFrame(render);
  return () => cancelAnimationFrame(frameId);
}

export function recordReplayVideo(scene: ReplayScene, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_WIDTH;
    canvas.height = (EXPORT_WIDTH * CANVAS_H) / CANVAS_W;
    const draw = createReplayRenderer(canvas, scene);
    if (!draw || typeof MediaRecorder === 'undefined' || !canvas.captureStream || !MediaRecorder.isTypeSupported('video/webm')) {
      reject(new Error('当前浏览器不支持导出 WebM 视频'));
      return;
    }

    draw(0);
    const stream = canvas.captureStream(60);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    let stopPlayback: (() => void) | undefined;

    function release() {
      stopPlayback?.();
      for (const track of stream.getTracks()) track.stop();
      signal.removeEventListener('abort', cancel);
    }

    function cancel() {
      if (recorder?.state === 'recording') recorder.stop();
      release();
      reject(signal.reason);
    }

    try {
      signal.throwIfAborted();
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recorder.onstop = () => {
        release();
        if (signal.aborted) return;
        if (chunks.length === 0) reject(new Error('未录制到视频画面，请重试'));
        else resolve(new Blob(chunks, { type: mimeType }));
      };
      recorder.onerror = () => {
        release();
        reject(new Error('视频录制失败，请重试'));
      };
      signal.addEventListener('abort', cancel, { once: true });
      recorder.start();
      stopPlayback = playReplay(draw, () => {
        if (recorder.state === 'recording') recorder.stop();
      });
    } catch (error) {
      release();
      reject(error);
    }
  });
}
