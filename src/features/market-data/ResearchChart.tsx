import { useEffect, useRef, type RefObject } from 'react';
import { AreaSeries, ColorType, LineSeries, TickMarkType, createChart, type IChartApi, type ISeriesApi, type Time, type UTCTimestamp } from 'lightweight-charts';
import { useThemeStore } from '@/shared/theme/themeStore';

export interface ResearchPoint {
  time: UTCTimestamp;
  value: number;
}

export function ResearchChart({
  points, average, compact, locale, zone, label, overlays, tone = 'ai', daily = false, suffix = '', height = 'default', bounds, screenshotRef,
}: {
  points: ResearchPoint[];
  average?: ResearchPoint[];
  compact?: boolean;
  locale: string;
  zone: 'local' | 'utc';
  label: string;
  overlays?: { points: ResearchPoint[]; tone: string }[];
  tone?: string;
  daily?: boolean;
  suffix?: string;
  height?: 'default' | 'short';
  bounds?: readonly [number, number];
  screenshotRef?: RefObject<(() => HTMLCanvasElement) | null>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<IChartApi | null>(null);
  const area = useRef<ISeriesApi<'Area'> | null>(null);
  const line = useRef<ISeriesApi<'Line'> | null>(null);
  const extraSeries = useRef<ISeriesApi<'Line'>[]>([]);
  const readColor = useRef<(key: string) => string>(() => 'transparent');
  const theme = useThemeStore((state) => state.tokens);

  useEffect(() => {
    if (!host.current) return;
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, fontSize: 10, attributionLogo: true },
      handleScale: false,
      handleScroll: false,
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 2, lockVisibleTimeRangeOnResize: true },
    });
    instance.current = chart;
    if (screenshotRef) screenshotRef.current = () => chart.takeScreenshot();
    area.current = chart.addSeries(AreaSeries, { lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    line.current = chart.addSeries(LineSeries, { lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    return () => {
      chart.remove();
      if (screenshotRef) screenshotRef.current = null;
      instance.current = null;
      area.current = null;
      line.current = null;
      extraSeries.current = [];
    };
  }, [screenshotRef]);

  useEffect(() => {
    if (!host.current || !instance.current) return;
    const style = getComputedStyle(host.current);
    const swatch = document.createElement('canvas');
    swatch.width = swatch.height = 1;
    const context = swatch.getContext('2d', { willReadFrequently: true });
    const color = (key: string, alpha = 1) => {
      const token = style.getPropertyValue(key).trim();
      if (!context) return token;
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = token;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };
    readColor.current = color;
    instance.current.applyOptions({
      layout: { textColor: color('--muted-foreground') },
      grid: { vertLines: { visible: false }, horzLines: { color: color('--border') } },
      rightPriceScale: { borderColor: color('--border'), scaleMargins: bounds ? { top: 0.025, bottom: 0.025 } : undefined },
      timeScale: { borderColor: color('--border') },
    });
    area.current?.applyOptions({
      lineColor: color(`--${tone}`),
      topColor: color(`--${tone}`, overlays ? 0 : 0.20),
      bottomColor: 'transparent',
    });
    line.current?.applyOptions({ color: color('--warning') });
  }, [theme, tone, overlays, bounds]);

  useEffect(() => {
    const tz = zone === 'utc' ? { timeZone: 'UTC' } : {};
    const timeFormat = new Intl.DateTimeFormat(locale, { ...tz, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const dateFormat = new Intl.DateTimeFormat(locale, { ...tz, month: 'short', day: 'numeric' });
    const clockFormat = new Intl.DateTimeFormat(locale, { ...tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3, notation: compact ? 'compact' : 'standard' });
    instance.current?.applyOptions({
      localization: {
        locale,
        timeFormatter: (time: Time) => typeof time === 'number' ? (daily ? dateFormat : timeFormat).format(time * 1000) : String(time),
        priceFormatter: (value: number) => numberFormat.format(value) + suffix,
      },
      timeScale: {
        timeVisible: !daily,
        tickMarkFormatter: (time: Time, type: TickMarkType) =>
          typeof time === 'number' ? (type <= TickMarkType.DayOfMonth ? dateFormat : clockFormat).format(time * 1000) : null,
      },
    });
  }, [compact, daily, locale, suffix, zone]);

  useEffect(() => {
    area.current?.applyOptions({
      autoscaleInfoProvider: bounds ? () => ({ priceRange: { minValue: bounds[0], maxValue: bounds[1] } }) : undefined,
    });
    area.current?.setData(points);
    line.current?.setData(average ?? []);
    if (points.length > 0) instance.current?.timeScale().fitContent();
  }, [points, average, bounds]);

  useEffect(() => {
    const chart = instance.current;
    if (!chart || !overlays?.length) return;
    extraSeries.current = overlays.map((overlay) => {
      const series = chart.addSeries(LineSeries, {
        color: readColor.current(`--${overlay.tone}`), lineWidth: 2, priceLineVisible: false, lastValueVisible: false,
      });
      series.setData(overlay.points);
      return series;
    });
    chart.timeScale().fitContent();
    return () => {
      if (instance.current === chart) extraSeries.current.forEach((series) => chart.removeSeries(series));
      extraSeries.current = [];
    };
  }, [overlays, theme]);

  return <div ref={host} role="img" aria-label={label} className={height === 'short' ? 'h-40 w-full' : 'h-64 w-full sm:h-72'} />;
}
