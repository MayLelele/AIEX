// 只接受带有价格语义的明确数字。指标、数量或时间即使恰好等于图上价格也不应可点击。
const priceLabel = /(?:现价|最新价|当前价|报价|价格|价位|支撑|压力|阻力|参考位置|参考价|入场|进场|开仓价|防守|失效|止损|止盈|目标|回踩|收盘|突破|跌破|站上|高点|低点|\b(?:price|support|resistance|entry|target|stop loss|SL|TP)\b)(?:价位?|位|带|区间?|边界|参考)?\s*[:：（(]?\s*(?:约为?|为|是|在|至|看)?\s*\$?\s*$/i;
const nonPriceUnit = /^\s*(?:[%％×倍枚张手个份笔根次档点万亿年月日时分秒天周]|[:：/]\s*\d|-\d{1,2}-\d|(?!USDT?\b)[a-z])/i;

interface PriceMatch {
  start: number;
  price: number;
  text: string;
}

/** 保留原文偏移，允许标签和数值分开加粗。多币种同一行有歧义时不挂线。 */
export function matchChartPrices(text: string, prices: readonly number[], symbol?: string): PriceMatch[] {
  const line = text.replace(/`[^`]*(?:`|$)/g, code => '#'.repeat(code.length)).replace(/\*\*/g, '  ');
  const base = symbol?.toUpperCase().replace(/^SPOT:|\/?USDT$/g, '');
  for (const [word] of line.toUpperCase().matchAll(/\b[A-Z0-9]+\b/g)) {
    if (/^(?:\d+[SMHDWX]?|\d*USDT?|SL|TP|K|AI|PRICE|SUPPORT|RESISTANCE|ENTRY|TARGET|STOP|LOSS)$/.test(word)) continue;
    if (word !== base && word !== base + 'USDT') return [];
  }

  const matches: PriceMatch[] = [];
  let rangeStart = -1;
  for (const match of line.matchAll(/(?<![\d.,])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?![\d_]|[.,]\d)/g)) {
    const start = match.index!;
    const raw = match[0];
    const price = Number(raw.replaceAll(',', ''));
    if (!Number.isFinite(price) || price <= 0 || !prices.includes(price)) continue;
    const end = start + raw.length;
    if (nonPriceUnit.test(line.slice(end))) continue;
    const inRange = rangeStart >= 0 && /^\s*(?:[-–—~～]|至|到)\s*\$?\s*$/.test(line.slice(rangeStart, start));
    if (!inRange && !priceLabel.test(line.slice(Math.max(0, start - 32), start))) continue;
    matches.push({ start, price, text: raw });
    rangeStart = end;
  }
  return matches;
}
