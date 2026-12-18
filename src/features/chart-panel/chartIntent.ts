import { isStudy, normalize, periods, studies, type Study } from './studyCatalog.ts';
import type { ChartInterval } from './ChartPanel';
import type { DrawingCommand } from './drawingModel';
import { CRYPTO_ASSETS } from './chartAssets.ts';

export type ChartPlan = {
  symbol?:string; period?:ChartInterval; draw?:DrawingCommand['action'];
  draws?:DrawingCommand['action'][];
  price?:number; add:Study[]; remove:Study[]; analyze?:boolean;
};
const patterns:Record<Study,RegExp> = {
  heat: /清算热|爆仓热|强平热|清算图|liquidation heat|(?<!盘口|订单簿|深度)热力图/,
  gravityCloud: /引力云|资金引力|势能场|筹码引力|gravity/,
  sniperPools: /热力止损池|止损池|强平池|磁吸池/,
  fvgZones: /fvg|失衡真空|真空带|公允价值缺口/,
  sweepMarks: /扫损靶心|扫损插针|猎杀靶心/,
  sniperOrbit: /狙击轨道|猎杀轨道/,
  depth: /订单簿|盘口热|深度热|depth/, footprint:/足迹|footprint/, vpvr:/筹码|成交量分布|vpvr|volume profile/,
  volume: /成交量(?!分布|加权)|\bvol(?:ume)?\b(?! profile)/, ma: /(?<!指数)(?<!移动)均线|(?<!指数)移动平均|\bma(?:5|20|60)?\b/,
  ema:/ema|指数均线|指数移动平均/, boll:/布林|boll/, vwap:/vwap|vwpa|成交量加权均价/,donchian:/唐奇安|donchian/,
  macd:/macd|mcad/, rsi:/rsi|ris|相对强弱/, kdj:/kdj|kjd/, atr:/\batr\b|真实波幅/,obv:/\bobv\b|能量潮/,
  oi:/持仓量|未平仓|\boi\b/,funding:/资金费|funding/,cvd:/主动买卖|主动成交|cvd/,ratio:/大户多空|大户持仓比|多空比/,
  liquidations: /(?:强平|爆仓|清算)(?!图|热|透视)|liquidations\b/,
};
const autos = ['trend','levels','support','resistance','fib','fibExt','longPos','shortPos','avwap','zone'] as const;
const symbolIds = CRYPTO_ASSETS.map(a=>a.id);
const periodsByText:Record<string,ChartInterval> = {'1m':'1','5m':'5','15m':'15','1h':'60','4h':'240','1d':'D','60m':'60','240m':'240'};

// Keep account and news questions out of both local parsing and the model fallback.
// 持仓量/持仓比 and 空头平仓/新增多头 are market data, unlike a user's own position.
export function isNonChartRequest(text: string) {
  const q = text.normalize('NFKC').toLowerCase();
  return /开仓|开多|开空|下单|撤单|止盈|止损|账户|帐户|余额|保证金|我的持仓|持仓(?!量|比)|我的仓位|订单记录|成交记录|交易(?!对|量|所|助手)|(?<!空头|多头|未)平仓/.test(q)
    || /新闻|消息|资讯|快讯|风险(?![\s/]*(?:回报|收益|报酬))/.test(q)
    || /\b(?:accounts?|balances?|positions?|orders?(?! book)|trades?|trading|stop[ -]?loss|take[ -]?profit|news|risk(?![\s/-]*(?:to[\s/-]*)?reward))\b/.test(q);
}

export function parseChart(text:string):ChartPlan | undefined {
  if (isNonChartRequest(text)) return;
  const q=text.normalize('NFKC').toLowerCase().replace(/比特币|bitcoin|大饼/g,'btc').replace(/以太坊|以太币|ethereum/g,'eth')
    .replace(/索拉纳|solana/g,'sol').replace(/十五/g,'15').replace(/五/g,'5').replace(/四/g,'4').replace(/一(?=分|小|天|日|图)/g,'1');
  const plan:ChartPlan = {add:[],remove:[]};
  const coin = CRYPTO_ASSETS.find(a=>new RegExp('(?<![a-z])'+a.id.slice(0,-4).toLowerCase()+'(?:\\/?usdt)?(?![a-z])').test(q) || q.includes(a.nameZh.toLowerCase()));
  if (coin) plan.symbol=coin.id;
  const unit = q.match(/(\d+)\s*(小时|分钟?|日|天|[mhd])/);
  const period = unit?.[1] + (unit?.[2]?.replace('小时','h').replace(/分钟?/,'m').replace(/天|日/,'d')??'');
  plan.period = /日线|日k/.test(q)?'D':periodsByText[period];
  const analysis = /分析|解读|为什么|原因|归因|怎么样|如何|还是|驱动|怎么看|判断|解释|复盘|标注.*依据|analy[sz]e/.test(q);
  const change = /画|绘制|标出|标注|标记|加上|添加|叠加|打开|切到|切换|移除|隐藏|显示|关掉|关闭|删除|去掉|调出|展示|show|draw/.test(q);
  const action = change || /查看|看看|看一下/.test(q);
  if (!/不要|别画|不画|不用画/.test(q)) {
    if (/撤销|undo/.test(q)) plan.draw='undo';
    else if (/图层管理|对象树|管理绘图/.test(q)) plan.draw='objects';
    else if (/(清除|删|清空|去掉|移除).*(画的|绘图|画线|自动线|所有线|标注|ai线)/.test(q)) plan.draw='clearAuto';
    else if (/画|标出|标注|标记|绘制|draw|加.*线/.test(q)) {
      const draws: DrawingCommand['action'][] = [];
      const support = /支撑|支持位/.test(q), resistance = /压力|阻力/.test(q);
      if (support || resistance) draws.push(support && resistance ? 'levels' : support ? 'support' : 'resistance');
      if (analysis && /标注|标记|标出|画出依据/.test(q)) draws.push('evidence');
      if (/多头盈亏|做多盈亏|多单盈亏|做多计划|多头仓位/.test(q)) draws.push('longPos');
      if (/空头盈亏|做空盈亏|空单盈亏|做空计划|空头仓位/.test(q)) draws.push('shortPos');
      if (/锚定.*vwap|avwap/.test(q)) draws.push('avwap');
      if (/供需区|需求区|供给区|订单块|\bob\b/.test(q)) draws.push('zone');
      if (/斐波.*扩展|趋势扩展|fib\s*ext/.test(q)) draws.push('fibExt');
      if (/(?:斐波|黄金分割|fib)(?!.*扩展|\s*ext)/.test(q)) draws.push('fib');
      if (/趋势|斜线/.test(q)) draws.push('trend');
      if (/水平|横线/.test(q)) {
        const n = q.replace(/\d+\s*(小时|分钟?|日|天|[mhd])/g,'').replace(/(\d),(?=\d{3})/g,'$1').match(/\d+(?:\.\d+)?(?![\d.])/g);
        if (n?.length===1 && Number(n[0])>0) {draws.push('horizontal');plan.price=Number(n[0]);}
      }
      if (draws.length) {
        plan.draw = draws[0];
        if (draws.length > 1) plan.draws = draws;
      }
    }
  }
  let removing = false;
  for (const clause of q.split(/[,。;]|(?=移除|删除|去掉|添加|打开|关闭|隐藏|关掉|显示|叠加)/)) {
    if (/移除|删除|去掉|关闭|隐藏|关掉|不看/.test(clause)) removing=true;
    else if (/添加|打开|显示|叠加/.test(clause)) removing=false;
    if (/不要|不用|别再/.test(clause)) continue;
    for (const id of Object.keys(studies) as Study[]) {
      if (patterns[id].test(clause)) (removing ? plan.remove : plan.add).push(id);
    }
  }
  const levels = /支撑|支持位|阻力|压力(?:[位区带线]|在哪)|关键(?:价位|点位|价格|区间)|多空(?:怎么走|怎么看|如何走|方向)|\b(?:support levels?|resistance|key (?:price )?levels?)\b/.test(q);
  const riskReward = /风险[\s/]*(?:回报|收益|报酬)|盈亏比|\brisk[\s/-]*(?:to[\s/-]*)?reward\b/.test(q)
    && (coin || plan.period || /区间|图表|主图|这个图|走势|k线|\b(?:chart|range)\b/.test(q));
  if (!change && !plan.draw && (levels || riskReward)) {
    return {add:[],remove:[],analyze:true,symbol:plan.symbol,period:plan.period};
  }
  const chartQuery = !!(plan.draw || plan.add.length || plan.remove.length || plan.period ||
    /看图|图表|图上|主图|k线|走势|新增多头|空头平仓|这波|这一波|趋势|支撑位|阻力位|压力位/.test(q));
  if (!chartQuery && !(coin && action && !/新闻|消息|资讯|快讯|持仓|成交记录/.test(q))) return;
  if (analysis || (!action && /吗|\?|支撑位|阻力位|压力位|走势/.test(q))) plan.analyze=true;
  if (plan.analyze && !action) return {add:[],remove:[],analyze:true,symbol:plan.symbol,period:plan.period};
  if (!action && !plan.draw && !plan.period && !plan.add.length && !plan.remove.length && !plan.analyze) return;
  return plan;
}

// DeepSeek can suggest only enumerated chart tools. No code, prices, erasure or account mutations.
export function readSuggestedPlan(raw:unknown): ChartPlan | undefined {
  if (!raw || typeof raw!=='object') return;
  const data = raw as Record<string,unknown>;
  const add=Array.isArray(data.add)?normalize(data.add.filter(isStudy)):[];
  const drawList = Array.isArray(data.draws)
    ? data.draws.map((d) => autos.find((a) => a === d)).filter((d): d is typeof autos[number] => !!d)
    : [];
  const singleDraw = autos.find((a) => a === data.draw);
  const allDraws = [...new Set([...(singleDraw ? [singleDraw] : []), ...drawList])];
  const draw = allDraws[0];
  const symbol=symbolIds.find(s=>s===data.symbol);
  const period=typeof data.period==='string' && Object.hasOwn(periods,data.period)?data.period as ChartInterval:undefined;
  if (!add.length && !draw && !symbol && !period) return;
  return {symbol,period,draw,...(allDraws.length > 1 ? {draws: allDraws} : {}),add,remove:[]};
}
