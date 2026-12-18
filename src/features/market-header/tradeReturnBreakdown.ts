import type { OrderSource, TradeRecord } from '@/shared/paper-engine/paperStore';

export const RETURN_SOURCES = [
  { id: 'manual', label: '手动下单' },
  { id: 'deepseek', label: 'DeepSeek' },
  { id: 'macro', label: '宏观猎手' },
  { id: 'technical', label: 'K 线巡航' },
  { id: 'whale', label: '聪明钱捕手' },
  { id: 'oneClick', label: 'AI 一键执行' },
  { id: 'mixed', label: '混合来源' },
  { id: 'unknown', label: '未标注 AI 来源' },
] as const;

export type ReturnSource = typeof RETURN_SOURCES[number]['id'];

function identifyOrigin(source: OrderSource, note?: string): ReturnSource {
  if (source === 'MANUAL') return 'manual';
  // Only inspect the structured strategy prefix. The news headline may mention other tools.
  const prefix = note?.replace(/^\[限价触发\]\s*/, '').match(/^\[([^\]]+)\]/)?.[1];
  if (!prefix) return 'unknown';
  if (/^(?:🧠\s*)?DeepSeek\s*·/.test(prefix)) return 'deepseek';
  if (/^(?:🦅\s*)?宏观猎手\s*·/.test(prefix)) return 'macro';
  if (/^(?:📈\s*)?K\s*线巡航\s*·/.test(prefix)) return 'technical';
  if (/^(?:🐋\s*)?聪明钱捕手\s*·/.test(prefix)) return 'whale';
  if (/^(?:⚖️\s*)?均衡顺势$|^(?:🛡️\s*)?稳健挂单$|^(?:⚡\s*)?激进追击$|锁仓对冲/.test(prefix)) return 'oneClick';
  return 'unknown';
}

export function summarizeTradeOrigins(trades: TradeRecord[]) {
  const origins = new Map<string, ReturnSource>();
  const settled: { trade: TradeRecord; realized: number; origin: ReturnSource }[] = [];
  const chronological = [...trades].reverse().sort((a, b) => a.timestamp - b.timestamp);
  for (const trade of chronological) {
    const positionId = trade.positionId;
    const previous = positionId ? origins.get(positionId) : undefined;
    if (trade.action.startsWith('OPEN_')) {
      const origin = identifyOrigin(trade.source, trade.note);
      if (positionId) origins.set(positionId, previous && previous !== origin ? 'mixed' : origin);
    } else if (typeof trade.realizedPnl === 'number' && Number.isFinite(trade.realizedPnl)) {
      settled.push({ trade, realized: trade.realizedPnl, origin: previous ?? identifyOrigin(trade.source) });
    }
    if (positionId && trade.action.startsWith('CLOSE_')) origins.delete(positionId);
  }
  return settled;
}
