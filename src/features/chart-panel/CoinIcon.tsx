/// <reference types="vite/client" />
import { useState } from 'react';
import { cn } from '@/shared/lib/cn';
import type { ChartAsset } from './chartAssets';

const icons = import.meta.glob<string>('./coins/*.svg', {
  eager: true,
  query: '?inline',
  import: 'default',
});

// Binance public asset directory, assetCode → logoUrl
const tokens: Record<string, string> = {
  BNB: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20220218/94863af2-c980-42cf-a139-7b9f462a36c2.png',
  AVAX: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20200922/3fc414d2-c33b-4c01-8138-0b0acac5657b.png',
  SUI: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20250426/29b2a289-c671-4a28-ba59-4b57bb748900.jpg',
  BTC: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/87496d50-2408-43e1-ad4c-78b47b448a6a.png',
  ETH: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/3a8c9fe6-2a76-4ace-aa07-415d994de6f0.png',
  LINK: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/1eda1f7f-585a-4f16-abd7-a7104221414a.png',
  XRP: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/4766a9cc-8545-4c2b-bfa4-cad2be91c135.png',
  ADA: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/3bc4f3c3-c142-4379-9ebd-a72f332776bc.png',
  DOGE: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/22ef2baf-b210-4882-afd9-1317bb7a3603.png',
  SOL: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20230404/b2f0c70f-4fb2-4472-9fe7-480ad1592421.png',
  UNI: 'https://bin.bnbstatic.com/image/admin_mgs_image_upload/20201110/1992e2e5-4f39-4a1a-a891-fe8afefc1e59.png',
};
const companies: Record<string, string> = {
  NVDA: 'nvidia',
  AAPL: 'apple',
  MSFT: 'microsoft',
  AMZN: 'amazon',
  GOOGL: 'alphabet',
  META: 'meta-platforms',
  TSLA: 'tesla',
  AVGO: 'broadcom',
  TSM: 'taiwan-semiconductor',
  AMD: 'advanced-micro-devices',
  NFLX: 'netflix',
};
export function CoinIcon({ asset, className }: { asset: ChartAsset; className?: string }) {
  const [failed, setFailed] = useState('');
  const code = asset.label.split('/')[0];
  const primary =
    asset.category === 'stock'
      ? 'https://s3-symbol-logo.tradingview.com/' + companies[code] + '.svg'
      : tokens[code];
  const src = failed === primary ? icons['./coins/' + code + '.svg'] : primary;
  const size = cn('size-[22px] shrink-0 rounded-full', className);
  return src ? (
    <img
      src={src}
      referrerPolicy="no-referrer"
      onError={() => setFailed(primary)}
      alt=""
      width={22}
      height={22}
      className={cn(size, asset.category === 'stock' && 'bg-foreground/10')}
    />
  ) : (
    <span
      aria-hidden
      className={cn(size, 'grid place-items-center bg-ai/15 text-[10px] font-semibold text-ai')}
    >
      {code[0]}
    </span>
  );
}
