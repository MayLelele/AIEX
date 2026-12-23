import { useState } from 'react';
import type { SymbolCode } from '@/shared/binance/types';
import { cn } from '@/shared/lib/cn';

const LOGOS: Record<string, string> = {
  BTCUSDT: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/87496d50-2408-43e1-ad4c-78b47b448a6a.png',
  ETHUSDT: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/3a8c9fe6-2a76-4ace-aa07-415d994de6f0.png',
  SOLUSDT: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20230404/b2f0c70f-4fb2-4472-9fe7-480ad1592421.png',
};

/** 币种图标；加载失败时退回首字母。 */
export function CoinBadge({ symbol, className }: { symbol: SymbolCode; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const size = cn('size-7 shrink-0 rounded-full', className);
  const src = LOGOS[symbol];
  return src && failed !== symbol ? (
    <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(symbol)} className={size} />
  ) : (
    <span aria-hidden className={cn(size, 'grid place-items-center bg-ai/15 text-xs font-semibold text-ai')}>
      {symbol[0]}
    </span>
  );
}
