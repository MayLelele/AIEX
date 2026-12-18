import assert from 'node:assert/strict';
import test from 'node:test';
import { liquidationHeat, volumeProfile, bucketSamples } from './heatModel.ts';

const bar = (time, volume, low = 98, high = 102) => ({ time, open:100, close:100, high, low, volume });

test('heat is relative, symmetric and expires touched bins without altering earlier columns', () => {
  const frame = liquidationHeat([bar(60,10),bar(120,10,99.5,100.5),bar(180,0,98,100.5)]);
  const lower = Math.floor(99 / frame.step) - frame.first;
  const upper = Math.ceil(101 / frame.step) - frame.first;
  assert.equal(frame.columns[0][lower], frame.columns[0][upper]);
  assert.equal(frame.columns[1][lower], 100);
  assert.equal(frame.columns[1][upper], 100);
  assert.equal(frame.columns[2][lower], 0);
  assert.equal(frame.columns[2][upper], 100);
  assert.equal(frame.columns[0][lower], Math.round(100 / Math.sqrt(2)));
  const reconstructed = frame.columns.map(column => new Uint8Array(column.length));
  for (const [from,to,index,score] of frame.segments) {
    for (let i=from; i<to; i++) reconstructed[i][index] = score;
  }
  assert.deepEqual(reconstructed, frame.columns);
});

test('empty or zero volume never creates artificial heat or profile', () => {
  for (const bars of [[], [bar(0,0)]]) {
    assert.equal(liquidationHeat(bars), undefined);
    assert.equal(volumeProfile(bars), undefined);
  }
});

test('visible profile conserves volume including single-price candles at range edges', () => {
  const { volumes, peak } = volumeProfile([bar(0,10),bar(60,7,102,102),bar(120,1,98,98)],2);
  assert.deepEqual([...volumes], [6,12]);
  assert.equal(peak,12);
});

test('session samples align by UTC price and interval while preserving separate buy and sell quantities', () => {
  const cols = bucketSamples([
    { time:300,price:99.91,buy:3,sell:0 },
    { time:599,price:100.09,buy:0,sell:2 },
    { time:900,price:100,buy:5,sell:0 },
  ],1,'5m');
  assert.deepEqual([...cols.keys()], [300,900]);
  assert.deepEqual(cols.get(300).get(100),{price:100,buy:3,sell:2});
  assert.equal(cols.get(900).get(100).buy,5);
});
