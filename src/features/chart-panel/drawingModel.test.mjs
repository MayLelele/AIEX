import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDrawings, mergeDrawings, snapPrice, decodeDrawings, changeJournal } from './drawingModel.ts';

const bars = Array.from({length:100}, (_,i)=>({
  time:i*60, close:100+i, open:100+i, low:99+i, high:101+i, volume:100,
}));

test('chart drawing estimates are bounded by the supplied bar window', () => {
  const sample = bars.slice(0,70);
  const [trend] = generateDrawings({ id:1,action:'trend' }, sample);
  assert.deepEqual(trend.anchors,[{time:1200,price:120},{time:4140,price:169}]);
  const [fib] = generateDrawings({ id:2,action:'fib' }, bars);
  assert.deepEqual(fib.anchors,[{time:1200,price:119},{time:5940,price:200}]);
  assert.deepEqual(generateDrawings({id:3,action:'support'}, sample.slice(0,5)),[]);
  assert.deepEqual(generateDrawings({id:4,action:'horizontal',price:-1}, bars),[]);
});

test('support and resistance respect current price, remain editable and preserve retained drawings', () => {
  const levels = generateDrawings({id:1,action:'levels'}, bars);
  assert.equal(levels.length,2);
  assert.ok(levels[0].anchors[0].price < bars.at(-1).close);
  assert.ok(levels[1].anchors[0].price > bars.at(-1).close);
  const locked = {...levels[1],locked:true};
  const manual = {...levels[0],auto:undefined,id:'manual'};
  const refreshed = mergeDrawings([manual,locked,...levels.slice(0,1)],generateDrawings({id:2,action:'support'},bars));
  assert.deepEqual(refreshed.map(d=>d.id),['manual','resistance-1','support-2']);
  assert.equal(snapPrice(bars[0],99.3),99);
});

test('journal undo and redo with invalid persisted entries ignored', () => {
  const drawings = generateDrawings({id:1, action:'levels'},bars);
  assert.deepEqual(decodeDrawings(JSON.stringify([null,{shape:'bogus'},...drawings])),drawings);
  assert.deepEqual(decodeDrawings('invalid'),[]);
  const journal = changeJournal({past:[],present:drawings,future:[]},()=>[]);
  const undone = changeJournal(journal,'undo');
  assert.deepEqual(undone.present,drawings);
  assert.deepEqual(changeJournal(undone,'redo'),journal);
  assert.deepEqual(changeJournal(undone,items=>items.slice(0,1)).future,[]);
});

test('assistant price lines default to dashed and preserve deliberate overrides', () => {
  const [drawing] = generateDrawings({ id:1, action:'horizontal', price:172.5 }, bars);
  assert.equal(drawing.dashed, true);
  assert.deepEqual(decodeDrawings(JSON.stringify([{...drawing, dashed:undefined}])), [drawing]);
  const solid = { ...drawing, dashed:false };
  assert.deepEqual(decodeDrawings(JSON.stringify([solid])), [solid]);
});
