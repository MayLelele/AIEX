import { formatPrice } from '@/shared/lib/cn';

const otherPrice = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

export function quotePrice(symbol: string, value?: number) {
  if (value == null || !Number.isFinite(value)) return '—';
  return symbol.replace('SPOT:', '') === 'BTCUSDT' ? formatPrice(value, 'BTCUSDT') : otherPrice.format(value);
}
