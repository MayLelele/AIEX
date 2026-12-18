import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('./tradeSequence.ts', import.meta.url))],
  bundle: true, platform: 'node', write: false,
});

function harness(fetch, schedule = setTimeout) {
  const mod = { exports: {} };
  const load = new Function('module', 'exports', 'fetch', 'setTimeout', outputFiles[0].text);
  load(mod, mod.exports, fetch, schedule);
  const { createTradeSequence, parseAggregate } = mod.exports;
  const batches = [];
  const states = [];
  const queue = createTradeSequence('SOLUSDT', { id: 10, time: 1 },
    rows => batches.push(rows.map(r => Number(r.id))), state => states.push(state));
  return { queue, states, batches, push: id => queue.push(parseAggregate(raw(id))) };
}
const raw = a => ({a, p:'55.01', q:'1.1', T:1700000000000, m:false});
const settled = () => new Promise(resolve => setImmediate(resolve));

test('multi-page recovery is ordered, deduplicated and delivered as one batch', async () => {
  const requests = [];
  const { queue, states, batches, push } = harness(async url => {
    const q = new URL(url).searchParams;
    const start = Number(q.get('fromId'));
    const count = Number(q.get('limit'));
    requests.push([start, count]);
    return Response.json(Array.from({ length: count }, (_,i) => raw(start+i)).reverse());
  });
  push(1015);
  push(1016);
  push(1015);
  assert.deepEqual(batches, []);
  await settled();
  assert.deepEqual(requests, [[11,1000],[1011,4]]);
  assert.deepEqual(states, ['syncing','ready']);
  assert.deepEqual(batches, [Array.from({length:1006}, (_,i) => 11+i)]);
  assert.equal(queue.cursor().id, 1016);
});

test('late socket messages close a gap before REST, disposal cancels pending delivery', async () => {
  let complete;
  const { queue, states, batches, push } = harness(() => new Promise(resolve => { complete = resolve; }));
  push(13);
  push(12);
  push(11);
  complete(Response.json([raw(11), raw(12)]));
  await settled();
  assert.deepEqual(states, ['syncing','ready']);
  assert.deepEqual(batches, [[11,12,13]]);
  push(15);
  queue.dispose();
  complete(Response.json([raw(14)]));
  await settled();
  assert.deepEqual(batches, [[11,12,13]]);
});

test('a persistent REST hole warns and resumes monitoring without synthesizing fills', async () => {
  const { states, batches, push } = harness(async () => Response.json([]), fn => queueMicrotask(fn));
  push(12);
  await settled();
  push(13);
  assert.deepEqual(states, ['syncing','gap']);
  assert.deepEqual(batches, [[12],[13]]);
});
