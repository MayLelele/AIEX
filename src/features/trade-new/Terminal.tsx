import { type CSSProperties, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minimize, RotateCcw, Signal } from 'lucide-react';
import { motion } from 'motion/react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { Charts } from './Charts';
import { Flow, Momentum } from './Instruments';
import { aggregate, indicators, timeLabel } from './hudData';
import { Frame, Immediate, useCue } from './Sequence';
import { useNewsStore } from '@/shared/news-feed/newsStore';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { HudCommands } from './HudCommands';
import { Account, type Draft } from './HudAccount';
import { HudNews } from './HudNews';
import { LayoutMenu } from './LayoutMenu';
import type { HudIntent } from './hudIntent';
import { assign, defaultLayout, labels, layoutKey, readLayout, resolveView, slots, type Layout, type Mode } from './hudLayout';
import reference from './reference.json';
import './workspace.css';

const logo = new URL('./toobit.svg', import.meta.url).href;

function Header({ replay, sample, time, children }: { replay?: () => void; sample: boolean; time: number; children: ReactNode }) {
  const header = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(Boolean(document.fullscreenElement));
  const status = useMarketStore(s => s.status);
  const cue = useCue();
  useEffect(() => {
    const sync = () => setExpanded(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  function expand() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void header.current?.closest('main')?.requestFullscreen();
  }
  const live = !sample && status === 'binance-live';
  return (
    <motion.header ref={header} {...cue(0.08, 0.46, { opacity: 0, y: -22 }, { opacity: 1, y: 0 })}>
      <div className="hud-brand"><img src={logo} alt=""/>Toobit <em>AI</em></div>
      {children}
      <div className="hud-rail" aria-hidden>
        <motion.svg viewBox="0 0 500 32" preserveAspectRatio="none" fill="none" stroke="currentColor">
          <motion.path d="M0 8H120L136 24H364L380 8H500M0 13H116L132 29H368L384 13H500"
            {...cue(0.17, 0.85, { pathLength: 0 }, { pathLength: 1 })}/>
        </motion.svg>
        <i/><i/><i/>
      </div>
      <div className="hud-status" data-live={live}>
        <Signal size={16}/>{sample ? '历史样本' : live ? '实时行情' : '连接中'}
        <span>{new Date(time*1000).toISOString().slice(0, 10)}　{timeLabel(time)} UTC</span>
      </div>
      {replay && <button onClick={replay} aria-label="重播动效" title="重播动效"><RotateCcw size={15}/></button>}
      {document.fullscreenEnabled && <button aria-label={expanded ? '退出全屏' : '全屏'} title={expanded ? '退出全屏' : '全屏'}
        onClick={expand}>{expanded ? <Minimize size={16}/> : <Maximize size={16}/>}</button>}
    </motion.header>
  );
}

export function Terminal({ replay }: { replay?: () => void }) {
  const symbol = useMarketStore(s => s.activeSymbol);
  const candles = useMarketStore(s => s.candles);
  const [minutes, setMinutes] = useState(1);
  // Only the HUD can read the archived fallback. Never publish it to the live feed or matching engine.
  const sample = candles.length < 100 && Object.hasOwn(reference, symbol);
  const source = sample ? reference[symbol as keyof typeof reference] : candles;
  const all = useMemo(() => aggregate(source, minutes), [source, minutes]);
  const signals = useMemo(() => indicators(all), [all]);
  const asset = symbol.slice(0, -4);
  const [layout, setLayout] = useState(readLayout);
  const [mode, setMode] = useState<Mode>('trade');
  const [query, setQuery] = useState('');
  const [draft, review] = useState<Draft | null>(null);
  const [interactive, setInteractive] = useState(false);
  const instant = useContext(Immediate);
  const trading = usePaperStore(s => s.positions.length > 0 || s.openOrders.length > 0);
  const { full, news, visible } = resolveView(mode, layout, trading || !!draft);
  const { top, bottom, foot } = visible;
  const sidebar = full || top !== 'off' || bottom !== 'off';

  useEffect(() => {
    if (!news) return;
    const refresh = () => { if (!document.hidden) void useNewsStore.getState().fetchRealNews(); };
    refresh();
    const timer = window.setInterval(refresh, 10_000);
    document.addEventListener('visibilitychange',refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  }, [news]);

  function change(mode: Mode, topic = '') {
    setInteractive(true);
    setMode(mode);
    setQuery(topic);
  }
  function save(next: Layout) {
    change('trade');
    setLayout(next);
    try { localStorage.setItem(layoutKey, JSON.stringify(next)); } catch { /* keep in memory */ }
  }
  function apply(intent: HudIntent): string {
    switch (intent.type) {
      case 'news':
        change(intent.mode === 'auto' && draft ? 'compact' : intent.mode, intent.query);
        if (news && !intent.summarize) void useNewsStore.getState().fetchRealNews();
        if (intent.mode === 'auto' && trading) return '有持仓或挂单，快讯已放到侧栏';
        return intent.mode === 'compact' ? '已在侧栏打开快讯' : '已切换到资讯视图';
      case 'positions':
        change('positions');
        return '已显示模拟持仓与挂单';
      case 'reset':
        save(defaultLayout);
        return '已恢复默认布局';
      case 'module': {
        const id = intent.module;
        const slot = slots.find(key => layout[key] === id);
        const target = slot ?? (id === 'positions' || id === 'signal' ? 'foot' : id === 'flow' ? 'bottom' : 'top');
        if (intent.visible || slot) save(assign(layout, target, intent.visible ? id : 'off'));
        else change('trade');
        return (intent.visible ? '已显示' : '已收起') + labels[id];
      }
      case 'chart':
        if (intent.symbol && symbol !== intent.symbol) useMarketStore.getState().setActiveSymbol(intent.symbol);
        if (intent.minutes) setMinutes(intent.minutes);
        if (full) change('trade');
        return `已显示 ${intent.symbol ?? symbol} · ${intent.minutes ?? minutes}m`;
      case 'trade':
        change('trade');
        return '已回到交易布局';
      case 'clarify': return intent.message;
      default: return '';
    }
  }
  const main = full ? 'news' : 'market';
  const upper = full ? 'market' : top === 'off' ? bottom : top;
  const lower = bottom === 'off' ? upper : bottom;
  const base = foot === 'off' ? main : foot;
  const row = (a: string, b: string) => '"' + (!sidebar ? a : visible.left ? b + ' ' + a : a + ' ' + b) + '"';
  const style = {
    '--hw-size': visible.width + '%',
    '--hw-areas': [row(main, upper), row(main, lower), row(base, lower)].join(' '),
  } as CSSProperties;
  const view = full ? 'full' : mode === 'positions' ? 'positions' : news && mode !== 'trade' ? 'compact' : 'trade';
  return (
    <div className="hud-console">
      <Header replay={replay} sample={sample} time={source[source.length-1].time}>
        <div className="hw-tabs" role="group" aria-label="工作区">
          <button aria-pressed={view === 'trade'} onClick={() => change('trade')}>交易</button>
          <button aria-pressed={view === 'full'} onClick={() => change('full',query)}>资讯</button>
          <button aria-pressed={view === 'compact'} onClick={() => change('compact',query)}>侧栏快讯</button>
          <button aria-pressed={view === 'positions'} onClick={() => change('positions')}>持仓{trading && <i/>}</button>
        </div>
        <LayoutMenu layout={layout} save={save}/>
      </Header>
      <div className="hud-layout" style={style} data-left={visible.left} data-sidebar={sidebar}
        data-full={full} data-foot={foot}>
        <Immediate.Provider value={instant || interactive}>
          <Charts showSignal={foot === 'signal'} sample={sample} all={all} signals={signals} minutes={minutes} setMinutes={setMinutes} asset={asset} />
          {[top,bottom].includes('momentum') && <Momentum value={signals.rsi.at(-1) ?? 50} minutes={minutes} />}
          {[top,bottom].includes('flow') && <Flow bars={source} sample={sample} asset={asset} />}
          {[top,bottom,foot].includes('positions') && <Account review={review} />}
          {news && <Frame name="news" at={0.54}><HudNews compact={!full} query={query}/></Frame>}
        </Immediate.Provider>
      </div>
      <HudCommands apply={apply} draft={draft} review={review}/>
    </div>
  );
}
