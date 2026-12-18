import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { MouseEventParams } from 'lightweight-charts';
import { X } from 'lucide-react';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';
import type { CandleBar } from '@/shared/binance/types';
import { cn } from '@/shared/lib/cn';
import { BinanceChart, type ChartStyle, type Surface } from './BinanceChart';
import { StudyPanes, type FlowRef } from './StudyPanes';
import { DrawingTools, type DrawingCommand } from './drawing';
import { GravityLayer } from './GravityLayer';
import { HeatLayer } from './heatLayer';
import { SniperLayer } from './SniperLayer';
import { heatIds, sniperIds, studies, isPane, type Study } from './studyCatalog';
import type { ChartColors } from './useTradingViewChart';
import { quotePrice } from './quotePrice';
type Plot = {
  symbol:string; interval:BinanceChartInterval; style:ChartStyle; colors:ChartColors; active:boolean;
};
type Main = Plot & {
  workspace:string; enabled:Study[]; bars:readonly CandleBar[]; replay:boolean; flowRef:FlowRef;
  command?:DrawingCommand; handled:(id:number)=>void; remove:(id:Study)=>void;
};

function Crosshair({surface,bars,symbol,interval,children}: {
  surface:Surface; bars:readonly CandleBar[]; symbol:string; interval:string;
  children?:(time?:number)=>ReactNode;
}) {
  const [time,set] = useState<number>();
  const {chart} = surface;
  useLayoutEffect(()=>{
    function move(e:MouseEventParams) {set(typeof e.time==='number'?e.time:undefined);}
    chart.subscribeCrosshairMove(move);
    return ()=>chart.unsubscribeCrosshairMove(move);
  },[chart]);
  const bar = (time && bars.find(b=>b.time===time)) || bars.at(-1);
  return <>
    {bar && <div className={cn('pointer-events-none absolute top-1.5 left-2 z-[2] flex max-w-[calc(100%-78px)] items-center gap-2 overflow-hidden rounded bg-card/85 px-1 py-0.5 text-[11px] whitespace-nowrap font-tabular',!children && 'hidden')}>
      <b>{symbol.replace('USDT','')} · {interval}</b>
      <span className={cn('flex items-center gap-2',bar.close>=bar.open?'text-buy':'text-sell')}>
        {(['开','高','低','收'] as const).map((label,i)=><span key={label} className={i<3?'hidden @[630px]:inline':''}><span className="mr-1 text-muted-foreground">{label}</span>{quotePrice(symbol,[bar.open,bar.high,bar.low,bar.close][i])}</span>)}
        {((bar.close/bar.open-1)*100).toFixed(2)}%
      </span>
    </div>}
    {children?.(time)}
  </>;
}

const heatDesc = '本地模型按 10 / 20 / 50 / 100 倍假设投影成交量，色阶为相对强度，不代表实际清算金额。悬停有强度的格子查看，按住 Shift 暂藏。';
export function MainPlot(props:Main) {
  const {symbol,interval,colors,style,active,enabled,bars,replay,flowRef,remove,workspace,command,handled} = props;
  const heat = useMemo(()=>heatIds.filter(id=>enabled.includes(id)),[enabled]);
  const sniper = useMemo(()=>sniperIds.filter(id=>enabled.includes(id)),[enabled]);
  const gravityOn = enabled.includes('gravityCloud');
  return <div className="absolute inset-0 left-9">
    <BinanceChart symbol={symbol} interval={interval} colors={colors} active={active} chartStyle={style}
      studio={{bars,replay,volume:enabled.includes('volume'),overlay:surface=><>
        <Crosshair surface={surface} bars={bars} symbol={symbol} interval={interval}>
          {time=><StudyPanes chart={surface.chart} symbol={symbol} interval={interval} colors={colors} bars={bars} enabled={enabled}
            remove={remove} flowRef={flowRef} time={time}/>}
        </Crosshair>
        <div className="pointer-events-none absolute top-7 left-2 z-[4] flex max-w-[calc(100%-80px)] gap-1 overflow-x-auto [scrollbar-width:none]">
          {enabled.filter(id=>!isPane(id)).map(id=><button key={id} title={id==='heat'?heatDesc:studies[id][1]}
            className="pointer-events-auto flex shrink-0 items-center gap-1 rounded bg-card/90 px-1 py-0.5 text-[10px] text-muted-foreground hover:bg-secondary hover:text-foreground"
            aria-label={'移除'+studies[id][0]} onClick={()=>remove(id)}>
            {id==='heat' && <span className="h-1.5 w-6 rounded-full bg-gradient-to-r from-ai/50 via-sell to-warning"/>}
            {id==='gravityCloud' && <span className="h-1.5 w-6 rounded-full bg-gradient-to-r from-ai via-foreground/35 to-warning"/>}
            {id==='sniperPools' && <span className="size-1.5 rounded-full bg-warning"/>}
            {id==='fvgZones' && <span className="size-1.5 rounded-full bg-sell"/>}
            {id==='sweepMarks' && <span className="size-1.5 rounded-full bg-buy"/>}
            {id==='sniperOrbit' && <span className="size-1.5 rounded-full bg-ai"/>}
            {id==='heat'?'清算热力 · 估算':id==='vpvr'?'VPVR · 估算':id==='depth'?'盘口 · 实时':id==='footprint'?'足迹 · 采样':studies[id][0]}<X size={10}/>
          </button>)}
        </div>
        {active && gravityOn && <GravityLayer {...surface} symbol={symbol} interval={interval} bars={bars}/>}
        {active && !!heat.length && <HeatLayer {...surface} symbol={symbol} interval={interval} enabled={heat} bars={bars} replay={replay}/>}
        {active && !!sniper.length && <SniperLayer {...surface} symbol={symbol} interval={interval} enabled={sniper} bars={bars} replay={replay}/>}
        {active && <DrawingTools {...surface} symbol={symbol} interval={interval} bars={bars} workspace={workspace}
          replay={replay} command={command} onHandled={handled}/>}
      </>}}/>
  </div>;
}

