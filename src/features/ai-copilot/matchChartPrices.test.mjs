import assert from 'node:assert/strict';
import test from 'node:test';
import { matchChartPrices } from './matchChartPrices.ts';

test('可跨粗体匹配价位区间，保留千分位、尾零和原文位置', () => {
  const line = 'BTC/USDT · **支撑带**：**26,631.750**–**26,637.75**，目标价 26,649.75 USDT。';
  const matches = matchChartPrices(line, [26631.75, 26637.75, 26649.75], 'BTCUSDT');
  assert.deepEqual(matches.map(m => m.text), ['26,631.750', '26,637.75', '26,649.75']);
  for (const m of matches) assert.equal(line.slice(m.start, m.start + m.text.length), m.text);
});

test('仅命中精确的可信价位，包括小币种、重复价格，跳过代码', () => {
  const line = '现价 $0.000031，防守 0.0000309，`目标 0.000031`，回踩 **0.000031**。';
  assert.deepEqual(matchChartPrices(line, [0.000031]).map(m => m.price), [0.000031, 0.000031]);
  assert.deepEqual(matchChartPrices('现价 1,2.00，目标 0', [1, 2, 0]), []);
});

test('小额区间及参考位置、防守边界和目标参考', () => {
  const line = 'UNIUSDT · 5m 支撑 12-13.00，参考位置 13，防守边界 12，目标参考 15USDT';
  assert.deepEqual(matchChartPrices(line, [12, 13, 15], 'UNIUSDT').map(m => m.price), [12, 13, 13, 12, 15]);
});

test('即使与价格数值相同也不标记时间、日期、杠杆、百分比、数量、序号或比率', () => {
  for (const line of [
    '12. 观察 12 根 K 线，已有 12 单', '目标 2026-12-18', '现价 12:18', '目标 12 月',
    '目标 12x', '目标 12 倍', '止损 **12**%', '止盈 12％', '入场 12 张', '目标 12 BTC',
    '止损 12 点', '目标 12:1', '入场 12/18', '目标 -12', '目标 +12',
  ]) assert.deepEqual(matchChartPrices(line, [1, 12, 18, 2026], 'BTCUSDT'), [], line);
});

test('币种不符或同一行存在多个币种时不挂线', () => {
  for (const line of ['ETHUSDT 现价 25', 'eth 现价 25', 'BTC 支撑 25，ETH 目标 25', '1000PEPE/USDT 现价 25']) {
    assert.deepEqual(matchChartPrices(line, [25], 'BTCUSDT'), [], line);
  }
});
