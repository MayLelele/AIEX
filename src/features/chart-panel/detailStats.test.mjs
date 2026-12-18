import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from './detailStats.ts';

test('UTC period bases, calendar month clamp and completed-day averages', () => {
  const bars = Array.from({ length: 500 }, (_, i) => ({
    time: Date.UTC(2024,2,31)/1000 - (499-i)*86400,
    open: i+1, high: i+2, low:i, close:i+1, volume:i===499?1000:20,
  }));
  const stats = summarize(bars);
  assert.equal(stats.average,20);
  assert.equal(stats.performance[1].base,469);
  assert.equal(stats.performance[4].base,410);
  assert.equal(stats.low,136);
  assert.equal(stats.high,501);
  assert.equal(stats.signals[0].value,497);
  assert.equal(stats.lines[0].points.length,91);
});
test('short history omits unavailable comparisons', () => {
  assert.equal(summarize([]),undefined);
  const stats = summarize([{time:86400,open:2,close:3,high:4,low:1,volume:5}]);
  assert.equal(stats.high,undefined);
  assert.equal(stats.average,undefined);
  assert.equal(stats.lines.length,0);
  assert.ok(stats.performance.every(item=>item.base===undefined));
});
