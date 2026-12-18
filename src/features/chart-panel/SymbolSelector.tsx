import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useMarketStore } from '@/shared/binance/marketStore';
import { cn, formatPrice } from '@/shared/lib/cn';
import { findChartAsset, SPOT_ASSETS, STOCK_ASSETS, type AssetCategory, type ChartAsset } from './chartAssets';
import { CoinIcon } from './CoinIcon';

type CategoryTab = 'all' | AssetCategory;

export function SymbolSelector({
  value,
  onChange,
}: {
  value: ChartAsset;
  onChange: (asset: ChartAsset) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const closingTickers = useRef(useMarketStore.getState().tickers);

  const [open, setOpen] = useState(false);
  const tickers = useMarketStore(s => open ? s.tickers : null);
  const [tab, setTab] = useState<CategoryTab>('all');
  const [query, setQuery] = useState('');
  const contracts = useMarketStore(s => s.contracts);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...contracts.map(findChartAsset), ...SPOT_ASSETS, ...STOCK_ASSETS].filter((item) => {
      if (tab !== 'all' && item.category !== tab) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.nameZh.toLowerCase().includes(q)
      );
    });
  }, [tab, query, contracts]);

  return (
    <Popover open={open} onOpenChange={(next) => {
      if (!next) closingTickers.current = useMarketStore.getState().tickers;
      setOpen(next);
      if (next) setQuery('');
    }}>
      <PopoverTrigger
        type="button"
        aria-label="切换交易对或美股标的"
        className={cn(
          'inline-flex min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-lg bg-muted px-2 py-1.5 text-[15px] leading-5 font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring @[520px]:text-base',
          open && 'bg-secondary ring-1 ring-border'
        )}
      >
        <CoinIcon asset={value} />
        <span className="truncate">{value.label}</span>
        {value.category !== 'crypto' && (
          <span className="rounded bg-ai/15 px-1 py-px text-[9px] font-medium text-ai">{value.category==='spot'?'现货':'美股'}</span>
        )}
        <ChevronDown
          className={cn(
            'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
            open && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </PopoverTrigger>

      <PopoverContent
        aria-label="切换交易对或美股标的"
        side="bottom"
        align="start"
        sideOffset={10}
        collisionPadding={8}
        initialFocus={() => inputRef.current}
        className="z-50 flex w-72 max-w-[calc(100vw-1rem)] flex-col rounded-xl border border-border bg-popover text-popover-foreground shadow-xl motion-safe:transition-[opacity,transform] motion-safe:duration-150 motion-safe:ease-out data-[starting-style]:-translate-y-1 data-[starting-style]:opacity-0 data-[ending-style]:-translate-y-1 data-[ending-style]:opacity-0 data-[ending-style]:pointer-events-none"
      >
        <div>
          {/* 顶部搜索框 */}
          <div className="border-b border-border p-2">
            <GlassInput
              ref={inputRef}
              size="sm"
              start={<Search aria-hidden />}
              value={query}
              onValueChange={setQuery}
              aria-label="搜索加密币或美股"
              clearLabel="清除搜索"
              placeholder="搜索加密币或美股（如 BTC / NVDA）..."
              className="w-full!"
            />
          </div>

          {/* 分类页签：全部 / 加密货币 / 传统股票 */}
          <GlassTabs<CategoryTab>
            aria-label="标的分类"
            size="sm"
            value={tab}
            onValueChange={setTab}
            className="mx-1 my-1 [&_[role=radio]]:flex-1 [&_[role=radio]]:px-1"
            options={[
              { value: 'all', label: `全部 (${contracts.length + SPOT_ASSETS.length + STOCK_ASSETS.length})` },
              { value: 'crypto', label: `永续 (${contracts.length})` },
              { value: 'spot', label: `现货 (${SPOT_ASSETS.length})` },
              { value: 'stock', label: `股票 (${STOCK_ASSETS.length})` },
            ]}
          />
        </div>

        {/* 标的列表 */}
        <div role="listbox" aria-label="交易标的" className="max-h-72 overflow-y-auto rounded-b-xl p-1">
          {filtered.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              未找到匹配的标的
            </div>
          ) : (
            filtered.map(asset => {
              const selected = asset.id === value.id;
              const liveTicker = asset.coreSymbol ? (tickers ?? closingTickers.current)[asset.coreSymbol] : null;
              const hasLivePrice =
                liveTicker && Number.isFinite(liveTicker.lastPrice) && liveTicker.lastPrice > 0;
              const isUp = (liveTicker?.priceChangePercent ?? 0) >= 0;

              return (
                <button
                  key={asset.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    closingTickers.current = useMarketStore.getState().tickers;
                    onChange(asset);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                    selected ? 'bg-secondary/65' : 'hover:bg-muted/45'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <CoinIcon asset={asset} className="size-6" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <span className="truncate">{asset.label}</span>
                        {selected && <Check className="size-3 shrink-0 text-buy" />}
                      </div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {asset.nameZh}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-tabular">
                    {hasLivePrice && asset.coreSymbol ? (
                      <>
                        <div className="text-[11px] font-medium text-foreground">
                          {formatPrice(liveTicker.lastPrice, asset.coreSymbol)}
                        </div>
                        <div
                          className={cn(
                            'text-[10px]',
                            isUp ? 'text-buy' : 'text-sell'
                          )}
                        >
                          {isUp ? '+' : ''}
                          {liveTicker.priceChangePercent.toFixed(2)}%
                        </div>
                      </>
                    ) : (
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px]',
                          asset.category === 'stock'
                            ? 'bg-ai/10 text-ai'
                            : 'bg-secondary text-muted-foreground'
                        )}
                      >
                        {asset.category === 'stock' ? '美股' : asset.category==='spot'?'现货':'合约'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
