import { useLayoutEffect, useRef } from 'react';
import { isDeepSeekReady, useDeepSeekStore } from '@/shared/llm/deepseekStore';
import { useChartBridge, type ChartMark, type ChartSnapshot, type ChartStreamChunk } from '@/shared/layout/chartBridge';
import { formatPrice } from '@/shared/lib/cn';
import type { CandleBar } from '@/shared/binance/types';
import { isNonChartRequest, parseChart, readSuggestedPlan, type ChartPlan } from './chartIntent';
import { studies, periods, normalize, technical, type StudioSettings } from './studyCatalog';
import { calculate } from './studyMath';
import { liquidationHeat } from './heatModel';
import { readFlowWindow } from './flowFeed';
import type { BinanceChartInterval } from '@/shared/binance/publicRest';
import { generateDrawings, type Drawing, type DrawingCommand } from './drawingModel';
import { captureChart, chartDetails, chartIdentity, chartMark, checkPrice, sameChart } from './chartSnapshot';
import type { FlowRef } from './StudyPanes';
import type { StudioWorkspace } from './ChartStudio';
import { CRYPTO_ASSETS } from './chartAssets';

type Context = {
  workspace: StudioWorkspace; options:StudioSettings; bars:readonly CandleBar[];
  flow:FlowRef; replay:boolean; draw:(action:DrawingCommand,target?:string)=>void;
  status:string; liveEvent:string;
};
const drawNames = {
  support: '支撑位',
  resistance: '压力位',
  levels: '支撑和压力位',
  trend: '线性趋势线',
  horizontal: '水平线',
  fib: '斐波那契回撤',
  fibExt: '斐波那契扩展',
  longPos: '多头盈亏比',
  shortPos: '空头盈亏比',
  avwap: '锚定 VWAP',
  zone: '供需区 / 订单块',
  undo: '撤销绘图',
  clearAuto: '清理自动绘图',
  objects: '绘图管理',
  clear: '清空',
  evidence: '标注分析区间',
};
async function summarize(ctx:Context,signal:AbortSignal,chart:ChartSnapshot) {
  const {workspace,bars,flow,replay,status} = ctx;
  const data = flow.current?.latest() ?? {};
  const forceSamples = flow.current?.forceTotals();
  const symbol = workspace.asset.id;
  const interval = periods[workspace.period];
  const last20 = chart.last20;
  const times = last20.map(b=>b.time);
  const heat = ctx.options.enabled.includes('heat') && liquidationHeat(bars);
  const heatBands = heat ? Array.from(heat.columns.at(-1)!, (strength,index)=>({
    price:(heat.first+index)*heat.step,strength,
  })).filter(p=>p.strength).sort((a,b)=>b.strength-a.strength).slice(0,3) : [];
  const indicators = technical.filter(id=>ctx.options.enabled.includes(id)).flatMap(id=>
    calculate(id,bars).map(c=>({id,name:c.name,value:c.values.at(-1)})));
  await Promise.all((['oi','cvd'] as const).map(async id=>{
    if (data[id]?.length===times.length) return;
    data[id] = await readFlowWindow(symbol,interval.toLowerCase() as BinanceChartInterval,id,times,signal);
  }));
  const levels = [
    ...(chart.support ? [{side:'支撑', price:chart.support}] : []),
    ...(chart.resistance ? [{side:'压力', price:chart.resistance}] : []),
  ];
  return { symbol, interval, replay, status, indicators, heatBands, forceSamples,
    levels, last20, flowLast20:data, overlays:ctx.options.enabled };
}

type Summary = Awaited<ReturnType<typeof summarize>>;
const pct = (delta:number) => (delta>0?'+':'')+delta.toFixed(2)+'%';
function evidence(s:Summary):DrawingCommand['evidence'] {
  const {last20,flowLast20:{oi,cvd}} = s;
  const first = last20[0], last = last20.at(-1);
  if (!last || last20.length<2) return;
  const label = [last20.length+'K '+pct(100*(last.close/first.open-1))];
  if (oi?.length===last20.length && oi[0]>0) label.push('OI '+pct(100*(oi.at(-1)!/oi[0]-1)));
  if (cvd?.length===last20.length) label.push('ΔCVD '+(cvd.at(-1)!-cvd[0]).toFixed(1));
  return {start:{price:first.open,time:first.time},end:{price:last.close,time:last.time},label:label.join(' · ')};
}

function describe(s:Summary) {
  const {last20, symbol, interval, levels, flowLast20} = s;
  const latest = last20.at(-1);
  if (!latest || last20.length<2) return '历史行情还没加载完成，请稍后重试。';
  const move = 100*(latest.close/last20[0].open-1);
  const result = [symbol+' · '+interval+(s.replay?'（回放）':'')+'，最近 '+last20.length+' 根涨跌 '+pct(move)+'，最新价 '+formatPrice(latest.close,symbol)+'。'];
  if (s.status) result.push(s.status+'。');
  const {oi,cvd} = flowLast20;
  if (oi && oi.length===20 && oi[0]>0 && last20.length===20) {
    const change=100*(oi.at(-1)!/oi[0]-1);
    result.push('同期持仓量变化 '+pct(change)+'。'+(move>0 && change<0 ? '价格上涨伴随减仓，与空头回补相符，也可能包含多头离场。'
      : move>0 && change>0 ? '价格上涨伴随增仓，说明有新合约建立，但持仓量无法单独识别主动方向。':'仅凭价格与持仓量，无法确认哪一方在主动开仓。'));
  } else result.push('缺少覆盖同一时段的持仓量，无法据此区分平仓和新增仓位。');
  if (cvd && cvd.length===last20.length) result.push('首末 CVD 差值 '+(cvd.at(-1)!-cvd[0]).toFixed(2)+' '+symbol.replace('USDT','')+'。');
  if (s.forceSamples) result.push('已收到的强平样本中，多单 '+s.forceSamples.long.toFixed(2)+'、空单 '+s.forceSamples.short.toFixed(2)+' USDT，仅覆盖连接期间。');
  else result.push('该区间没有可用的强平样本。');
  if (s.heatBands.length) result.push('估算清算强度最高的价位为 '+formatPrice(s.heatBands[0].price,symbol)+'，仅供对照。');
  if (levels.length) result.push('局部高低点参考：'+levels.map(d=>d.side+' '+formatPrice(d.price,symbol)).join('，')+'。');
  return result.join('\n');
}

function splitPlanTag(raw: string): { text: string; planRaw?: string } {
  const idx = raw.indexOf('<plan>');
  if (idx < 0) return { text: raw };
  const text = raw.slice(0, idx);
  const end = raw.indexOf('</plan>', idx);
  const planRaw = end > idx ? raw.slice(idx + 6, end).trim() : undefined;
  return { text, planRaw };
}

async function queryModel(
  text: string,
  snapshot: Summary,
  signal: AbortSignal,
  onChunk?: (chunk: ChartStreamChunk) => void,
) {
  const { apiKey, model } = useDeepSeekStore.getState();
  const response = await fetch('/proxy-deepseek/chat/completions', {
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey.trim() },
    body: JSON.stringify({
      model,
      stream: true,
      max_tokens: model === 'deepseek-reasoner' ? 3000 : 1100,
      messages: [
        {
          role: 'system',
          content: [
            '你是合约图表分析助手。用简洁中文先回答问题，再说明关键依据和判断失效的条件。以最近20根K线和快照中的支撑压力为准，关键价位加粗。只引用快照中已有的价格，不编造入场、止损、目标或盈亏比。回放或缓存时明确说明，推断须注明不确定性。不可承诺收益、下单或声称已操作。',
            'flowLast20 是最近20根中有数据的样本，缺值跳过。oi 为基础币持仓量，funding 为百分比结算费率，cvd 为基础币累计主动量差，ratio 为大户持仓比，liquidations 为强平多减空的实时抽样，单位 USDT。热力为假设杠杆投影，不能当成真实爆仓。不同窗口不可直接归因。',
            '仅当用户明确请求调整图表时，在回复最后单独一行附加 <plan>{"symbol":...,"period":...,"draw":...,"add":[...]}</plan>（可选字段，不能删除、不能指定价位）。纯分析不要输出 <plan> 标签。',
            JSON.stringify({
              symbol: CRYPTO_ASSETS.map((a) => a.id),
              period: periods,
              draw: ['levels', 'trend', 'support', 'resistance', 'fib', 'fibExt', 'longPos', 'shortPos', 'avwap', 'zone'],
              add: studies,
            }),
          ].join('\n'),
        },
        { role: 'user', content: JSON.stringify({ question: text, snapshot }) },
      ],
    }),
  });
  if (!response.ok) throw new Error();

  const contentType = response.headers.get('content-type') ?? '';
  let fullContent = '';
  let reasoning = '';

  if (!response.body || contentType.includes('application/json')) {
    const data = await response.json();
    fullContent = data.choices?.[0]?.message?.content ?? '';
    reasoning = data.choices?.[0]?.message?.reasoning_content ?? '';
    const { text: clean } = splitPlanTag(fullContent);
    if (clean.trim()) onChunk?.({ content: clean.trim(), reasoning: reasoning || undefined });
  } else {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: { delta?: { content?: string; reasoning_content?: string } }[];
            };
            const delta = parsed.choices?.[0]?.delta;
            if (!delta) continue;
            let changed = false;
            if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
              reasoning += delta.reasoning_content;
              changed = true;
            }
            if (typeof delta.content === 'string' && delta.content) {
              fullContent += delta.content;
              changed = true;
            }
            if (changed) {
              const { text: clean } = splitPlanTag(fullContent);
              onChunk?.({ content: clean, reasoning: reasoning || undefined });
            }
          } catch {
            // ignore non-json fragments
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  const current = useDeepSeekStore.getState();
  if (!current.enabled || current.apiKey !== apiKey || current.model !== model) throw new Error();
  const { text: cleanText, planRaw } = splitPlanTag(fullContent);
  let parsedPlan: ChartPlan | undefined;
  if (planRaw) {
    try {
      parsedPlan = readSuggestedPlan(JSON.parse(planRaw));
    } catch {
      /* ignore invalid plan json */
    }
  }
  return { answer: cleanText.trim(), plan: parsedPlan };
}

function apply(plan:ChartPlan,ctx:Context,bars:readonly CandleBar[],snapshot?:Summary) {
  const {workspace,options}=ctx;
  const drawings: Drawing[] = [];
  const asset = CRYPTO_ASSETS.find(a=>a.id===plan.symbol) ?? workspace.asset;
  const period = plan.period ?? workspace.period;
  const switching = asset.id!==workspace.asset.id || period!==workspace.period;
  const enabled = normalize([...plan.add, ...options.enabled.filter(id=>!plan.remove.includes(id))]);
  const summary = [`**${asset.id} · ${periods[period]}**`];
  if (switching) {
    workspace.select(asset);
    workspace.changePeriod(period);
    if (ctx.replay) summary.push('- 切换标的或周期后已退出图表回放');
  }
  if (plan.add.length || plan.remove.length) {
    const newlyAdded = plan.add.filter((id) => !options.enabled.includes(id));
    const alreadyOn = plan.add.filter((id) => options.enabled.includes(id));
    const newlyRemoved = plan.remove.filter((id) => options.enabled.includes(id));
    workspace.configure({ ...options, enabled });
    if (newlyAdded.length) {
      summary.push('- 已在图表叠加：**' + newlyAdded.map((id) => studies[id][0]).join('、') + '**');
    }
    if (alreadyOn.length && !newlyAdded.length && !newlyRemoved.length) {
      summary.push('- **' + alreadyOn.map((id) => studies[id][0]).join('、') + '** 已在当前图表开启（位于主图或副图）');
    }
    if (newlyRemoved.length) {
      summary.push('- 已移除指标：' + newlyRemoved.map((id) => studies[id][0]).join('、'));
    }
    summary.push('- 当前已开启指标：' + (enabled.map((id) => studies[id][0]).join('、') || '无'));
    if (enabled.includes('heat')) summary.push('- 清算色带为本地假设杠杆模型的相对强度估算。');
  }
  const segment = snapshot && evidence(snapshot);
  const drawActions = plan.draws?.length ? plan.draws : plan.draw ? [plan.draw] : [];
  if (drawActions.length === 1 && drawActions[0] === 'evidence' && !segment) {
    summary.push('- 数据就绪后可再说“标注分析依据”。');
  } else if (drawActions.length) {
    const validActions = drawActions.filter((act) => act !== 'evidence' || !!segment);
    if (validActions.length) {
      const management = ['clear', 'clearAuto', 'undo', 'objects'].includes(validActions[0]);
      const minBars = validActions.some(act => act !== 'horizontal') ? 10 : 1;
      const pending = !management && (switching || (!ctx.replay && bars.length < minBars));
      const cmd: DrawingCommand = {
        action: validActions[0],
        ...(validActions.length > 1 ? { actions: validActions } : {}),
        price: plan.price,
        id: Date.now(),
        evidence: segment,
        snapshotBars: pending || management ? undefined : bars.slice(-80),
      };
      ctx.draw(cmd, asset.id + ':' + period);
      const details = validActions.flatMap((act, idx) => {
        if (pending || management) return [drawNames[act]];
        const generated = generateDrawings({ ...cmd, id: cmd.id + idx, action: act }, bars);
        if (!generated.length) return [];
        drawings.push(...generated);
        const levels = generated.filter(d => d.auto === 'support' || d.auto === 'resistance')
          .map(d => d.title + ' ' + formatPrice(d.anchors[0].price, asset.id));
        return [levels.length ? levels.join('，') : drawNames[act]];
      });
      const label = management ? '已请求' : pending ? '等 K 线载入后绘制' : '已在主图绘制';
      if (details.length) summary.push('- ' + label + ' **' + details.join(' + ') + '**');
      if (details.length < validActions.length) summary.push('- 当前区间缺少有效锚点，已跳过相应绘图。');
      if (validActions.includes('clearAuto')) summary.push('- 已保留手工绘图。');
    }
  }
  if (plan.analyze && switching) summary.push('已切换图表，数据载入后可继续问“分析当前走势”。');
  return { receipt: summary.join('\n'), drawings };
}

export function useChartAssistant(ctx:Context,active:boolean) {
  const latest = useRef(ctx);
  useLayoutEffect(()=>{latest.current=ctx;});
  useLayoutEffect(()=>{
    if (!active) return;
    let mounted=true;
    async function run(
      text: string,
      signal: AbortSignal,
      onChunk?: (chunk: ChartStreamChunk) => void,
      onSnapshot?: (snapshot: ChartSnapshot) => void,
    ) {
      const before = latest.current;
      let plan = parseChart(text);
      const request = /展示|画|添加|显示|打开|切换|标记|标出|标注|调出|叠加/.test(text);
      const explicit = /图表|主图|副图|画线|画出|画个|画条|看图|技术面|量价|图上|图层|图形|走势|指标|叠加/.test(text);
      if (!plan && (!explicit || isNonChartRequest(text))) return;
      const changing = () => (plan?.symbol != null && plan.symbol!==before.workspace.asset.id) ||
        (plan?.period != null && plan.period!==before.workspace.period);
      const initialSwitch = changing();
      const analyze = !initialSwitch && (!plan || !!plan.analyze);
      const chart = initialSwitch ? undefined : captureChart(before, analyze);
      let answer = analyze && !chart ? '历史行情还没加载完成，请稍后重试。' : '';
      let snapshot:Summary | undefined;
      if (analyze && chart) {
        snapshot = await summarize(before,signal,chart);
        if (!mounted || signal.aborted) return '已取消图表请求。';
        if (!sameChart(latest.current, chart)) return '当前图表已改变，已取消旧请求。';
        if (isDeepSeekReady()) {
          try {
            const result = await queryModel(text, snapshot, signal, chunk => {
              if (mounted && !signal.aborted && sameChart(latest.current, chart)) onChunk?.(chunk);
            });
            answer=result.answer;
            if (answer) chart.source = 'model';
            else chart.fallback = true;
            if (!plan && request && !/不要|不用|别|取消/.test(text)) plan=result.plan;
          } catch {
            chart.fallback = true;
            answer='模型暂不可用，以下为本地统计。\n'+describe(snapshot);
          }
        }
        if (!answer) answer=describe(snapshot);
      }
      if (!mounted || signal.aborted) return '已取消图表请求。';
      const now = latest.current;
      if (!sameChart(now, chart ?? chartIdentity(before))) {
        return '当前图表已改变，已取消旧请求。';
      }
      const switching = changing();
      const result = plan && (switching || plan.add.length || plan.remove.length || plan.draw)
        ? apply(plan, now, before.bars, snapshot) : undefined;
      if (chart && !switching && onSnapshot) {
        chart.receipt = result?.receipt;
        onSnapshot(chartDetails(chart, result?.drawings ?? [], snapshot?.flowLast20));
      }
      if (result) return switching ? result.receipt : [result.receipt,answer].filter(Boolean).join('\n');
      return answer || '当前已是 '+now.workspace.asset.id+' '+periods[now.workspace.period]+'。';
    }
    function mark(snapshot: ChartSnapshot, value: ChartMark) {
      const command = mounted && chartMark(latest.current, snapshot, value);
      if (!command) return false;
      latest.current.draw(command);
      return true;
    }
    const check = (snapshot: ChartSnapshot) => mounted ? checkPrice(latest.current, snapshot) : undefined;
    useChartBridge.setState({run,mark,check});
    return ()=>{mounted=false; if (useChartBridge.getState().run===run) useChartBridge.setState({run:undefined,mark:undefined,check:undefined});};
  },[active]);
}
