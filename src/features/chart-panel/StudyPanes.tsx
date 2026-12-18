import { useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { HistogramSeries, LineSeries, type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import { X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';
import type { CandleBar } from '@/shared/binance/types';
import type { ChartColors } from './useTradingViewChart';
import { calculate, type Curve } from './studyMath';
import { createFlow, type FlowLegend, type FlowId } from './flow';
import { flowIds, oscillators, studies, technical, type Study, type Technical } from './studyCatalog';

type Line = ISeriesApi<'Line'> | ISeriesApi<'Histogram'>;
type StudyLine = { series: Line; pane: number; curve:Curve };
export type FlowRef = MutableRefObject<ReturnType<typeof createFlow> | undefined>;
const format = new Intl.NumberFormat('en-US',{maximumSignificantDigits:5,notation:'compact'});

function createTechnical(chart:IChartApi, selection:Technical[], colors:ChartColors) {
  let pane = 0;
  const guides:IPriceLine[] = [];
  const groups = selection.map(id=>{
    const index = oscillators.includes(id) ? ++pane : 0;
    const lines = calculate(id,[]).map((curve):StudyLine=>{
      const common = {
        color:colors[curve.color], priceLineVisible:false, lastValueVisible:false,
        priceFormat: { type:'price' as const, precision: 4, minMove:0.0001 },
      };
      const series:Line = curve.histogram ? chart.addSeries(HistogramSeries, common,index)
        : chart.addSeries(LineSeries,{...common,lineWidth:1,crosshairMarkerVisible:false},index);
      if (index) series.priceScale().applyOptions({scaleMargins:{top:0.27,bottom:0.08}});
      if (id==='rsi') for(const price of [30,70]) {
        guides.push(series.createPriceLine({price,color:colors.text+'90',axisLabelVisible:false,lineStyle:2,lineWidth:1}));
      }
      return { series, pane:index, curve };
    });
    return {id,lines,pane:index};
  });
  return {
    groups,
    count:pane,
    recolor(next:ChartColors) {
      colors = next;
      for (const {lines} of groups) for (const {series,curve} of lines) {
        series.applyOptions({color:colors[curve.color]});
      }
      for (const guide of guides) guide.applyOptions({color:colors.text+'90'});
    },
    update(bars:readonly CandleBar[]) {
      for (const {id,lines} of groups) {
        const data = calculate(id,bars);
        lines.forEach((line,i)=>{
          const curve = line.curve = data[i];
          line.series.setData(curve.values.flatMap((value,j)=>Number.isFinite(value) ? [{
            time:bars[j].time as UTCTimestamp,value,
            ...(curve.histogram ? {color:(value>=0?colors.buy:colors.sell)+'bb'} : {}),
          }] : []));
        });
      }
    },
    dispose() {
      for (const {lines} of groups.slice().reverse()) for (const line of lines) chart.removeSeries(line.series);
    },
  };
}

function usePaneOffsets(chart:IChartApi, signature:string) {
  const [offsets,set] = useState<number[]>([]);
  useLayoutEffect(()=>{
    const root = chart.chartElement();
    const observe = new ResizeObserver(measure);
    function measure() {
      const top = root.getBoundingClientRect().top;
      const positions = chart.panes().map(p=>{
        const node = p.getHTMLElement();
        if (!node) return 0;
        observe.observe(node);
        return node.getBoundingClientRect().top-top;
      });
      set(old=>old.join()===positions.join()?old:positions);
    }
    observe.observe(root);
    const frame = requestAnimationFrame(measure);
    return ()=>{cancelAnimationFrame(frame);observe.disconnect();};
  },[chart,signature]);
  return offsets;
}

export function StudyPanes({ chart, symbol, interval, bars, enabled, colors, time, remove, flowRef }: {
  chart:IChartApi; symbol:string; interval:BinanceChartInterval; bars:readonly CandleBar[]; enabled:Study[];
  colors:ChartColors; time?:number; remove:(id:Study)=>void; flowRef:FlowRef;
}) {
  const [legends, setLegends] = useState<FlowLegend[]>([]);
  const [technicalLegends,update] = useState<{id:Technical;pane:number;curves:Curve[]}[]>([]);
  const tech = useRef<ReturnType<typeof createTechnical> | undefined>(undefined);
  const key = enabled.filter(id=>technical.includes(id as Technical)||flowIds.includes(id as FlowId)).join(',');
  const selection = useMemo(()=>key.split(',') as Study[],[key]);
  const latest = useRef(colors);
  const offsets = usePaneOffsets(chart,key);
  useLayoutEffect(()=>{
    latest.current = colors;
    tech.current?.recolor(colors);
    flowRef.current?.recolor(colors);
  },[colors,flowRef]);

  useLayoutEffect(()=>{
    const lines = createTechnical(chart,technical.filter(id=>selection.includes(id)),latest.current);
    tech.current = lines;
    const flow = createFlow(chart,symbol,interval,flowIds.filter(id=>selection.includes(id)),lines.count+1,setLegends,latest.current);
    flowRef.current = flow;
    const panes = chart.panes();
    panes.forEach((p,i)=>p.setStretchFactor(i===0?Math.max(2.6,panes.length-1):1));
    return ()=>{
      flow.dispose();
      lines.dispose();
      flowRef.current=undefined;
      tech.current=undefined;
    };
  },[chart,symbol,interval,selection,flowRef]);
  useLayoutEffect(()=>{
    tech.current?.update(bars);
    update(tech.current?.groups.map(({id,pane,lines})=>({id,pane,curves:lines.map(l=>l.curve)}))??[]);
    flowRef.current?.update(bars);
  },[bars,selection,flowRef,colors]);
  useLayoutEffect(()=>{flowRef.current?.hover(time);},[time,flowRef,selection]);
  const index = time ? bars.findIndex(b=>b.time===time) : bars.length-1;
  const readouts = technicalLegends.map(({id,pane,curves})=>({
    id,pane,label:id.toUpperCase(),note:studies[id][1],
    value:curves.map(c=>c.name+' '+(Number.isFinite(c.values[index])?format.format(c.values[index]):'—')).join('  '),
  }));
  const overlays = readouts.filter(info=>info.pane===0);
  return <>
    {overlays.length>0 && <div className="pointer-events-none absolute top-12 left-2 z-[2] flex max-w-[80%] flex-wrap gap-1">
      {overlays.map(({id,value})=><span key={id} className="rounded bg-card/85 px-1 text-[10px] text-muted-foreground font-tabular">{value}</span>)}
    </div>}
    {[...readouts,...legends].filter(l=>l.pane && enabled.includes(l.id) && offsets[l.pane]>0).map(l=>
      <div key={l.id} style={{top:offsets[l.pane]+3}}
        className="pointer-events-none absolute right-20 left-2 z-[3] flex items-center gap-1.5 text-[11px] font-tabular">
        <span className="pointer-events-auto flex min-w-0 items-center gap-1.5 rounded bg-card/90 px-1 py-0.5" title={l.note}>
          <b className="shrink-0 font-medium text-foreground">{l.label}</b>
          <span className={cn('truncate text-muted-foreground',l.value==='—'&&'opacity-75')}>{l.value}</span>
          {l.note && <span className={cn('truncate text-[10px] text-muted-foreground',l.value!=='—' && 'hidden @[690px]:block')}>{l.note}</span>}
        </span>
        <button className="pointer-events-auto rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={'移除'+l.label} onClick={()=>remove(l.id)}><X size={12}/></button>
      </div>)}
  </>;
}
