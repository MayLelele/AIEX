import { useRef, useState } from 'react';
import { useAiProStore } from '@/shared/ai-pro/aiProStore';
import { useMarketStore } from '@/shared/binance/marketStore';
import type { SymbolCode } from '@/shared/binance/types';
import { MAKER_FEE_RATE, TAKER_FEE_RATE, usePaperStore, type OrderSide, type OrderType } from '@/shared/paper-engine/paperStore';
import { useLayoutStore } from '@/shared/layout/layoutStore';
import { cn } from '@/shared/lib/cn';

type Ticket = { symbol: SymbolCode; side: OrderSide; type: OrderType; quantity: number; leverage: number; price: number };

export function SinglePaperOrder({ defaultSymbol, marked, onBack }: { defaultSymbol: SymbolCode; marked: boolean; onBack: () => void }) {
  const [symbol, setSymbol] = useState(defaultSymbol);
  const [side, setSide] = useState<OrderSide | ''>('');
  const [type, setType] = useState<OrderType>('MARKET');
  const [quantity, setQuantity] = useState('');
  const [leverage, setLeverage] = useState('1');
  const [limit, setLimit] = useState('');
  const [review, setReview] = useState<Ticket | null>(null);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);
  const setActivePage = useLayoutStore((s) => s.setActivePage);
  const priceFor = (s: SymbolCode) => {
    const market = useMarketStore.getState();
    return market.status === 'binance-live' ? market.tickers[s]?.lastPrice ?? 0 : 0;
  };

  function prepare() {
    setError('');
    const p = type === 'LIMIT' ? Number(limit) : priceFor(symbol);
    const q = Number(quantity), l = Number(leverage);
    if (!side || ![q, l, p].every((n) => Number.isFinite(n) && n > 0) || !Number.isInteger(l)) {
      setError('请填写方向、正数数量和整数杠杆。市价预览需要可用行情。');
      return;
    }
    locked.current = false;
    setReview({ symbol, side, type, quantity: q, leverage: l, price: p });
  }

  function submit() {
    if (!review || locked.current) return;
    locked.current = true;
    setError('');
    const ai = useAiProStore.getState();
    const latest = priceFor(review.symbol);
    const price = review.type === 'MARKET' ? latest : review.price;
    if (ai.killSwitchActive || !ai.permissions.allowFuturesTrading || !ai.permissions.futuresConfirmed ||
        !ai.guardrails.symbolWhitelist.includes(review.symbol) || review.leverage > ai.guardrails.maxLeverage ||
        !Number.isFinite(price) || price <= 0 || !Number.isFinite(latest) || latest <= 0 ||
        review.quantity * price > ai.guardrails.maxSingleOrderUsd) {
      setError('行情或当前风控条件不满足，未提交订单。请返回修改。');
      return;
    }
    const deviation = Math.abs(price / (review.type === 'MARKET' ? review.price : latest) - 1) * 100;
    if (deviation > ai.guardrails.maxPriceDeviationPct) {
      setError('价格偏离超过风控上限，订单未提交；请重新预览。');
      return;
    }
    const res = usePaperStore.getState().placeOrder({
      symbol: review.symbol, side: review.side, type: review.type, size: review.quantity,
      leverage: review.leverage, executionPrice: price, source: 'AI_AGENT',
      triggerTitle: 'AI Pro 单笔确认（模拟）', aiReason: '仅授权本笔订单；未创建自动策略',
    });
    if (!res.ok) { setError(res.error ?? '未提交订单，请返回修改。'); return; }
    setResult(review.type === 'LIMIT' ? '已提交 1 笔模拟限价委托。未创建自动策略。' : '已成交 1 笔模拟市价单。未创建自动策略。');
  }

  const field = 'w-full rounded border border-input bg-background px-2 py-1.5 text-foreground';
  const button = 'rounded-lg border border-border bg-secondary px-2.5 py-1.5 text-xs text-foreground';
  return (
    <section className={cn('min-h-0 flex-1 overflow-y-auto rounded-lg border p-3 text-xs', marked ? 'border-dashed border-sell' : 'border-border')} aria-label="单笔模拟委托">
      <h3 className="mb-1 font-semibold">仅下这笔单 · 模拟合约</h3>
      <p className="mb-3 text-muted-foreground">演示账户 · 不会发送真实订单。确认仅对当前委托有效。</p>
      {result ? (
        <div className="space-y-2" role="status">
          <p className="text-buy">{result}</p>
          <button type="button" className={button} onClick={() => setActivePage('terminal')}>查看模拟委托与持仓</button>
          <button type="button" className={cn(button, 'ml-2')} onClick={onBack}>返回对话</button>
        </div>
      ) : review ? (
        <div className="space-y-2">
          <p className="font-semibold">核对模拟订单</p>
          <p>{review.symbol} · {review.side === 'LONG' ? '开多' : '开空'} · {review.type === 'MARKET' ? '市价' : '限价'}</p>
          <p className="font-tabular">数量 {review.quantity} · {review.leverage}x · 参考价 {review.price}</p>
          <p className="font-tabular">预估名义 {(review.price * review.quantity).toFixed(2)} U · 保证金 {(review.price * review.quantity / review.leverage).toFixed(2)} U</p>
          <p className="font-tabular">模拟开仓费预估 {(review.price * review.quantity * (review.type === 'MARKET' ? TAKER_FEE_RATE : MAKER_FEE_RATE)).toFixed(3)} U</p>
          <button type="button" className={button} onClick={() => { setReview(null); setError(''); }}>返回修改</button>
          <button type="button" className={cn(button, 'ml-2 disabled:opacity-40')} disabled={!!error} onClick={submit}>确认仅提交这一笔</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label>交易对<select className={field} value={symbol} onChange={(e) => setSymbol(e.target.value as SymbolCode)}>{(['BTCUSDT','ETHUSDT','SOLUSDT'] as const).map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>方向<select className={field} value={side} onChange={(e) => setSide(e.target.value as OrderSide | '')}><option value="">选择方向</option><option value="LONG">开多</option><option value="SHORT">开空</option></select></label>
          <label>委托类型<select className={field} value={type} onChange={(e) => setType(e.target.value as OrderType)}><option value="MARKET">市价</option><option value="LIMIT">限价</option></select></label>
          <label>数量（币）<input type="number" min="0" step="any" className={field} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
          <label>杠杆倍数<input type="number" min="1" step="1" className={field} value={leverage} onChange={(e) => setLeverage(e.target.value)} /></label>
          {type === 'LIMIT' && <label>限价（USDT）<input type="number" min="0" step="any" className={field} value={limit} onChange={(e) => setLimit(e.target.value)} /></label>}
          <button type="button" className={button} onClick={onBack}>返回对话</button>
          <button type="button" className={button} onClick={prepare}>预览单笔委托</button>
        </div>
      )}
      {error && <p className="mt-2 text-sell" role="alert">{error}</p>}
    </section>
  );
}
