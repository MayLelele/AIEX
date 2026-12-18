import { priceDigits } from '../binance/contracts';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const BTC_DISPLAY_DIGITS = 2;

export function formatPrice(price: number, symbol = 'BTCUSDT'): string {
  if (!Number.isFinite(price)) return '--';
  const decimals = symbol === 'BTCUSDT' ? BTC_DISPLAY_DIGITS : priceDigits(symbol, price);
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatQty(qty: number, decimals = 3): string {
  if (!Number.isFinite(qty)) return '--';
  return qty.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return '--';
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatSignedUsd(amount: number): string {
  if (!Number.isFinite(amount)) return '--';
  const sign = amount > 0 ? '+' : '';
  return `${sign}${formatUsd(amount)}`;
}
