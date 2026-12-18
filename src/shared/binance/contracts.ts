export const defaults = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT', 'ADAUSDT', 'AVAXUSDT', 'LINKUSDT', 'SUIUSDT', 'UNIUSDT'];

interface Contract {
  symbol: string;
  contractType: string;
  quoteAsset: string;
  status: string;
  filters?: { filterType: string; tickSize?: string; stepSize?: string }[];
}

const precision = new Map<string, { price: number; size: number }>();
function digits(step?: string) {
  return step && Number(step) > 0 ? (step.split('.')[1] ?? '').replace(/0+$/, '').length : undefined;
}

export function readContracts(data: { symbols: Contract[] }) {
  const result = new Set<string>();
  for (const c of data.symbols) {
    if (c.contractType !== 'PERPETUAL' || c.quoteAsset !== 'USDT' || c.status !== 'TRADING'
      || !/^[\p{L}0-9_]+USDT$/u.test(c.symbol)) continue;
    result.add(c.symbol);
    const price = digits(c.filters?.find(f => f.filterType === 'PRICE_FILTER')?.tickSize);
    const size = digits(c.filters?.find(f => f.filterType === 'LOT_SIZE')?.stepSize);
    if (price !== undefined && size !== undefined) precision.set(c.symbol, { price, size });
  }
  return [...defaults.filter(s => result.delete(s)), ...[...result].sort()];
}

export function priceDigits(symbol: string, price: number) {
  return precision.get(symbol)?.price ?? (symbol === 'BTCUSDT' ? 1 : symbol === 'ETHUSDT' ? 2 : symbol === 'SOLUSDT' ? 3 :
    price > 0 ? Math.min(14, Math.max(3, 5 - Math.floor(Math.log10(price)))) : 3);
}

export function sizeDigits(symbol: string) {
  return precision.get(symbol)?.size;
}
