import type { ReactNode } from 'react';
import type { Shape } from './drawingModel';

type ToolName = Shape | 'select' | 'levels' | 'magnet' | 'visible' | 'hidden' | 'undo' | 'redo' | 'layers';

function pin(x:number, y:number, r=2) {
  return <circle cx={x} cy={y} r={r} fill="var(--card)"/>;
}

// A common 24-unit grid and hollow control points distinguish bounded and extending tools.
const paths: Record<ToolName, ReactNode> = {
  select: <>
    <path d="M4.25 3.5 20 11.1l-7.3 1.75-2.3 7.65z" fill="currentColor" fillOpacity=".13"/>
    <path d="m12.7 12.85 6.75 7.05"/>
  </>,
  levels: <>
    <path d="M3 6h9M3 19h18M4 15.5l4-5 4.3 4 3.4-3.2"/>
    <path d="M18.5 2.5c-.4 3-1.3 4-4.2 4.5 2.9.4 3.8 1.4 4.2 4.5.5-3.1 1.4-4.1 4.2-4.5-2.8-.5-3.7-1.5-4.2-4.5Z" fill="currentColor" strokeWidth="1.1"/>
  </>,
  segment: <>
    <path d="M4.5 18.5 19.5 5.5"/>
    {pin(4.5,18.5)}{pin(19.5,5.5)}
  </>,
  horizontal: <>
    <path d="M2 12h20"/>
    {pin(12,12,2.25)}
  </>,
  vertical: <>
    <path d="M12 2v20"/>
    {pin(12,12,2.25)}
  </>,
  ray: <>
    <path d="M4.5 18.5 21.5 5M15 5h6.5v6.5"/>
    {pin(4.5,18.5)}
  </>,
  infinite: <>
    <path d="M2 19.5 22 4.5"/>
    {pin(7,15.75,1.8)}{pin(17,8.25,1.8)}
  </>,
  channel: <>
    <path d="M3.5 12.5 20.5 3v8.5L3.5 21Z" stroke="none" fill="currentColor" opacity=".1"/>
    <path d="M3.5 12.5 20.5 3M3.5 21l17-9.5"/>
    <path d="M4 16.5 20 7.5" strokeDasharray="2 3" strokeWidth="1.3"/>
  </>,
  fib: <>
    <path d="M5 4h16M3 9h18M3 12.5h18M3 16h18M3 21h16" strokeWidth="1.45"/>
    <path d="M5 4 19 21" strokeDasharray="1.5 2.5" opacity=".65" strokeWidth="1.3"/>
    {pin(4.5,4,1.6)}{pin(19.5,21,1.6)}
  </>,
  fibExt: <>
    <path d="M3 18 8.5 7 13 13" strokeWidth="1.5"/>
    <path d="M12 5h9M12 10h9M12 15h9M12 20h9" strokeWidth="1.35" strokeDasharray="2 1.5"/>
    {pin(3,18,1.5)}{pin(8.5,7,1.5)}{pin(13,13,1.5)}
  </>,
  longPos: <>
    <rect x="4" y="4" width="16" height="9" rx="1" fill="currentColor" fillOpacity=".22" stroke="currentColor" strokeWidth="1.4"/>
    <rect x="4" y="13" width="16" height="7" rx="1" fill="currentColor" fillOpacity=".05" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5"/>
    <path d="M3 13h18" strokeWidth="1.8"/>
  </>,
  shortPos: <>
    <rect x="4" y="4" width="16" height="7" rx="1" fill="currentColor" fillOpacity=".05" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5"/>
    <rect x="4" y="11" width="16" height="9" rx="1" fill="currentColor" fillOpacity=".22" stroke="currentColor" strokeWidth="1.4"/>
    <path d="M3 11h18" strokeWidth="1.8"/>
  </>,
  avwap: <>
    <path d="M4 18C8 15 11 11 14 10c3-1 5-3.5 7-5.5" strokeWidth="1.8"/>
    <circle cx="4" cy="18" r="2.4" fill="var(--card)"/>
    <path d="M4 20.5V22" strokeWidth="1.3" opacity=".6"/>
  </>,
  zone: <>
    <rect x="4" y="7" width="17" height="10" rx="1" fill="currentColor" fillOpacity=".16" stroke="none"/>
    <path d="M4 7h17M4 17h17" strokeDasharray="2.5 2"/>
    <path d="M4 7v10"/>
    {pin(4,7,1.6)}{pin(4,17,1.6)}
  </>,
  rangeStats: <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" fill="currentColor" fillOpacity=".1"/>
    <path d="M6.5 14.5 17.5 8.5M14 8.5h3.5V12"/>
    <path d="M6.5 17h11" strokeDasharray="1.5 2" strokeWidth="1.3"/>
  </>,
  box: <>
    <rect x="4" y="5" width="16" height="14" rx="1" fill="currentColor" fillOpacity=".08"/>
    <path d="M2 3h4v4H2zM18 17h4v4h-4z" fill="var(--card)"/>
  </>,
  ellipse: <>
    <ellipse cx="12" cy="12" rx="9" ry="7" fill="currentColor" fillOpacity=".08"/>
    {pin(12,5,1.8)}{pin(12,19,1.8)}
  </>,
  arrow: <path d="m3 16 9-9-2.5-2.5L21 3l-1.5 11.5L17 12l-9 9Z" fill="currentColor" fillOpacity=".12"/>,
  measure: <>
    <path d="M2 16 16 2l6 6L8 22z" />
    <path d="m6 12 2.4 2.4m.9-5.7 1.5 1.5m1.8-4.8L15 7.8"/>
  </>,
  text: <path d="M4.5 8V4.5h15V8M12 5v14.5m-4 0h8" strokeWidth="1.9"/>,
  brush: <>
    <path d="M8 14C10 10 17.5 3.6 20 3c2.7.8-4.6 10-9.5 13.6m-2.1-3.1 3.1 3.1"/>
    <path d="M7.5 13.8C3.2 14.6 6 18 2.8 20.4c4.7.5 8-.7 8-3.6Z" fill="currentColor" fillOpacity=".18"/>
  </>,
  magnet: <>
    <path d="M4.5 4h5v9a2.5 2.5 0 0 0 5 0V4h5v9a7.5 7.5 0 0 1-15 0Z"/>
    <path d="M4.5 8h5m5 0h5"/>
  </>,
  visible: <>
    <path d="M2 12q10-14 20 0-10 14-20 0Z"/>
    <circle cx="12" cy="12" r="3"/>
  </>,
  hidden: <path d="M3 3l18 18M9 5.8C13 4.4 18 5.9 22 12l-3 3.3M6 7A22 22 0 0 0 2 12c4.5 6.7 9.6 8.1 14.2 5.8M9 11a3 3 0 0 0 4 4"/>,
  undo: <path d="m8.5 4-5 5 5 5M4 9h11a5.5 5.5 0 0 1 0 11h-3"/>,
  redo: <path d="m15.5 4 5 5-5 5M20 9H9a5.5 5.5 0 0 0 0 11h3"/>,
  layers: <>
    <path d="m12 3 10 5-10 5L2 8Z" fill="currentColor" fillOpacity=".12"/>
    <path d="m2 12 10 5 10-5M2 16l10 5 10-5"/>
  </>,
};

export function DrawingIcon({name,className}: {name:ToolName; className?:string}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" className={className}
    stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round">
    {paths[name]}
  </svg>;
}
