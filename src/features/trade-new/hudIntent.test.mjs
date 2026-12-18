import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

// Bundle the same TS imports as Vite without a browser, API keys or external requests.
const { outputFiles } = buildSync({
  stdin: {
    contents: `
      export * from './hudIntent'
      export { useDeepSeekStore } from '@/shared/llm/deepseekStore'
      export { useNewsStore } from '@/shared/news-feed/newsStore'
    `,
    resolveDir: fileURLToPath(new URL('.', import.meta.url)),
  },
  bundle: true, platform: 'node', write: false, loader: { '.css': 'empty' },
  alias: { '@': fileURLToPath(new URL('../../', import.meta.url)) },
});
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
const { parseIntent, askDeepSeek, useDeepSeekStore, useNewsStore } = mod.exports;

test('news prefers automatic mode and only overrides it for explicit layout commands', () => {
  const query = '看看今日的最新资讯';
  assert.deepEqual(parseIntent(query), { type: 'news', mode: 'auto', query });
  assert.equal(parseIntent('保留交易图，在右侧看看今日消息').mode, 'compact');
  assert.equal(parseIntent('全屏看新闻').mode, 'full');
  assert.equal(parseIntent('总结今天最新资讯').summarize, true);
  assert.deepEqual(parseIntent('收起资讯'), { type: 'module', module: 'news', visible: false });
});

test('layout, charts and positions are local commands', () => {
  assert.deepEqual(parseIntent('看看以太坊五分钟K线'), { type: 'chart', symbol: 'ETHUSDT', minutes: 5 });
  assert.equal(parseIntent('切换到 15 分钟').type, 'clarify');
  assert.equal(parseIntent('切换到十五分钟').type, 'clarify');
  assert.deepEqual(parseIntent('显示盘口'), { type: 'module', module: 'flow', visible: true });
  assert.deepEqual(parseIntent('隐藏 MACD'), { type: 'module', module: 'signal', visible: false });
  assert.equal(parseIntent('回到交易页面').type, 'trade');
  assert.equal(parseIntent('恢复默认布局').type, 'reset');
  assert.equal(parseIntent('查看我的仓位').type, 'positions');
  assert.equal(parseIntent('仓位风险如何？').type, 'ask');
});

test('only explicit, complete commands produce paper order drafts', () => {
  const expected = { type: 'open', symbol: 'BTCUSDT', side: 'LONG', size: 0.01 };
  assert.deepEqual(parseIntent('模拟开多 0.01 BTC'), expected);
  assert.deepEqual(parseIntent('请帮我做多零点零一个比特币，五倍杠杆。'), { ...expected, leverage: 5 });
  assert.deepEqual(parseIntent('开空 ETH 0.1 10倍'), { type: 'open', symbol: 'ETHUSDT', side: 'SHORT', size: 0.1, leverage: 10 });
  assert.deepEqual(parseIntent('平掉 BTC 多仓'), { type: 'close', symbol: 'BTCUSDT', side: 'LONG' });
  assert.deepEqual(parseIntent('模拟开空两个以太坊，二十倍杠杆'), {
    type: 'open', symbol: 'ETHUSDT', side: 'SHORT', size: 2, leverage: 20,
  });
  assert.equal(parseIntent('取消').type, 'cancel');
  for (const input of [
    '不要做多 1 BTC', '做多 BTC', '平掉一半 BTC', '平仓', '如果做空 0.05 ETH 呢', '开空 50 USDT BTC',
    '模拟开多 -1 BTC', '开多 1 BTC 500 倍', '开多 BTC 0.1 0.2', '开空 0.001BTC 同时平仓 ETH',
    '限价 3000 做多 1 ETH', '开多 1 SOL 带止盈', '帮我平仓 BTC 0.1', '能不能开空 0.01 BTC？',
  ]) {
    assert.ok(!['open', 'close'].includes(parseIntent(input).type), input);
  }
});

test('model suggestions only allow layout changes and use live feed titles', async t => {
  useDeepSeekStore.setState({ enabled: true, apiKey: 'test-only' });
  useNewsStore.setState({ fetchRealNews: async () => {}, items: [
    { id: 'news-1', source: 'source', title: 'headline', publishedAt: Date.now() },
    { id: 'sig-2', source: 'signal', title: 'noise', publishedAt: Date.now() },
  ] });
  let view = 'open';
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { messages, model } = JSON.parse(options.body);
    assert.equal(model, 'deepseek-flash');
    assert.ok(!options.body.includes('test-only'));
    const { snapshot } = JSON.parse(messages[1].content);
    assert.deepEqual(snapshot.headlines.map(row => row.title), ['headline']);
    assert.equal(snapshot.positions, undefined);
    const content = JSON.stringify({ answer: 'hello', view, size: 123 });
    return Response.json({ choices: [{ message: { content } }] });
  });
  const run = () => askDeepSeek('总结今天最新资讯', new AbortController().signal);
  assert.deepEqual(await run(), { answer: 'hello' });
  view = 'compact';
  assert.deepEqual(await run(), { answer: 'hello', view });
});

test('HUD accepts listed perpetual symbols outside the original three', () => {
  assert.equal(parseIntent('切换到 XRPUSDT').symbol, 'XRPUSDT');
  assert.deepEqual(parseIntent('开多 100 DOGE'), { type: 'open', symbol: 'DOGEUSDT', side: 'LONG', size: 100 });
});
