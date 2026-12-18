import { useEffect, useRef, useState } from 'react';
import { BriefcaseBusiness, ShieldCheck } from 'lucide-react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { TAKER_FEE_RATE, usePaperStore, type Position } from '@/shared/paper-engine/paperStore';
import type { HudIntent } from './hudIntent';
import { price } from './hudData';
import { Frame } from './Sequence';

export type Draft = Extract<HudIntent, { type: 'open' }> | { type: 'exit'; position: Position };
const asset = (symbol: string) => symbol.slice(0, -4);

export function Account({ review }: { review: (draft: Draft) => void }) {
  const positions = usePaperStore(s => s.positions);
  const orders = usePaperStore(s => s.openOrders);
  const balance = usePaperStore(s => s.availableBalance);
  return (
    <Frame name="positions" at={0.82}>
      <h2><BriefcaseBusiness />模拟账户<span>可用 {price(balance)} USDT</span></h2>
      <div className="hw-positions">
        {positions.map(p => (
          <div key={p.id}>
            <strong data-buy={p.side === 'LONG'} className="hud-color">{p.side === 'LONG' ? '多' : '空'}　{asset(p.symbol)}　{p.leverage}×</strong>
            <span>{p.size} {asset(p.symbol)}　开仓 {price(p.entryPrice)}</span>
            <button onClick={() => review({ type: 'exit', position: p })}>平仓</button>
          </div>
        ))}
        {orders.map(o => (
          <div key={o.id}>
            <strong>挂单 · {o.side === 'LONG' ? '买入' : '卖出'}</strong>
            <span>{o.size} {asset(o.symbol)}　限价 {price(o.price)}</span>
          </div>
        ))}
        {!positions.length && !orders.length && <p>暂无持仓和挂单。试试输入「模拟开多 0.01 BTC」预览订单。</p>}
      </div>
    </Frame>
  );
}

export function Review({ draft, finish }: { draft: Draft; finish: (message: string) => void }) {
  const initial = draft.type === 'exit' ? draft.position : draft;
  const { symbol, size, side } = initial;
  const [before] = useState(() => draft.type === 'exit' ? draft.position :
    usePaperStore.getState().positions.find(p => p.symbol === symbol && p.side === side));
  const leverage = initial.leverage ?? before?.leverage ?? 1;
  const available = usePaperStore(s => s.availableBalance);
  const previous = usePaperStore(s => s.positions.find(p => p.symbol === symbol && p.side === side));
  const [started] = useState(Date.now);
  const [now, setNow] = useState(started);
  const [quote, setQuote] = useState({ value: 0, time: 0 });
  const used = useRef(false);

  // A new trade tick after preview is required. Neither the chart fallback nor a cached quote can fill an order.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const off = useMarketStore.subscribe((s, prev) => {
      if (s.status !== 'binance-live') {
        if (s.status !== prev.status) setQuote({ value: 0, time: 0 });
        return;
      }
      const tick = s.recentTrades[0];
      const activeTrade = s.activeSymbol === symbol && tick && tick !== prev.recentTrades[0] && !tick.id.startsWith('rest-');
      const value = s.tickers[symbol].lastPrice;
      if ((activeTrade || (s.activeSymbol !== symbol && value !== prev.tickers[symbol].lastPrice)) && value > 0 && Number.isFinite(value)) {
        setQuote({ value, time: Date.now() });
      }
    });
    return () => { off(); window.clearInterval(timer); };
  }, [symbol]);
  const margin = size * quote.value / leverage;
  const fee = size * quote.value * TAKER_FEE_RATE;
  const closing = draft.type === 'exit';
  function invalid(time: number) {
    if (time - started > 30000) return '预览已过期，请重新发出指令。';
    if (previous !== before) return '持仓已变动，请重新预览。';
    if (!closing && before && (before.leverage !== leverage || before.source === 'AI_AGENT')) return '此仓位由 AI 管理或杠杆不同，请在原交易台处理。';
    if (!Number.isFinite(size) || size <= 0 || !Number.isInteger(leverage) || leverage < 1 || leverage > 100) return '请检查数量和杠杆。';
    if (!quote.value || time - quote.time > 5000 || useMarketStore.getState().status !== 'binance-live') return '等待实时成交价，暂不可确认。';
    if (!closing && margin + fee > available) return '可用模拟保证金不足。';
    return '';
  }
  const issue = invalid(now);
  function confirm() {
    if (used.current || invalid(Date.now())) return;
    used.current = true;
    const store = usePaperStore.getState();
    if (draft.type === 'exit') store.closePosition(draft.position.id, quote.value, 'HUD 手动确认平仓');
    else {
      const res = store.placeOrder({ type: 'MARKET', symbol, size, side, leverage, executionPrice: quote.value, source: 'MANUAL' });
      if (!res.ok) return finish(res.error ?? '模拟委托失败');
    }
    finish(`已模拟${closing ? '平仓' : '成交'} · ${size} ${asset(symbol)} @ ${price(quote.value)}`);
  }
  return (
    <div className="hw-review">
      <div className="hw-top"><ShieldCheck size={16}/>模拟市价单 · 请手动确认</div>
      <strong data-buy={side === 'LONG'} className="hud-color">
        {closing ? '平' : before ? '加' : '开'}{side === 'LONG' ? '多' : '空'}　{size} {asset(symbol)}　{leverage}×
      </strong>
      <p>成交参考价　{quote.value ? price(quote.value) : '—'} USDT</p>
      <p>{!closing && <>保证金 {quote.value ? price(margin) : '—'}　</>}预计手续费 {quote.value ? price(fee) : '—'} USDT</p>
      <p role="status">{issue || '按点击时的实时行情模拟成交，仅影响本地账户。'}</p>
      <div className="hw-actions">
        <button onClick={() => finish('已取消预览')}>取消</button>
        <button type="button" disabled={!!issue} className="hw-primary" onClick={confirm}>确认模拟{closing ? '平仓' : '下单'}</button>
      </div>
    </div>
  );
}
