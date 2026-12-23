import type { StrategyInterval } from '@/shared/ai-pro/types';
import type { SymbolCode } from '@/shared/binance/types';

export interface ParsedField {
  label: string;
  value: string;
  /** true 表示来自用户描述，false 表示系统补的默认值 */
  stated: boolean;
}

export interface AiStrategyProposal {
  source: 'TEXT' | 'PINE';
  suggestedName: string;
  symbol: SymbolCode;
  interval: StrategyInterval;
  summary: string;
  compiledPrompt: string;
  fields: ParsedField[];
  /** 描述里提到、但运行引擎不会执行的部分 */
  ignored: string[];
}

const PINE = /\/\/\s*@version|\bta\.\w+\s*\(|\bstrategy\s*(?:\(|\.entry|\.exit)/;

/** 取出 Pine 里的数字常量，含 input() / input.int() 的默认值。 */
function pineConstants(code: string): Map<string, number> {
  const out = new Map<string, number>();
  const re = /(\w+)\s*=\s*(?:input(?:\.(?:int|float))?\s*\(\s*(?:defval\s*=\s*)?)?(\d+(?:\.\d+)?)/g;
  for (const [, name, value] of code.matchAll(re)) out.set(name, Number(value));
  return out;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

/** 把自然语言或 Pine Script 解析为引擎支持的 EMA 交叉规则，并列出没有被采用的条件。 */
export function buildProposal(raw: string, oneShot: boolean): AiStrategyProposal {
  const isPine = PINE.test(raw);
  const upper = raw.toUpperCase();
  const constants = isPine ? pineConstants(raw) : new Map<string, number>();
  const ignored: string[] = [];

  const statedSymbol = upper.includes('ETH') ? 'ETHUSDT' : upper.includes('SOL') ? 'SOLUSDT' : upper.includes('BTC') ? 'BTCUSDT' : null;
  const symbol: SymbolCode = statedSymbol ?? 'BTCUSDT';
  const coin = symbol.replace('USDT', '');
  const otherCoin = upper.match(/\b(DOGE|XRP|BNB|ADA|AVAX|SUI|LINK|UNI|TRX|PEPE|TON|LTC)(?:USDT)?\b/);
  if (otherCoin) ignored.push(`${otherCoin[1]} 暂不支持，目前可选 BTC、ETH、SOL`);

  const isHedge = !isPine && /对冲|套保|现货/.test(raw);
  const statedInterval: StrategyInterval | null = /4h|4\s*小时|["']240["']/i.test(raw)
    ? '4h'
    : /1h|1\s*小时|["']60["']/i.test(raw)
      ? '1h'
      : /15m|15\s*分/i.test(raw)
        ? '15m'
        : null;
  const interval = statedInterval ?? (isHedge ? '1h' : '15m');
  const otherInterval = raw.match(/(?<![\d.])(?:1|3|5|30)\s*(?:m\b|分钟)|日线|周线|(?<![\d.])1d\b/i);
  if (otherInterval) ignored.push(`${otherInterval[0].trim()} 周期暂不支持，目前可选 15m、1h、4h`);

  let ema: [number, number] | null = null;
  if (isPine) {
    const lengths = [...raw.matchAll(/ta\.ema\s*\(\s*[\w.]+\s*,\s*(\w+)\s*\)/g)]
      .map(([, arg]) => (/^\d+$/.test(arg) ? Number(arg) : constants.get(arg)))
      .filter((n): n is number => n !== undefined);
    if (lengths.length >= 2) ema = [Math.min(lengths[0], lengths[1]), Math.max(lengths[0], lengths[1])];
    else ignored.push('没有找到两条 ta.ema 均线，已改用默认 EMA 组合');
  } else {
    const pair = raw.match(/EMA\s*(\d{1,3})\s*(?:[/,，、和与]|上穿|下穿)\s*(?:EMA\s*)?(\d{1,3})/i);
    if (pair) ema = [Math.min(+pair[1], +pair[2]), Math.max(+pair[1], +pair[2])];
  }
  const statedEma = ema !== null;
  const asked = ema ?? (isHedge ? [20, 50] : [12, 26]);
  const fast = clamp(asked[0], 5, 60);
  const slow = Math.max(fast + 1, clamp(asked[1], 20, 200));
  if (statedEma && (fast !== asked[0] || slow !== asked[1])) {
    ignored.push(`EMA ${asked[0]}/${asked[1]} 超出可用范围，已调整为 ${fast}/${slow}`);
  }

  const fromPine = (re: RegExp) => [...constants].find(([name]) => re.test(name))?.[1];
  const levMatch = isPine ? null : raw.match(/(\d+)\s*[xX倍]/);
  const leverage = levMatch ? clamp(Number(levMatch[1]), 1, 15) : isHedge ? 2 : 5;
  if (levMatch && Number(levMatch[1]) > 15) ignored.push(`${levMatch[1]}x 超出风控上限，已降为 15x`);

  const wan = isPine ? null : raw.match(/(\d+(?:\.\d+)?)\s*万/);
  const usd = isPine ? null : raw.match(/(\d+(?:\.\d+)?)\s*(?:[uU]\b|USDT)/i);
  const mentioned = wan ? Number(wan[1]) * 10_000 : usd ? Number(usd[1]) : null;
  const wanted = mentioned === null ? 1500 : isHedge ? mentioned * 0.05 : mentioned;
  const budget = Math.round(clamp(wanted, 200, 5000));
  if (mentioned !== null && budget !== Math.round(mentioned)) {
    ignored.push(
      isHedge
        ? `现货 ${mentioned.toLocaleString('en-US')} U 不会读取或对冲全额，单笔预算按 ${budget} U 设置`
        : `金额 ${mentioned.toLocaleString('en-US')} U 超出单笔范围，已设为 ${budget} U`
    );
  }

  const slText = raw.match(/止损\s*(\d+(?:\.\d+)?)\s*%?/)?.[1];
  const tpText = raw.match(/止盈\s*(\d+(?:\.\d+)?)\s*%?/)?.[1];
  const slRaw = isPine ? fromPine(/^(sl(?![a-z])|stop)/i) : slText ? Number(slText) : undefined;
  const tpRaw = isPine ? fromPine(/^(tp(?![a-z])|take|profit)/i) : tpText ? Number(tpText) : undefined;
  const stopLoss = clamp(slRaw || (isHedge ? 1.5 : 1.8), 0.3, 15);
  const takeProfit = clamp(tpRaw || (isHedge ? 4 : 5), 0.5, 30);
  if (slRaw && slRaw !== stopLoss) ignored.push(`止损 ${slRaw}% 超出可用范围，已调整为 ${stopLoss}%`);
  if (tpRaw && tpRaw !== takeProfit) ignored.push(`止盈 ${tpRaw}% 超出可用范围，已调整为 ${takeProfit}%`);

  const indicators: Array<[RegExp, string]> = [
    [/RSI|超卖|超买/i, 'RSI 超买超卖条件'],
    [/MACD/i, 'MACD 条件'],
    [/布林|BOLL|ta\.bb/i, '布林带条件'],
    [/成交量|放量|ta\.(?:vwap|obv)|\bvolume\b/i, '成交量条件'],
    [/ta\.(?:sma|wma|rma|atr|supertrend)/i, '其他 Pine 指标'],
  ];
  for (const [re, label] of indicators) if (re.test(raw)) ignored.push(`${label}不参与触发，仅按 EMA 交叉开平仓`);
  if (isHedge || /只做多|只做空|仅做多|仅做空|只开空|只开多/.test(raw)) {
    ignored.push('不支持限定单一方向，EMA 金叉会做多、死叉会做空');
  }
  if (/套利|做市|高频|剥头皮/.test(raw)) ignored.push('套利、做市和高频类策略暂不支持');

  const mode = oneShot ? '单笔' : '连续';
  const kind = isPine ? 'Pine 导入策略' : isHedge ? '对冲参考策略' : 'EMA 趋势策略';
  return {
    source: isPine ? 'PINE' : 'TEXT',
    suggestedName: `${coin} ${interval} ${kind}`,
    symbol,
    interval,
    summary: `${symbol} ${interval} K 线收盘时，EMA${fast} 上穿 EMA${slow} 做多、下穿做空；${leverage}x 杠杆，每次 ${budget} U，止损 ${stopLoss}%，止盈 ${takeProfit}%，出现反向交叉时平仓。`,
    compiledPrompt: `构建 ${symbol} ${interval} ${mode}合约策略：EMA${fast}/${slow} 交叉触发，${leverage}x 杠杆，单笔预算 ${budget} USDT，硬止损 ${stopLoss}%，止盈 ${takeProfit}%`,
    fields: [
      { label: '标的', value: coin, stated: statedSymbol !== null },
      { label: '周期', value: interval, stated: statedInterval !== null },
      { label: '均线', value: `EMA ${fast}/${slow}`, stated: statedEma },
      { label: '杠杆', value: `${leverage}x`, stated: levMatch !== null },
      { label: '单笔预算', value: `${budget} U`, stated: mentioned !== null },
      { label: '止损', value: `${stopLoss}%`, stated: Boolean(slRaw) },
      { label: '止盈', value: `${takeProfit}%`, stated: Boolean(tpRaw) },
    ],
    ignored,
  };
}
