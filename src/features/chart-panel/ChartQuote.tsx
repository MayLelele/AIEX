import { useEffect, useState } from 'react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { fetchBinancePublicJson } from '@/shared/binance/publicRest';
import type { SymbolTicker } from '@/shared/binance/types';
import { formatPrice } from '@/shared/lib/cn';
import type { ChartAsset } from './chartAssets';

type Quote = Pick<SymbolTicker, 'markPrice' | 'fundingRate'>;

const EMPTY_QUOTE: Quote = { markPrice: NaN, fundingRate: NaN };
const PRICE_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

export function useChartQuote(asset: ChartAsset, active: boolean) {
  const { coreSymbol, binanceSymbol } = asset;
  const coreQuote = useMarketStore((state) => (coreSymbol ? state.tickers[coreSymbol] : undefined));
  const [remoteQuote, setRemoteQuote] = useState<Quote & { symbol?: string }>(EMPTY_QUOTE);

  useEffect(() => {
    if (!active || coreSymbol || !binanceSymbol) return;
    const controller = new AbortController();
    const symbolQuery = `?symbol=${encodeURIComponent(binanceSymbol)}`;

    async function fetchQuote() {
      const [funding] = await Promise.allSettled([
        fetchBinancePublicJson<{ markPrice: string; lastFundingRate: string }>(
          `/fapi/v1/premiumIndex${symbolQuery}`,
          controller.signal,
        ),
      ]);
      if (controller.signal.aborted) return;
      setRemoteQuote((previous) => ({
        symbol: binanceSymbol,
        markPrice:
          funding.status === 'fulfilled'
            ? Number(funding.value.markPrice)
            : previous.symbol === binanceSymbol
              ? previous.markPrice
              : NaN,
        fundingRate:
          funding.status === 'fulfilled'
            ? Number(funding.value.lastFundingRate)
            : previous.symbol === binanceSymbol
              ? previous.fundingRate
              : NaN,
      }));
    }

    void fetchQuote();
    const timer = window.setInterval(() => void fetchQuote(), 30_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [active, coreSymbol, binanceSymbol]);

  return coreQuote ?? (remoteQuote.symbol === binanceSymbol ? remoteQuote : EMPTY_QUOTE);
}

export function ChartQuote({ asset, active }: { asset: ChartAsset; active: boolean }) {
  const quote = useChartQuote(asset, active);
  return <QuoteDisplay asset={asset} quote={quote} />;
}

export function QuoteDisplay({ asset, quote }: { asset: ChartAsset; quote: Quote }) {
  const { coreSymbol } = asset;
  const { markPrice, fundingRate } = quote;
  const displayPrice = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return '--';
    return coreSymbol ? formatPrice(value, coreSymbol) : PRICE_FORMAT.format(value);
  };

  return (
    <dl className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-1 font-tabular">
      <div>
        <dt className="text-[10px] leading-tight text-muted-foreground">标记价格</dt>
        <dd className="text-[11px] font-medium">{displayPrice(markPrice)}</dd>
      </div>
      <div>
        <dt className="text-[10px] leading-tight text-muted-foreground">资金费率</dt>
        <dd className="text-[11px] font-medium text-warning">
          {Number.isFinite(markPrice) && Number.isFinite(fundingRate)
            ? `${(fundingRate * 100).toFixed(4)}%`
            : '--'}
        </dd>
      </div>
    </dl>
  );
}
