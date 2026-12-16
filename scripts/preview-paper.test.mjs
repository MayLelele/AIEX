import test from 'node:test';
import assert from 'node:assert/strict';
import { closedBars, crossAt, currentDayPnl, ema, paperRuleFor } from '../src/shared/ai-pro/paperSignal.ts';
import { createStrategyStarter } from '../src/shared/ai-pro/strategyCompiler.ts';

test('EMA signal changes on a cross, not on every subsequent close', () => {
  const input = [10, 10, 10, 10, 12, 12, 8];
  const fast = ema(input, 2), slow = ema(input, 3);
  assert.equal(crossAt(fast, slow, 4), 'LONG');
  assert.equal(crossAt(fast, slow, 5), null);
  assert.equal(crossAt(fast, slow, 6), 'SHORT');
});
test('still-forming or invalid candles cannot drive a signal', () => {
  const bars = [{time: 1, close: 50}, {time: 901, close: 80}, {time: 2, close: NaN}];
  assert.deepEqual(closedBars(bars, '15m', 901000), [bars[0]]);
});
test('realized loss resets with the UTC date, not the deployment lifetime', () => {
  const d = {dailyPnlDate: '2026-12-15', dailyPnlUsd: -90};
  assert.equal(currentDayPnl(d, Date.parse('2026-12-15T23:59:59Z')), -90);
  assert.equal(currentDayPnl(d, Date.parse('2026-12-16T00:00:00Z')), 0);
});

test('starter entries create independent editable drafts without saved approvals or backtest results', () => {
  const example = createStrategyStarter('EXAMPLE');
  const custom = createStrategyStarter('CUSTOM', '自定义草稿');
  assert.notEqual(example.id, custom.id);
  assert.equal(custom.name, '自定义草稿');
  assert.equal(custom.prompt, '');
  assert.notEqual(example.prompt, '');
  for (const draft of [example, custom]) {
    assert.equal(draft.needsReapproval, true);
    assert.equal(draft.backtestMetrics, undefined);
    assert.equal(draft.hubTemplateId, undefined);
    assert.equal(draft.codeCheckStatus, 'IDLE');
  }
  assert.deepEqual(paperRuleFor(example), { interval: '15m', fast: 20, slow: 50, takeProfitPct: 4 });
  const budget = draft => draft.nodes.find(n => n.id === 'node-exec').params.find(p => p.key === 'budgetUsd');
  budget(example).value = 250;
  assert.equal(budget(custom).value, 100);
});
