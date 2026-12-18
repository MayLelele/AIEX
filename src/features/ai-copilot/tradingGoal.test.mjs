import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const source = buildSync({
  entryPoints: [fileURLToPath(new URL('./tradingGoal.ts', import.meta.url))],
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
  bundle: true,
  write: false,
  platform: 'node',
}).outputFiles[0].text;
const mod = { exports: {} };
new Function('module', source)(mod);
const { goalStatus, dayBounds, defaultGoal, validGoal, parseGoal } = mod.exports;
const now = new Date(2026, 11, 18, 14).getTime();
const {start, end} = dayBounds(now);
const ai = { source: 'AI_AGENT' };
const fill = (realizedPnl, timestamp = now) => ({ ...ai, timestamp, realizedPnl });
const status = (tradeHistory, positions = [], openOrders = [], dailyLossLimit = 2000) =>
  goalStatus(defaultGoal, { dailyLossLimit, riskPerTradeUsd: 300 }, { tradeHistory, positions, openOrders }, now);

test('assistant drafts require explicit risk confirmation', () => {
  assert.deepEqual(parseGoal('今天帮我赚100U，最多亏50U，赚够就停'), defaultGoal);
  assert.deepEqual(parseGoal('目标盈利 55.5 U，亏损上限 15 U，单笔风险 3U'), { profit:55.5, loss:15, perTrade:3 });
  assert.equal(validGoal(parseGoal('今日只赚100U')), false);
  assert.equal(parseGoal('每天赚 100U，最多亏50U'), null);
  assert.equal(parseGoal('今天赚 100U，最多亏50U，单笔风险60U'), null);
  assert.equal(parseGoal('看看持仓风险'), undefined);
});
test('only net AI settlements within the local day count', () => {
  const s = status([fill(80,start),fill(-5),fill(999,end),fill(90,start-1),{...fill(95),source:'MANUAL'}]);
  assert.equal(s.net,75);
  assert.equal(s.budget,10);
  assert.equal(s.reason,'');
  assert.equal(new Date(end).getHours(),0);
  assert.equal(dayBounds(end).start,end);
});
test('thresholds include equality and preserve stricter global limits', () => {
  assert.match(status([fill(100)]).reason,/达标/);
  assert.match(status([fill(-50)]).reason,/亏损/);
  assert.match(status([fill(-20)],[],[],20).reason,/亏损/);
  assert.equal(status([fill(-47.33)]).budget,2.67);
});
test('reserve both sides plus fees and reject missing protection', () => {
  const long = {...ai,side:'LONG',entryPrice:100,size:1,stopLoss:97};
  const order = {...ai,side:'SHORT',price:100,size:1,stopLoss:102};
  assert.equal(status([fill(-40)], [long], [order]).budget,4.8);
  assert.equal(status([], [{...long,stopLoss:undefined}]).budget,0);
  assert.equal(status([], [{...long,source:'MANUAL',stopLoss:undefined}]).budget,10);
});
