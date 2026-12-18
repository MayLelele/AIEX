import test from 'node:test';
import assert from 'node:assert/strict';
import { isNonChartRequest, parseChart, readSuggestedPlan } from './chartIntent.ts';
import { generateDrawings } from './drawingModel.ts';
import { normalize, readStudio, technical } from './studyCatalog.ts';
import { calculate } from './studyMath.ts';

test('one instruction changes symbol, timeframe, overlays, panes and drawing',()=>{
  const plan = parseChart('帮我打开 BTC 四小时图，叠加清算热力图，下面显示持仓量和资金费率，再帮我画出关键支撑和阻力区域。');
  assert.deepEqual(plan,{symbol:'BTCUSDT',period:'240',add:['heat','oi','funding'],remove:[],draw:'levels'});
  const multi = parseChart('切换 ETH/USDT 15m 四图，关闭 MACD，打开盘口热力图和成交量分布');
  assert.equal(multi.layout,undefined);
  assert.equal(multi.symbol,'ETHUSDT');
  assert.equal(multi.period,'15');
  assert.deepEqual(multi.remove,['macd']);
  assert.deepEqual(multi.add,['vpvr','depth']);
  assert.equal(parseChart('BTC 一小时图上画一条 45,000.25 的水平线').price,45000.25);
  assert.equal(parseChart('帮我画一条水平线')?.price,undefined);
});

test('chart questions and paper trading are separate from chart actions',()=>{
  for (const q of ['帮我看一下当前持仓的风险。','最近 AI 给我开了哪些单？','BTC 4h 开多','查看 ETH 止盈和止损','看看 BTC 资讯']) {
    assert.equal(parseChart(q),undefined);
  }
  const review = parseChart('这波上涨是空头平仓还是新增多头推动？');
  assert.equal(review.analyze,true);
  assert.deepEqual(review.add,[]);
  assert.equal(parseChart('分析这波上涨是空头平仓还是新增多头推动，并标注依据').draw,'evidence');
  assert.equal(parseChart('不要画趋势线')?.draw, undefined);
});

test('natural key-level questions analyze without modifying drawings or indicators', () => {
  for (const question of [
    '支撑和压力在哪', '这个图的关键价位在哪里', '这个区间的风险回报如何', '多空怎么走',
    '支撑压力', '分析当前图表的支撑压力和风险回报', 'Analyze chart support, resistance and risk/reward',
    '看看支撑和成交量', 'BTC 15m 关键点位在哪里？',
  ]) {
    const plan = parseChart(question);
    assert.equal(plan?.analyze, true, question);
    assert.equal(plan.draw, undefined);
    assert.deepEqual(plan.add, []);
    assert.deepEqual(plan.remove, []);
  }
  const plan = parseChart('BTC 15m 关键点位在哪里？');
  assert.equal(plan.symbol, 'BTCUSDT');
  assert.equal(plan.period, '15');
});

test('account and news questions bypass chart analysis, including explicit chart keywords', () => {
  for (const question of [
    '分析账户里的 BTC，支撑压力在哪里', '看看我的持仓风险', '看看 ETH 4h 止盈止损',
    '当前持仓的风险回报如何', '分析这笔交易的风险回报', '复盘最近 AI 的交易记录和走势',
    '分析图表上这条新闻对支撑位的影响', '检查我的订单记录和图表',
    'Analyze my position risk/reward and chart support', 'What does the news say about resistance?',
  ]) {
    assert.equal(isNonChartRequest(question), true, question);
    assert.equal(parseChart(question), undefined, question);
  }
});

test('market data and explicit drawing requests retain their original actions', () => {
  const prompt = '打开 BTC 4h，叠加清算热力图、持仓量与资金费率，画支撑和压力位';
  assert.deepEqual(parseChart(prompt), {symbol:'BTCUSDT',period:'240',add:['heat','oi','funding'],remove:[],draw:'levels'});
  assert.equal(parseChart('分析当前走势是空头平仓还是新增多头推动，并标注依据').draw, 'evidence');
  assert.equal(parseChart('请结合当前走势分析成交是否支持这一盘口信号，并标注依据。').draw, 'evidence');
  assert.deepEqual(parseChart('图表叠加盘口热力图与大户持仓比').add, ['depth','ratio']);
  assert.equal(parseChart('画出关键支撑位和压力位').draw, 'levels');
  assert.equal(parseChart('画多头盈亏比').draw, 'longPos');
});

test('a model suggestion cannot erase objects, set prices or trade',()=>{
  assert.equal(readSuggestedPlan({draw:'clear',order:'BUY',symbol:'UNKNOWN',period:'2h'}),undefined);
  const plan = readSuggestedPlan({draw:'horizontal',price:1,add:['atr','bad','cvd','constructor'],remove:['ma'],layout:'quad'});
  assert.equal(plan.draw,undefined);
  assert.equal(plan.price,undefined);
  assert.deepEqual(plan.remove,[]);
  assert.deepEqual(plan.add,['atr','cvd']);
  assert.equal(plan.layout,undefined);
});

test('settings retain valid overlays and limit subpanes to four',()=>{
  assert.deepEqual(normalize(['oi','oi','bad','macd','funding','cvd','rsi','heat','boll']),['oi','macd','funding','cvd','heat','boll']);
  assert.deepEqual(readStudio({layout:'bad',enabled:[],periods:['5','unknown']}),
    {enabled:[]});
});

const bars = Array.from({length:80},(_,i)=>({time:i*60,open:i+1,close:i+1,high:i+1,low:i+1,volume:1}));
const flat = bars.map(b=>({...b,open:10,close:10,high:10,low:10}));
test('all technical studies have aligned warm-up gaps and no future leakage',()=>{
  for (const study of technical) {
    const prefix = calculate(study,bars.slice(0,25));
    calculate(study,bars).forEach((curve,i)=>{
      assert.equal(curve.values.length,bars.length);
      assert.deepEqual(curve.values.slice(0,25),prefix[i].values);
      assert.ok(Number.isFinite(curve.values.at(-1)));
    });
  }
  assert.deepEqual(calculate('ma',bars)[0].values.slice(0,6),[NaN,NaN,NaN,NaN,3,4]);
  assert.equal(calculate('rsi',bars)[0].values[14],100);
  assert.equal(calculate('rsi',flat)[0].values[14],50);
  assert.deepEqual(calculate('boll',flat).map(c=>c.values[19]),[10,10,10]);
  assert.ok(Math.abs(calculate('macd',flat)[0].values.at(-1))<1e-9);
  assert.deepEqual(calculate('vwap',[bars[0],bars[1],{...bars[2],time:86400}])[0].values,[1,1.5,3]);
});

test('analysis drawings belong to their snapshot window',()=>{
  const cmd = {action:'evidence',id:1,evidence:{start:{time:3600,price:61},end:{time:4740,price:80},label:'20K'}};
  assert.equal(generateDrawings(cmd,bars)[0].title,'20K');
  assert.deepEqual(generateDrawings(cmd,bars.slice(0,-1)),[]);
});
