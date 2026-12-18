import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dock,
  group,
  labels,
  insertBetween,
  withAutoTrader,
  upgrade,
  remove,
  sideDock,
  panes,
  sameLayout,
} from './deskLayout.ts';

const initial = {
  vertical: false,
  size: 66,
  first: group('chart'),
  second: {
    vertical: true,
    size: 53.5,
    first: group('market'),
    second: group('detail', 'trade', 'ai', 'positions'),
  },
};
test('split below chart, merge details, and collapse an empty branch', () => {
  const a = dock(initial, 'positions', 'chart', 'bottom');
  assert.equal(a.first.vertical, true);
  assert.equal(a.first.second.active, 'positions');
  const b = dock(a, 'detail', 'positions', 'center');
  assert.deepEqual(b.first.second, { tabs: ['positions', 'detail'], active: 'detail' });
  const c = dock(b, 'market', 'trade', 'center');
  assert.equal(c.second.active, 'market');
  assert.equal(initial.second.second.tabs.length, 4);
});
test('repeated docking preserves all panes exactly once and active tabs stay valid', () => {
  function flatten(node) {
    if (!node.tabs) return [...flatten(node.first), ...flatten(node.second)];
    assert.ok(node.tabs.includes(node.active));
    return node.tabs;
  }
  let layout = withAutoTrader(initial);
  const ids = Object.keys(labels).sort();
  for (const id of ids) if (!flatten(layout).includes(id)) layout = dock(layout, id, 'market', 'center');
  for (const source of ids)
    for (const target of ids)
      for (const zone of ['left', 'top', 'right', 'bottom', 'center']) {
        layout = dock(layout, source, target, zone);
        assert.deepEqual(flatten(layout).sort(), ids);
      }
});

test('insert into a shared gap, preserving the nested groups', () => {
  const layout = insertBetween(initial, initial, 'detail');
  assert.equal(layout.second.first.active, 'detail');
  assert.equal(layout.second.second.first.active, 'market');
  assert.deepEqual(layout.second.second.second.tabs, ['trade', 'ai', 'positions']);
  assert.equal(insertBetween(initial, initial, 'chart'), initial);
});

test('upgrade beside AI without resetting custom splits or duplicating a moved auto tab', () => {
  const old = dock(initial, 'ai', 'chart', 'bottom');
  const layout = withAutoTrader(old);
  assert.deepEqual(layout.first.second, group('ai', 'auto'));
  assert.equal(layout.first.size, old.first.size);
  const moved = dock(layout, 'auto', 'market', 'center');
  assert.equal(withAutoTrader(moved), moved);
});

test('legacy watchlists separate once, then move independently', () => {
  const tree = upgrade(initial);
  assert.deepEqual(tree.second.first.tabs, ['market', 'favorites']);
  const moved = sideDock(tree, 'favorites', true);
  assert.deepEqual(moved.first, group('favorites'));
  assert.equal(panes(moved).filter((id) => id === 'favorites').length, 1);
  assert.equal(upgrade(moved), moved);
});
test('insert from shelf, reorder tabs, and remove a whole column', () => {
  const tree = insertBetween(initial, initial, 'news');
  assert.equal(tree.second.first.active, 'news');
  const merged = dock(tree, 'news', 'trade', 'center', 1);
  assert.deepEqual(merged.second.second.tabs, ['detail', 'news', 'trade', 'ai', 'positions']);
  const ordered = dock(merged, 'trade', 'news', 'center', 0);
  assert.equal(ordered.second.second.tabs[0], 'trade');
  assert.equal(sameLayout(ordered, merged), false);
  assert.equal(remove(group('chart'), 'chart'), null);
  assert.equal(sameLayout(group('chart', 'market'), { tabs: ['chart', 'market'], active: 'market' }), true);
});
