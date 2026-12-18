import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assign, choices, defaultLayout, readLayout, resolveView, slots } from './hudLayout.ts';

test('news defaults to reading mode until a position or an order requires the chart', () => {
  const original = { ...defaultLayout };
  const overview = resolveView('auto', original, false);
  assert.ok(overview.full && overview.news);
  const side = resolveView('auto', original, true);
  assert.ok(!side.full && side.news);
  assert.equal(side.visible.foot, 'positions');
  assert.equal(side.visible.bottom, 'flow');
  assert.equal(resolveView('full', original, true).full, true);
  assert.equal(resolveView('compact', original, false).full, false);
  assert.deepEqual(resolveView('trade', original, true).visible, defaultLayout);
});

test('layout edits never duplicate panels and compact news keeps positions available', () => {
  for (const top of choices('top')) for (const bottom of choices('bottom')) for (const foot of choices('foot')) {
    const custom = assign(assign(assign(defaultLayout,'top',top),'bottom',bottom),'foot',foot);
    const layout = resolveView('auto',custom,true).visible;
    const ids = slots.map(s => layout[s]).filter(id => id !== 'off');
    assert.ok(ids.includes('news') && ids.includes('positions'));
    assert.equal(ids.length, new Set(ids).size);
  }
});

test('restoring a customized layout validates saved values', () => {
  const custom = { ...defaultLayout, width: 36, left: true };
  let value = custom;
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {getItem: () => JSON.stringify(value)}});
  assert.deepEqual(readLayout(),custom);
  value = { ...custom, top: 'unknown' };
  assert.deepEqual(readLayout(),defaultLayout);
});
