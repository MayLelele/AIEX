import type { SymbolCode } from '@/shared/binance/types';
import type {
  AiStrategy,
  HubTemplate,
  MarketType,
  StrategyCategory,
  StrategyInterval,
  StrategyNode,
} from './types';

export const HUB_TEMPLATES: HubTemplate[] = [
  {
    id: 'hub-btc-trend',
    name: 'BTC 趋势突破 · 顺势追踪策略',
    category: 'TRADING',
    tag: '永续合约 · 趋势',
    symbol: 'BTCUSDT',
    marketType: 'USDS_M_FUTURES',
    interval: '1h',
    summary:
      '基于 EMA20/50 金叉叠加成交量放量突破，结合 AI 聪明钱共识过滤假突破，1R 浮盈自动落袋 50% 并移动保本止损。',
    prompt:
      '构建一个 BTCUSDT 1h 永续合约趋势策略：EMA20 上穿 EMA50 且 RSI 在 48~68 区间、放量突破时做多，最大 10x 杠杆，单笔预算 2000 USDT，止损 2.0%，止盈 5.0%，开启 1R 分批保本。',
    backtestPreview: {
      return90dPct: 28.4,
      winRatePct: 56.2,
      maxDrawdownPct: 7.8,
      sharpeRatio: 2.14,
    },
    usersCount: 4280,
  },
  {
    id: 'hub-eth-reversion',
    name: 'ETH 布林极值 · 高胜率均值回归',
    category: 'TRADING',
    tag: '永续合约 · 震荡',
    symbol: 'ETHUSDT',
    marketType: 'USDS_M_FUTURES',
    interval: '15m',
    summary:
      '当 ETH 击穿 2.2 倍标准差布林带且 RSI 进入超卖/超买区时逆向建仓，配合极端资金费率过滤，博弈快速均值回归。',
    prompt:
      '构建一个 ETHUSDT 15m 布林带均值回归策略：价格跌破下轨 2.2σ 且 RSI < 30 时做多，最大 5x 杠杆，单笔预算 1500 USDT，止损 1.5%，止盈 3.2%。',
    backtestPreview: {
      return90dPct: 19.6,
      winRatePct: 68.5,
      maxDrawdownPct: 5.4,
      sharpeRatio: 1.92,
    },
    usersCount: 3190,
  },
  {
    id: 'hub-sol-dca-spot',
    name: 'SOL 智能定投 · 逢跌加仓现货策略',
    category: 'TRADING',
    tag: '现货 · 定投',
    symbol: 'SOLUSDT',
    marketType: 'SPOT',
    interval: '4h',
    summary:
      '现货无杠杆运行，当 SOL 4h 回调超过 3.5% 且情绪指标未进入极端恐慌时分批吸筹，反弹 8% 分批止盈。',
    prompt:
      '帮我创建一个 SOLUSDT 4h 现货智能定投策略：回撤超过 3.5% 分批买入，每次 500 USDT，无杠杆，止盈 8%，最大单日亏损限制 300 USDT。',
    backtestPreview: {
      return90dPct: 24.1,
      winRatePct: 64.0,
      maxDrawdownPct: 9.2,
      sharpeRatio: 1.78,
    },
    usersCount: 2850,
  },
  {
    id: 'hub-smart-money-radar',
    name: '鲸鱼异动 · 聪明钱机会发现雷达',
    category: 'OPPORTUNITY',
    tag: '机会发现 · 信号',
    symbol: 'BTCUSDT',
    marketType: 'USDS_M_FUTURES',
    interval: '15m',
    summary:
      '持续追踪 Hyperliquid 顶级交易员多空仓位偏移与资金费率异动，仅输出高置信度交易机会提醒，不自动下单。',
    prompt:
      '创建一个 BTCUSDT 15m 机会发现策略：当聪明钱多空共识 > 70% 且资金费率偏离均值时推送交易机会报告，仅信号提醒不自动执行。',
    backtestPreview: {
      return90dPct: 15.2,
      winRatePct: 61.8,
      maxDrawdownPct: 4.1,
      sharpeRatio: 1.65,
    },
    usersCount: 5120,
  },
  {
    id: 'hub-daily-insight',
    name: '每日盘前 · AI 宏观与盘面洞察简报',
    category: 'INSIGHT',
    tag: '市场洞察 · 报告',
    symbol: 'BTCUSDT',
    marketType: 'SPOT',
    interval: '4h',
    summary:
      '每日定时聚合币安盘口深度、资金费率、重要宏观经济日历与突发快讯，自动生成结构化盘面风险评估报告。',
    prompt:
      '生成每日 BTC/ETH/SOL 市场洞察工作流：汇总 24h 涨跌幅、资金费率与重要宏观事件，每日定时输出简报，无交易执行权限。',
    backtestPreview: {
      return90dPct: 0,
      winRatePct: 0,
      maxDrawdownPct: 0,
      sharpeRatio: 0,
    },
    usersCount: 6840,
  },
];

export function buildDefaultNodes(opts: {
  symbol: SymbolCode;
  marketType: MarketType;
  interval: StrategyInterval;
  category: StrategyCategory;
  leverage?: number;
  budgetUsd?: number;
  stopLossPct?: number;
  takeProfitPct?: number;
  rsiLow?: number;
  rsiHigh?: number;
  emaFast?: number;
  emaSlow?: number;
  partialTp?: boolean;
}): StrategyNode[] {
  const isInsightOnly = opts.category !== 'TRADING';
  const leverage = opts.marketType === 'SPOT' ? 1 : (opts.leverage ?? 10);
  const budgetUsd = opts.budgetUsd ?? 2000;
  const stopLossPct = opts.stopLossPct ?? 2.0;
  const takeProfitPct = opts.takeProfitPct ?? 5.0;
  const rsiLow = opts.rsiLow ?? 35;
  const rsiHigh = opts.rsiHigh ?? 68;
  const emaFast = opts.emaFast ?? 20;
  const emaSlow = opts.emaSlow ?? 50;

  return [
    {
      id: 'node-data',
      kind: 'DATA_SOURCE',
      title: '行情与情报数据源',
      subtitle: `${opts.symbol} · ${opts.interval} K 线 + 资金费率`,
      enabled: true,
      params: [
        {
          key: 'symbol',
          label: '交易标的',
          value: opts.symbol,
          type: 'select',
          options: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
        },
        {
          key: 'interval',
          label: 'K 线周期',
          value: opts.interval,
          type: 'select',
          options: ['15m', '1h', '4h'],
        },
        {
          key: 'includeFunding',
          label: '订阅资金费率与盘口',
          value: true,
          type: 'boolean',
        },
      ],
    },
    {
      id: 'node-signal',
      kind: 'SIGNAL',
      title: '技术指标与信号触发',
      subtitle: `EMA${emaFast}/${emaSlow} + RSI(${rsiLow}~${rsiHigh})`,
      enabled: true,
      params: [
        { key: 'emaFast', label: '快线 EMA', value: emaFast, type: 'number', min: 5, max: 60, step: 1 },
        { key: 'emaSlow', label: '慢线 EMA', value: emaSlow, type: 'number', min: 20, max: 200, step: 5 },
        { key: 'rsiLow', label: 'RSI 下限', value: rsiLow, type: 'number', min: 15, max: 50, step: 1 },
        { key: 'rsiHigh', label: 'RSI 上限', value: rsiHigh, type: 'number', min: 55, max: 85, step: 1 },
        { key: 'volumeConfirm', label: '要求成交量放大', value: true, type: 'boolean' },
      ],
    },
    {
      id: 'node-ai-filter',
      kind: 'AI_RISK_FILTER',
      title: 'AI 语义研判与风控护栏',
      subtitle: '聪明钱共识 + 新闻冲击过滤 + 限额校验',
      enabled: true,
      optional: true,
      params: [
        { key: 'minConfidence', label: 'AI 最低置信度', value: 72, unit: '%', type: 'number', min: 50, max: 95, step: 1 },
        { key: 'smartMoneyGate', label: '聪明钱同向过滤', value: true, type: 'boolean' },
        { key: 'maxDailyLossUsd', label: '单日最大亏损熔断', value: 600, unit: 'USDT', type: 'number', min: 50, max: 10000, step: 50 },
      ],
    },
    {
      id: 'node-exec',
      kind: 'EXECUTION',
      title: isInsightOnly ? '信号推送器（仅研判）' : '交易执行器（子账户隔离）',
      subtitle: isInsightOnly
        ? '仅推送分析报告，不触发实盘下单'
        : `${opts.marketType === 'SPOT' ? '现货' : 'USDS-M 合约'} · ${leverage}x · ${budgetUsd} USDT`,
      enabled: !isInsightOnly,
      optional: isInsightOnly,
      params: [
        {
          key: 'marketType',
          label: '交易市场',
          value: opts.marketType,
          type: 'select',
          options: ['USDS_M_FUTURES', 'SPOT'],
        },
        { key: 'budgetUsd', label: '单笔名义预算', value: budgetUsd, unit: 'USDT', type: 'number', min: 100, max: 50000, step: 100 },
        { key: 'leverage', label: '杠杆倍数', value: leverage, unit: 'x', type: 'number', min: 1, max: 20, step: 1 },
        {
          key: 'orderType',
          label: '委托方式',
          value: 'LIMIT_POST_ONLY',
          type: 'select',
          options: ['LIMIT_POST_ONLY', 'MARKET'],
        },
      ],
    },
    {
      id: 'node-exit',
      kind: 'EXIT_GUARD',
      title: '止盈止损与紧急熔断',
      subtitle: `SL -${stopLossPct}% / TP +${takeProfitPct}% · 保本守护`,
      enabled: !isInsightOnly,
      optional: isInsightOnly,
      params: [
        { key: 'stopLossPct', label: '硬止损比例', value: stopLossPct, unit: '%', type: 'number', min: 0.3, max: 15, step: 0.1 },
        { key: 'takeProfitPct', label: '目标止盈比例', value: takeProfitPct, unit: '%', type: 'number', min: 0.5, max: 30, step: 0.2 },
        { key: 'partialTp', label: '1R 落袋 50% + 移至保本', value: opts.partialTp ?? true, type: 'boolean' },
        { key: 'closeOnDeactivate', label: '停用策略自动平仓撤单', value: true, type: 'boolean' },
      ],
    },
  ];
}

function getParam(nodes: StrategyNode[], nodeId: string, key: string, fallback: string | number | boolean) {
  const node = nodes.find((n) => n.id === nodeId);
  const found = node?.params.find((p) => p.key === key);
  return found ? found.value : fallback;
}

export function generatePythonFromNodes(strategy: {
  name: string;
  version: string;
  symbol: SymbolCode;
  marketType: MarketType;
  interval: StrategyInterval;
  category: StrategyCategory;
  nodes: StrategyNode[];
}): string {
  const emaFast = getParam(strategy.nodes, 'node-signal', 'emaFast', 20);
  const emaSlow = getParam(strategy.nodes, 'node-signal', 'emaSlow', 50);
  const rsiLow = getParam(strategy.nodes, 'node-signal', 'rsiLow', 35);
  const rsiHigh = getParam(strategy.nodes, 'node-signal', 'rsiHigh', 68);
  const minConf = getParam(strategy.nodes, 'node-ai-filter', 'minConfidence', 72);
  const maxDailyLoss = getParam(strategy.nodes, 'node-ai-filter', 'maxDailyLossUsd', 600);
  const budgetUsd = getParam(strategy.nodes, 'node-exec', 'budgetUsd', 2000);
  const leverage = getParam(strategy.nodes, 'node-exec', 'leverage', 10);
  const orderType = getParam(strategy.nodes, 'node-exec', 'orderType', 'LIMIT_POST_ONLY');
  const slPct = getParam(strategy.nodes, 'node-exit', 'stopLossPct', 2.0);
  const tpPct = getParam(strategy.nodes, 'node-exit', 'takeProfitPct', 5.0);
  const partialTp = getParam(strategy.nodes, 'node-exit', 'partialTp', true);
  const aiFilterOn = strategy.nodes.find((n) => n.id === 'node-ai-filter')?.enabled ?? true;
  const execOn = strategy.nodes.find((n) => n.id === 'node-exec')?.enabled ?? true;

  return `# AIEX v2 Strategy Workflow
# Strategy: ${strategy.name} (${strategy.version})
# Isolation: Dedicated AI Strategy Sub-Account | Withdraw: DISABLED

from aiex_sdk import Strategy, Indicators, RiskGuard, SubAccountClient

class GeneratedStrategy(Strategy):
    SYMBOL = "${strategy.symbol}"
    MARKET = "${strategy.marketType}"
    INTERVAL = "${strategy.interval}"
    LEVERAGE = ${leverage}
    BUDGET_USDT = ${budgetUsd}
    MAX_DAILY_LOSS_USDT = ${maxDailyLoss}

    def on_bar(self, ctx: SubAccountClient, bars):
        # 1. 硬风控前置检查（严禁绕过）
        if RiskGuard.is_kill_switch_active() or ctx.daily_pnl <= -self.MAX_DAILY_LOSS_USDT:
            return ctx.halt_and_notify("触发单日亏损或全局熔断保护")

        # 2. 技术指标计算
        ema_fast = Indicators.ema(bars.close, ${emaFast})
        ema_slow = Indicators.ema(bars.close, ${emaSlow})
        rsi_14 = Indicators.rsi(bars.close, 14)

        long_signal = (ema_fast[-1] > ema_slow[-1]) and (${rsiLow} <= rsi_14[-1] <= ${rsiHigh})
        short_signal = (ema_fast[-1] < ema_slow[-1]) and (rsi_14[-1] <= ${rsiLow})

        # 3. AI 语义与聪明钱过滤
        if ${aiFilterOn ? 'True' : 'False'}:
            confidence = ctx.ai_consensus_score(self.SYMBOL)
            if confidence < ${minConf}:
                return ctx.skip("AI 置信度低于阈值")

        # 4. 执行与止盈止损守护
        if not ${execOn ? 'True' : 'False'}:
            if long_signal or short_signal:
                return ctx.push_insight_alert(self.SYMBOL, "LONG" if long_signal else "SHORT")
            return

        if long_signal and not ctx.has_position(self.SYMBOL):
            ctx.place_order(
                symbol=self.SYMBOL,
                side="LONG",
                order_type="${orderType}",
                notional_usdt=self.BUDGET_USDT,
                leverage=self.LEVERAGE,
                stop_loss_pct=${slPct},
                take_profit_pct=${tpPct},
                partial_tp_breakeven=${partialTp ? 'True' : 'False'},
            )
`;
}

export function syncNodeSubtitles(nodes: StrategyNode[]): StrategyNode[] {
  return nodes.map((node) => {
    const p = (k: string) => node.params.find((x) => x.key === k)?.value;
    if (node.id === 'node-data') {
      return { ...node, subtitle: `${p('symbol')} · ${p('interval')} K 线 + 资金费率` };
    }
    if (node.id === 'node-signal') {
      return {
        ...node,
        subtitle: `EMA${p('emaFast')}/${p('emaSlow')} + RSI(${p('rsiLow')}~${p('rsiHigh')})`,
      };
    }
    if (node.id === 'node-ai-filter') {
      return {
        ...node,
        subtitle: `置信度 ≥${p('minConfidence')}% · 日亏熔断 ${p('maxDailyLossUsd')}U`,
      };
    }
    if (node.id === 'node-exec') {
      const m = p('marketType') === 'SPOT' ? '现货' : 'USDS-M 合约';
      return {
        ...node,
        subtitle: node.enabled
          ? `${m} · ${p('leverage')}x · ${p('budgetUsd')} USDT`
          : '仅推送分析报告，不自动下单',
      };
    }
    if (node.id === 'node-exit') {
      return {
        ...node,
        subtitle: `SL -${p('stopLossPct')}% / TP +${p('takeProfitPct')}%${p('partialTp') ? ' · 1R保本' : ''}`,
      };
    }
    return node;
  });
}

/**
 * 解析用户自然语言指令，确定性更新策略画布参数并返回变更清单
 */
export function compilePromptIntoStrategy(
  current: AiStrategy,
  promptText: string,
  targetNodeId?: string
): { updated: AiStrategy; changes: string[]; assistantReply: string } {
  const text = promptText.trim();
  const upper = text.toUpperCase();
  const changes: string[] = [];

  let nextSymbol: SymbolCode = current.symbol;
  if (upper.includes('ETH')) nextSymbol = 'ETHUSDT';
  else if (upper.includes('SOL')) nextSymbol = 'SOLUSDT';
  else if (upper.includes('BTC')) nextSymbol = 'BTCUSDT';

  let nextInterval: StrategyInterval = current.interval;
  if (text.includes('15m') || text.includes('15分')) nextInterval = '15m';
  else if (text.includes('4h') || text.includes('4小时')) nextInterval = '4h';
  else if (text.includes('1h') || text.includes('1小时')) nextInterval = '1h';

  let nextMarket: MarketType = current.marketType;
  if (text.includes('现货') || upper.includes('SPOT')) nextMarket = 'SPOT';
  else if (text.includes('合约') || text.includes('永续') || upper.includes('FUTURES')) {
    nextMarket = 'USDS_M_FUTURES';
  }

  const levMatch = text.match(/(\d{1,2})\s*[xX倍]/);
  const slMatch = text.match(/止损\s*(\d+(?:\.\d+)?)\s*%/);
  const tpMatch = text.match(/止盈\s*(\d+(?:\.\d+)?)\s*%/);
  const budgetMatch = text.match(/(?:预算|金额|本金|仓位|每次|单笔)\s*(\d{2,6})\s*(?:u|usdt|U|USDT)?/);
  const dailyLossMatch = text.match(/(?:日亏|单日最大亏损|每日亏损)\s*(\d{2,6})/);
  const rsiLowMatch = text.match(/RSI\s*[<≤]\s*(\d{2})/i);
  const confMatch = text.match(/置信度\s*[>≥]?\s*(\d{2})/);
  const emaPairMatch = text.match(/EMA\s*(\d{1,2})\s*[/,，\s]\s*(\d{2,3})/i);
  const nameMatch = text.match(/(?:命名为|改名为|策略名[：:])\s*([^\s，。,;；]{2,24})/);
  const wantsMarketOrder = text.includes('市价');
  const wantsLimitOrder = text.includes('限价') || text.includes('挂单');

  const nextNodes = current.nodes.map((node) => ({
    ...node,
    annotation: node.id === targetNodeId ? text : node.annotation,
    params: node.params.map((param) => {
      if (node.id === 'node-data' && param.key === 'symbol' && nextSymbol !== current.symbol) {
        changes.push(`交易标的更新为 ${nextSymbol}`);
        return { ...param, value: nextSymbol };
      }
      if (node.id === 'node-data' && param.key === 'interval' && nextInterval !== current.interval) {
        changes.push(`K 线周期切换为 ${nextInterval}`);
        return { ...param, value: nextInterval };
      }
      if (node.id === 'node-exec' && param.key === 'marketType' && nextMarket !== current.marketType) {
        changes.push(`市场类型调整为 ${nextMarket === 'SPOT' ? '现货' : 'USDS-M 永续合约'}`);
        return { ...param, value: nextMarket };
      }
      if (node.id === 'node-exec' && param.key === 'leverage' && levMatch) {
        const lev = Math.min(20, Math.max(1, Number(levMatch[1])));
        changes.push(`杠杆上限调整为 ${lev}x`);
        return { ...param, value: nextMarket === 'SPOT' ? 1 : lev };
      }
      if (node.id === 'node-exec' && param.key === 'budgetUsd' && budgetMatch) {
        const budget = Math.min(50000, Math.max(100, Number(budgetMatch[1])));
        changes.push(`单笔预算调整为 ${budget} USDT`);
        return { ...param, value: budget };
      }
      if (node.id === 'node-exit' && param.key === 'stopLossPct' && slMatch) {
        const sl = Math.min(15, Math.max(0.3, Number(slMatch[1])));
        changes.push(`硬止损比例更新为 -${sl}%`);
        return { ...param, value: sl };
      }
      if (node.id === 'node-exit' && param.key === 'takeProfitPct' && tpMatch) {
        const tp = Math.min(30, Math.max(0.5, Number(tpMatch[1])));
        changes.push(`目标止盈比例更新为 +${tp}%`);
        return { ...param, value: tp };
      }
      if (node.id === 'node-ai-filter' && param.key === 'maxDailyLossUsd' && dailyLossMatch) {
        const dl = Math.min(10000, Math.max(50, Number(dailyLossMatch[1])));
        changes.push(`单日亏损熔断阈值更新为 ${dl} USDT`);
        return { ...param, value: dl };
      }
      if (node.id === 'node-ai-filter' && param.key === 'minConfidence' && confMatch) {
        const cf = Math.min(95, Math.max(50, Number(confMatch[1])));
        changes.push(`AI 最低置信度门槛更新为 ${cf}%`);
        return { ...param, value: cf };
      }
      if (node.id === 'node-signal' && param.key === 'rsiLow' && rsiLowMatch) {
        const r = Math.min(50, Math.max(15, Number(rsiLowMatch[1])));
        changes.push(`RSI 触发下限更新为 ${r}`);
        return { ...param, value: r };
      }
      if (node.id === 'node-signal' && param.key === 'emaFast' && emaPairMatch) {
        const f = Math.min(60, Math.max(5, Number(emaPairMatch[1])));
        changes.push(`快线 EMA 更新为 ${f}`);
        return { ...param, value: f };
      }
      if (node.id === 'node-signal' && param.key === 'emaSlow' && emaPairMatch) {
        const slw = Math.min(200, Math.max(20, Number(emaPairMatch[2])));
        changes.push(`慢线 EMA 更新为 ${slw}`);
        return { ...param, value: slw };
      }
      if (node.id === 'node-exec' && param.key === 'orderType' && (wantsMarketOrder || wantsLimitOrder)) {
        const ot = wantsMarketOrder ? 'MARKET' : 'LIMIT_POST_ONLY';
        changes.push(`委托方式更新为 ${ot === 'MARKET' ? '市价即时成交' : '限价挂单 (Post-Only)'}`);
        return { ...param, value: ot };
      }
      if (node.id === 'node-exit' && param.key === 'partialTp') {
        if (text.includes('关闭保本') || text.includes('不要分批')) {
          changes.push('已关闭 1R 分批落袋与保本止损');
          return { ...param, value: false };
        }
        if (text.includes('保本') || text.includes('分批')) {
          changes.push('已启用 1R 落袋 50% + 自动移动保本止损');
          return { ...param, value: true };
        }
      }
      return param;
    }),
  }));

  if (text.includes('保守') || text.includes('稳健')) {
    const execNode = nextNodes.find((n) => n.id === 'node-exec');
    const exitNode = nextNodes.find((n) => n.id === 'node-exit');
    if (execNode) {
      const levParam = execNode.params.find((p) => p.key === 'leverage');
      if (levParam) levParam.value = Math.min(Number(levParam.value), 5);
    }
    if (exitNode) {
      const slParam = exitNode.params.find((p) => p.key === 'stopLossPct');
      if (slParam) slParam.value = 1.2;
    }
    changes.push('应用稳健风控预设（杠杆 ≤ 5x，硬止损收紧至 1.2%）');
  }

  if (changes.length === 0) {
    changes.push(
      targetNodeId
        ? `已将批注同步至模块「${nextNodes.find((n) => n.id === targetNodeId)?.title ?? targetNodeId}」并重新编译代码`
        : '已根据语义优化信号触发逻辑与风控检查顺序，并重新生成 Python 策略代码'
    );
  }

  const syncedNodes = syncNodeSubtitles(nextNodes);
  const nextVersionNum = current.versionNum + 1;
  const nextVersion = `v1.${nextVersionNum}`;

  const nextName = nameMatch ? nameMatch[1].trim() : current.name;
  if (nameMatch) changes.push(`策略名称更新为「${nextName}」`);

  const updatedBase: AiStrategy = {
    ...current,
    name: nextName,
    symbol: nextSymbol,
    marketType: nextMarket,
    interval: nextInterval,
    versionNum: nextVersionNum,
    version: nextVersion,
    needsReapproval: true,
    prompt: text,
    nodes: syncedNodes,
    codeCheckStatus: 'IDLE',
    codeCheckLogs: [],
    updatedAt: Date.now(),
    pythonCode: '',
  };

  updatedBase.pythonCode = generatePythonFromNodes(updatedBase);

  const assistantReply = [
    `已为你更新策略工作流并生成新版本 ${nextVersion}（安全规则：策略逻辑变更后需重新通过代码检查与人工审批才能部署实盘）。`,
    `本次画布与代码同步变更：`,
    ...changes.map((c) => `• ${c}`),
    `建议下一步：点击右侧「自动化代码检查」→ 运行「历史回测」验证，确认无误后再提交模拟盘或实盘部署审批。`,
  ].join('\n');

  return { updated: updatedBase, changes, assistantReply };
}

export function createStrategyFromTemplate(template: HubTemplate): AiStrategy {
  const nodes = syncNodeSubtitles(
    buildDefaultNodes({
      symbol: template.symbol,
      marketType: template.marketType,
      interval: template.interval,
      category: template.category,
      leverage: template.marketType === 'SPOT' ? 1 : template.symbol === 'ETHUSDT' ? 5 : 10,
      budgetUsd: template.symbol === 'SOLUSDT' ? 500 : template.symbol === 'ETHUSDT' ? 1500 : 2000,
      stopLossPct: template.symbol === 'ETHUSDT' ? 1.5 : 2.0,
      takeProfitPct: template.symbol === 'SOLUSDT' ? 8.0 : template.symbol === 'ETHUSDT' ? 3.2 : 5.0,
    })
  );

  const now = Date.now();
  const base: AiStrategy = {
    id: `strat-${now}-${Math.random().toString(36).slice(2, 6)}`,
    name: template.name,
    description: template.summary,
    category: template.category,
    symbol: template.symbol,
    marketType: template.marketType,
    interval: template.interval,
    version: 'v1.0',
    versionNum: 0,
    needsReapproval: true,
    prompt: template.prompt,
    nodes,
    pythonCode: '',
    codeCheckStatus: 'IDLE',
    codeCheckLogs: [],
    hubTemplateId: template.id,
    createdAt: now,
    updatedAt: now,
  };
  base.pythonCode = generatePythonFromNodes(base);
  return base;
}

export function createStrategyStarter(kind: 'EXAMPLE' | 'CUSTOM', customName?: string): AiStrategy {
  const draft = createStrategyFromTemplate(HUB_TEMPLATES[0]);
  draft.name = kind === 'EXAMPLE' ? '示例 · BTC 15 分钟均线交叉' : customName?.trim() || '我的策略草稿';
  draft.description = kind === 'EXAMPLE'
    ? '仅用于模拟练习：15 分钟 K 线收盘确认 EMA20/50 交叉；反向信号先平仓。'
    : '从可编辑的基础配置开始，可在画布逐项修改，也可用对话描述自己的规则。';
  draft.interval = '15m';
  draft.prompt = kind === 'EXAMPLE' ? 'BTCUSDT 15m 收盘 EMA20/50 交叉，1x，名义预算 100 USDT，止损 2%，止盈 4%。' : '';
  draft.hubTemplateId = undefined;
  draft.nodes = syncNodeSubtitles(buildDefaultNodes({
    symbol: draft.symbol, marketType: draft.marketType, interval: draft.interval,
    category: draft.category, leverage: 1, budgetUsd: 100, stopLossPct: 2, takeProfitPct: 4,
    partialTp: false,
  }).map((node) => ({
    ...node,
    enabled: node.id === 'node-ai-filter' ? false : node.enabled,
    params: node.params.map((param) => {
      if (param.key === 'orderType') return { ...param, value: 'MARKET' };
      if (param.key === 'volumeConfirm' || param.key === 'smartMoneyGate') return { ...param, value: false };
      return param;
    }),
  })));
  draft.pythonCode = generatePythonFromNodes(draft);
  return draft;
}
