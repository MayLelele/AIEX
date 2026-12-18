import assert from 'node:assert/strict';
import test from 'node:test';
import { alignFlow, parseFlow, parseForceOrder, sourceFor } from './flowData.ts';

const start = Date.UTC(2025,0,1) / 1000;
const ms = (n = 0) => (start + n) * 1000;
const times = (...ds) => ds.map(d => start + d);

test('OI and position ratio use actual five-minute samples for minute charts and never borrow future bars', () => {
  for (const id of ['oi', 'ratio']) {
    assert.match(sourceFor(id, 'BTCUSDT', '1m'), /period=5m/);
    const samples = parseFlow(id, [
      { timestamp: ms(300), sumOpenInterest: '104', longShortRatio: '1.2' },
      { timestamp: ms(), sumOpenInterest: '102', longShortRatio: '1.1' },
      { timestamp: ms(600), sumOpenInterest: '', longShortRatio: null },
    ]);
    const replay = alignFlow(id, '1m', times(-60, 0, 240), samples);
    assert.deepEqual([...replay.keys()], times(0, 240));
    assert.equal(replay.get(start + 240).value, id === 'oi' ? 102 : 1.1);
    const live = alignFlow(id, '1m', times(0, 300, 540, 600), samples);
    assert.deepEqual([...live.keys()], times(0, 300, 540));
    assert.equal(live.get(start + 540).value, id === 'oi' ? 104 : 1.2);
  }
});

test('funding is percent, including zero and negative settlement, held at most eight hours', () => {
  const samples = parseFlow('funding', [
    { fundingTime: ms()+4, fundingRate: '0.0001' },
    { fundingTime: ms(8*3600), fundingRate: '0' },
    { fundingTime: ms(16*3600), fundingRate: '-0.0002' },
  ]);
  const live = alignFlow('funding', '1h', times(-3600, 0, 3600, 8*3600, 16*3600, 24*3600), samples);
  assert.deepEqual([...live.values()].map(s => s.value), [0.01, 0.01, 0, -0.02]);
  assert.equal(alignFlow('funding', '1d', [start], samples).get(start).value, -0.02);
});

test('CVD sums signed taker base volume for aligned bars only, ignoring duplicates and invalid rows', () => {
  const raw = (d, vol, buys) => [ms(d),0,0,0,0,vol,0,0,0,buys];
  const samples = parseFlow('cvd', [
    raw(-60, 5, 5), raw(0, 10, 8), raw(0, 10, 8), raw(60, 7, 1), raw(120, 10, 11), raw(180, 4, null),
  ]);
  const replay = alignFlow('cvd','1m',times(0,60,120,180),samples);
  assert.deepEqual([...replay.values()].map(s => s.value), [6,1]);
});

test('liquidations are bucketed by execution time and notional, with SELL closing longs and BUY closing shorts', () => {
  const event = (d, side, filled, symbol='BTCUSDT') => parseForceOrder(JSON.stringify({
    e:'forceOrder', o:{ T:ms(d), s:symbol, S:side, z:filled, ap:'500', q:'50' },
  }), 'BTCUSDT');
  assert.equal(event(0,'SELL',0), undefined);
  assert.equal(event(5,'BUY',2,'SOLUSDT'), undefined);
  assert.equal(parseForceOrder('bad', 'BTCUSDT'), undefined);
  const events = [event(12,'SELL',2),event(59.999,'BUY',1),event(60,'BUY',1)];
  const samples = alignFlow('liquidations','1m',times(-60,0),events);
  assert.deepEqual([...samples.values()], [{time:start,long:1000,short:500,value:500}]);
});

import { mergeEvents, parseRecent } from './liquidationHistory.ts';

test('recent feed isolates Binance pairs, signs longs/shorts and excludes invalid amounts',()=>{
 const row={time:ms(),exchange:'Binance',symbol:'BTCUSDT',side:'LONG',usd:200};
 const data=[row,{...row,side:'SHORT',usd:100},{...row,symbol:'ETHUSDT'},{...row,exchange:'OKX'},{...row,usd:0},null];
 assert.deepEqual(parseRecent({ok:true,data},'BTCUSDT'),[{time:start,value:200},{time:start,value:-100}]);
 assert.deepEqual(parseRecent({ok:false,data},'BTCUSDT'),[]);
});
test('late history and refresh do not double count the live feed',()=>{
 const live={time:start+0.123,value:333.1};
 const events=mergeEvents([{...live,value:333},{time:start-15*86400,value:1},{time:start,value:-12}], [live], ms(60));
 assert.deepEqual(events,[{time:start,value:-12},live]);
 assert.deepEqual(mergeEvents(events,events,ms(60)),events);
 assert.deepEqual(alignFlow('liquidations','1m',[start],events).get(start),{time:start,long:333.1,short:12,value:321.1});
});
