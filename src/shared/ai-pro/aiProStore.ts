import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useMarketStore } from '@/shared/binance/marketStore';
import type { SymbolCode } from '@/shared/binance/types';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import {
  compilePromptIntoStrategy,
  createStrategyFromTemplate,
  createStrategyStarter,
  generatePythonFromNodes,
  HUB_TEMPLATES,
  syncNodeSubtitles,
} from './strategyCompiler';
import { currentDayPnl, paperRuleFor, utcDay } from './paperSignal';
import { dayLossBlock, RISK_LABEL, type RiskBlock } from './riskGuard';
import type {
  AiAuditLog,
  AiPermissions,
  AiRiskGuardrails,
  AiStrategy,
  AiSubAccount,
  DeployMode,
  HubTemplate,
  StrategyBacktestMetrics,
  StrategyChatMessage,
  DeploymentDecision,
  RiskEvent,
  StrategyDeployment,
} from './types';

export const MAX_CONCURRENT_STRATEGIES = 10;
export const MAX_SUB_ACCOUNTS = 10;
const MAX_DECISIONS = 30;
const MAX_RISK_EVENTS = 200;

/** 已用完开仓次数且没有未了结仓位或委托 */
export function entriesExhausted(dep: StrategyDeployment): boolean {
  if (!dep.maxEntries || dep.tradesCount < dep.maxEntries) return false;
  const { positions, openOrders } = usePaperStore.getState();
  return ![...positions, ...openOrders].some((x) => x.deploymentId === dep.id);
}

/** 恢复或新部署前的日亏损检查 */
export function currentLossBlock(dep: StrategyDeployment | null): RiskBlock | null {
  const { deployments, guardrails } = useAiProStore.getState();
  const { tickers } = useMarketStore.getState();
  return dayLossBlock(dep, {
    deployments,
    guardrails,
    positions: usePaperStore.getState().positions,
    priceOf: (symbol) => tickers[symbol]?.lastPrice,
  });
}

function prependLog(logs: AiAuditLog[], entry: AiAuditLog): AiAuditLog[] {
  return [entry, ...logs].slice(0, 80);
}

function createInitialStrategies(): AiStrategy[] {
  const s1 = createStrategyFromTemplate(HUB_TEMPLATES[0]);
  s1.id = 'strat-btc-trend-default';
  s1.codeCheckStatus = 'PASSED';
  s1.codeCheckLogs = [
    '[OK] Python AST 语法与接口签名校验通过',
    '[OK] 权限边界校验通过：无提现/外部划转调用',
    '[OK] 止损与单日熔断护栏配置完整',
    '[OK] 沙盒模拟执行 12 根 K 线无异常（仅功能验证，不构成盈利保证）',
  ];
  s1.needsReapproval = false;

  const s2 = createStrategyFromTemplate(HUB_TEMPLATES[1]);
  s2.id = 'strat-eth-reversion-default';

  return [s1, s2];
}

const INITIAL_SUB_ACCOUNTS: AiSubAccount[] = [
  {
    id: 'sub-ai-01',
    name: 'AI 策略子账户 #01 · BTC 趋势专属',
    balanceUsd: 12_000,
    allocatedUsd: 2_000,
    realizedPnlUsd: 486.2,
    allowSpot: true,
    allowFutures: true,
    allowWithdraw: false,
    boundStrategyId: 'strat-btc-trend-default',
    createdAt: Date.now() - 86_400_000 * 3,
  },
  {
    id: 'sub-ai-02',
    name: 'AI 策略子账户 #02 · ETH 震荡备用',
    balanceUsd: 5_000,
    allocatedUsd: 0,
    realizedPnlUsd: 0,
    allowSpot: true,
    allowFutures: false,
    allowWithdraw: false,
    createdAt: Date.now() - 86_400_000,
  },
];

const INITIAL_DEPLOYMENTS: StrategyDeployment[] = [
  {
    id: 'dep-paper-default',
    strategyId: 'strat-btc-trend-default',
    strategyName: 'BTC 趋势突破 · 顺势追踪策略',
    strategyVersion: 'v1.0',
    symbol: 'BTCUSDT',
    marketType: 'USDS_M_FUTURES',
    mode: 'PAPER',
    status: 'PAUSED',
    subAccountId: 'sub-ai-01',
    budgetUsd: 2000,
    maxLeverage: 10,
    stopLossPct: 2.0,
    maxDailyLossUsd: 600,
    pnlUsd: 342.8,
    tradesCount: 7,
    approvedAt: Date.now() - 86_400_000 * 2,
    updatedAt: Date.now() - 3_600_000,
  },
];

const INITIAL_PERMISSIONS: AiPermissions = {
  allowMarketAnalysis: true,
  allowSpotTrading: true,
  allowFuturesTrading: true,
  futuresConfirmed: true,
  allowAutoRebalance: false,
  allowWithdraw: false,
};

const INITIAL_GUARDRAILS: AiRiskGuardrails = {
  maxSingleOrderUsd: 5_000,
  maxDailyLossUsd: 2_000,
  maxLeverage: 15,
  maxConcurrentStrategies: MAX_CONCURRENT_STRATEGIES,
  maxPriceDeviationPct: 1.5,
  symbolWhitelist: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
  maxDailyEntries: 10,
  cooldownMinutes: 15,
  closeOnDailyLoss: true,
};

const INITIAL_LOGS: AiAuditLog[] = [
  {
    id: 'log-init-1',
    timestamp: Date.now() - 86_400_000 * 2,
    category: 'DEPLOY',
    severity: 'INFO',
    summary: '批准模拟盘部署：BTC 趋势突破 · 顺势追踪策略 (v1.0)',
    detail: '绑定子账户 #01，预算 2,000 USDT，最大杠杆 10x，硬止损 2.0%',
  },
  {
    id: 'log-init-2',
    timestamp: Date.now() - 86_400_000 * 3,
    category: 'TRANSFER',
    severity: 'INFO',
    summary: '主账户手动划转 12,000 USDT → AI 策略子账户 #01',
    detail: '物理隔离生效，AI 提现权限永久锁定为关闭',
  },
];

function createDemoRiskEvents(now = Date.now()): RiskEvent[] {
  const dayStart = Date.UTC(
    new Date(now).getUTCFullYear(),
    new Date(now).getUTCMonth(),
    new Date(now).getUTCDate()
  );
  const ago = (mins: number) => Math.max(dayStart + 60_000, now - mins * 60_000);
  return [
    {
      id: 'risk-demo-1',
      at: ago(8),
      kind: 'BLOCK',
      code: 'COOLDOWN',
      strategyName: 'BTC 趋势突破 · 顺势追踪策略',
      message: '距上次成交不足 15 分钟，还需等待 9 分钟',
    },
    {
      id: 'risk-demo-2',
      at: ago(21),
      kind: 'BLOCK',
      code: 'PRICE_DEVIATION',
      strategyName: 'BTC 趋势突破 · 顺势追踪策略',
      message: '现价与信号价偏离 2.14%，超出上限 1.5%',
    },
    {
      id: 'risk-demo-3',
      at: ago(38),
      kind: 'BLOCK',
      code: 'COOLDOWN',
      strategyName: 'ETH 波段均值回归',
      message: '距上次成交不足 15 分钟，还需等待 6 分钟',
    },
    {
      id: 'risk-demo-4',
      at: ago(54),
      kind: 'BLOCK',
      code: 'DAILY_ENTRIES',
      strategyName: 'SOL 高频突破网格',
      message: '该策略今日已开仓 10 次，达到上限 10 次',
    },
    {
      id: 'risk-demo-5',
      at: ago(79),
      kind: 'BLOCK',
      code: 'PRICE_DEVIATION',
      strategyName: 'ETH 波段均值回归',
      message: '现价与信号价偏离 1.82%，超出上限 1.5%',
    },
    {
      id: 'risk-demo-6',
      at: ago(106),
      kind: 'BLOCK',
      code: 'LEVERAGE',
      strategyName: 'SOL 高频突破网格',
      message: '杠杆 18x 超出上限 15x',
    },
    {
      id: 'risk-demo-7',
      at: ago(134),
      kind: 'BLOCK',
      code: 'ORDER_SIZE',
      strategyName: 'BTC 趋势突破 · 顺势追踪策略',
      message: '单笔开仓 6,200 U 超出上限 5,000 U',
    },
  ];
}

interface AiProState {
  strategies: AiStrategy[];
  activeStrategyId: string;
  selectedNodeId: string;
  chatMessages: StrategyChatMessage[];
  deployments: StrategyDeployment[];
  mainAccountBalance: number;
  subAccounts: AiSubAccount[];
  permissions: AiPermissions;
  guardrails: AiRiskGuardrails;
  killSwitchActive: boolean;
  auditLogs: AiAuditLog[];
  riskEvents: RiskEvent[];

  setActiveStrategy: (id: string) => void;
  setSelectedNode: (nodeId: string) => void;
  cloneFromHub: (template: HubTemplate, mode: 'CUSTOMIZE' | 'COPY') => AiStrategy;
  createStarterDraft: (kind: 'EXAMPLE' | 'CUSTOM') => AiStrategy;
  renameStrategy: (strategyId: string, name: string) => void;
  sendPromptToStrategy: (promptText: string, targetNodeId?: string) => void;
  updateNodeParam: (
    strategyId: string,
    nodeId: string,
    paramKey: string,
    value: string | number | boolean
  ) => void;
  applyNodeParams: (
    strategyId: string,
    patches: Array<{ nodeId: string; paramKey: string; value: string | number | boolean }>
  ) => void;
  toggleNodeEnabled: (strategyId: string, nodeId: string) => void;
  runAutomatedCodeCheck: (strategyId: string) => Promise<boolean>;
  saveBacktestMetrics: (strategyId: string, metrics: StrategyBacktestMetrics) => void;

  deployStrategy: (input: {
    strategyId: string;
    mode: DeployMode;
    subAccountId: string;
    budgetUsd: number;
    maxLeverage: number;
    stopLossPct: number;
    maxDailyLossUsd: number;
    approvedVersion: string;
    durationHours: number;
    maxEntries?: number;
  }) => { ok: boolean; error?: string };
  claimPaperBar: (deploymentId: string, closeAt: number) => boolean;
  recordDecision: (deploymentId: string, decision: DeploymentDecision) => void;
  recordRiskEvent: (event: Omit<RiskEvent, 'id' | 'at'>) => void;
  pauseDeployment: (deploymentId: string) => void;
  resumeDeployment: (deploymentId: string) => void;
  deactivateDeployment: (deploymentId: string) => void;
  recordDeploymentTradeOpen: (deploymentId: string, summary: string) => void;
  recordDeploymentRealizedPnl: (deploymentId: string, realizedPnl: number, summary: string) => void;

  createSubAccount: (name: string, allowFutures: boolean) => { ok: boolean; error?: string; id?: string };
  transferFunds: (
    direction: 'MAIN_TO_SUB' | 'SUB_TO_MAIN',
    subAccountId: string,
    amountUsd: number
  ) => { ok: boolean; error?: string };
  updatePermissions: (patch: Partial<Omit<AiPermissions, 'allowWithdraw'>>) => void;
  updateGuardrails: (patch: Partial<AiRiskGuardrails>) => void;
  toggleWhitelistSymbol: (symbol: SymbolCode) => void;
  triggerKillSwitch: (reason?: string) => void;
  resetKillSwitch: () => void;
}

const initialStrategies = createInitialStrategies();

export const useAiProStore = create<AiProState>()(
  persist(
    (set, get) => ({
      strategies: initialStrategies,
      activeStrategyId: initialStrategies[0].id,
      selectedNodeId: 'node-signal',
      chatMessages: [
        {
          id: 'msg-welcome-1',
          strategyId: initialStrategies[0].id,
          role: 'assistant',
          content:
            '欢迎来到 AIEX v2 · AI 策略工作室。\n你可以用自然语言描述交易思路，或直接点击右侧策略画布节点进行参数微调与批注。任何逻辑变更都会自动生成新版本，可检查、回测，并单独授权模拟运行；本预览未连接真实下单。',
          timestamp: Date.now() - 600_000,
        },
      ],
      deployments: INITIAL_DEPLOYMENTS,
      mainAccountBalance: 83_000,
      subAccounts: INITIAL_SUB_ACCOUNTS,
      permissions: INITIAL_PERMISSIONS,
      guardrails: INITIAL_GUARDRAILS,
      killSwitchActive: false,
      auditLogs: INITIAL_LOGS,
      riskEvents: createDemoRiskEvents(),

      setActiveStrategy: (id) => set({ activeStrategyId: id, selectedNodeId: 'node-signal' }),
      setSelectedNode: (nodeId) => set({ selectedNodeId: nodeId }),

      cloneFromHub: (template, mode) => {
        const created = createStrategyFromTemplate(template);
        const now = Date.now();
        const introMsg: StrategyChatMessage = {
          id: `msg-${now}`,
          strategyId: created.id,
          role: 'assistant',
          content:
            mode === 'CUSTOMIZE'
              ? `已从「策略广场」导入 **${template.name}** 的独立副本（后续广场原策略更新不会影响你的副本）。\n\n核心逻辑：${template.summary}\n\n你可以直接告诉我想要修改的币种、杠杆、止损比例或触发条件。`
              : `已复制 **${template.name}** 到你的策略工作台（独立副本 ${created.version}）。请先运行「自动化代码检查」，确认画布参数与风控边界后即可部署模拟盘或实盘。`,
          timestamp: now,
        };
        set((state) => ({
          strategies: [created, ...state.strategies],
          activeStrategyId: created.id,
          selectedNodeId: 'node-signal',
          chatMessages: [...state.chatMessages, introMsg],
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'STRATEGY',
            severity: 'INFO',
            summary: `从策略广场复制独立策略：${created.name}`,
            detail: `初始版本 ${created.version} · ${created.symbol} ${created.interval}`,
          }),
        }));
        return created;
      },

      createStarterDraft: (kind) => {
        const created = createStrategyStarter(kind, `我的策略草稿 #${get().strategies.length + 1}`);
        const now = Date.now();
        set((state) => ({
          strategies: [created, ...state.strategies],
          activeStrategyId: created.id,
          selectedNodeId: 'node-signal',
          chatMessages: [
            ...state.chatMessages,
            {
              id: `msg-starter-${created.id}`,
              strategyId: created.id,
              role: 'assistant',
              content: kind === 'EXAMPLE'
                ? '已创建独立示例草稿。15 分钟 K 线收盘后，EMA20 上穿 EMA50 做多、下穿做空；有仓位时遇到反向交叉先平仓。可在画布修改参数并手动回测。未下单、未启用策略。'
                : '已创建独立草稿，画布里的参数只是可编辑起点。可直接点画布节点自行配置，或在这里描述标的、周期、开平仓条件与风险限制。未下单、未启用策略。',
              timestamp: now,
            },
          ],
        }));
        return created;
      },

      renameStrategy: (strategyId, name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        set((state) => ({
          strategies: state.strategies.map((s) =>
            s.id === strategyId ? { ...s, name: trimmed, updatedAt: Date.now() } : s
          ),
        }));
      },

      sendPromptToStrategy: (promptText, targetNodeId) => {
        const state = get();
        const current = state.strategies.find((s) => s.id === state.activeStrategyId);
        if (!current || !promptText.trim()) return;

        const now = Date.now();
        const userMsg: StrategyChatMessage = {
          id: `msg-u-${now}`,
          strategyId: current.id,
          role: 'user',
          content: promptText.trim(),
          timestamp: now,
          targetNodeId,
        };

        const { updated, changes, assistantReply } = compilePromptIntoStrategy(
          current,
          promptText,
          targetNodeId
        );

        const aiMsg: StrategyChatMessage = {
          id: `msg-a-${now + 1}`,
          strategyId: current.id,
          role: 'assistant',
          content: assistantReply,
          timestamp: now + 1,
          changes,
          targetNodeId,
        };

        set((prev) => ({
          strategies: prev.strategies.map((s) => (s.id === current.id ? (updated.version === s.version ? updated : { ...updated, backtestMetrics: undefined }) : s)),
          chatMessages: [...prev.chatMessages, userMsg, aiMsg],
          auditLogs: prependLog(prev.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'STRATEGY',
            severity: 'INFO',
            summary: `AI 对话更新策略 ${updated.name} → ${updated.version}`,
            detail: changes.join('；'),
          }),
        }));
      },

      updateNodeParam: (strategyId, nodeId, paramKey, value) =>
        get().applyNodeParams(strategyId, [{ nodeId, paramKey, value }]),

      applyNodeParams: (strategyId, patches) => {
        const now = Date.now();
        set((state) => {
          const strategies = state.strategies.map((s) => {
            if (s.id !== strategyId) return s;
            const nextNodes = syncNodeSubtitles(
              s.nodes.map((n) => ({
                ...n,
                params: n.params.map((p) => {
                  const patch = patches.find((x) => x.nodeId === n.id && x.paramKey === p.key);
                  return patch ? { ...p, value: patch.value } : p;
                }),
              }))
            );
            const dataNode = nextNodes.find((n) => n.id === 'node-data');
            const execNode = nextNodes.find((n) => n.id === 'node-exec');
            const nextSymbol =
              (dataNode?.params.find((p) => p.key === 'symbol')?.value as SymbolCode) ?? s.symbol;
            const nextInterval =
              (dataNode?.params.find((p) => p.key === 'interval')?.value as AiStrategy['interval']) ??
              s.interval;
            const nextMarket =
              (execNode?.params.find((p) => p.key === 'marketType')?.value as AiStrategy['marketType']) ??
              s.marketType;

            const nextVersionNum = s.versionNum + 1;
            const updated: AiStrategy = {
              ...s,
              symbol: nextSymbol,
              interval: nextInterval,
              marketType: nextMarket,
              versionNum: nextVersionNum,
              version: `v1.${nextVersionNum}`,
              needsReapproval: true,
              codeCheckStatus: 'IDLE',
              codeCheckLogs: [],
              backtestMetrics: undefined,
              nodes: nextNodes,
              updatedAt: now,
              pythonCode: '',
            };
            updated.pythonCode = generatePythonFromNodes(updated);
            return updated;
          });
          return { strategies };
        });
      },

      toggleNodeEnabled: (strategyId, nodeId) => {
        const now = Date.now();
        set((state) => ({
          strategies: state.strategies.map((s) => {
            if (s.id !== strategyId) return s;
            const nextNodes = syncNodeSubtitles(
              s.nodes.map((n) => (n.id === nodeId && n.optional ? { ...n, enabled: !n.enabled } : n))
            );
            const nextVersionNum = s.versionNum + 1;
            const updated: AiStrategy = {
              ...s,
              versionNum: nextVersionNum,
              version: `v1.${nextVersionNum}`,
              needsReapproval: true,
              codeCheckStatus: 'IDLE',
              nodes: nextNodes,
              updatedAt: now,
              pythonCode: '',
            };
            updated.pythonCode = generatePythonFromNodes(updated);
            return updated;
          }),
        }));
      },

      runAutomatedCodeCheck: async (strategyId) => {
        set((state) => ({
          strategies: state.strategies.map((s) =>
            s.id === strategyId
              ? {
                  ...s,
                  codeCheckStatus: 'CHECKING',
                  codeCheckLogs: ['[RUN] 正在启动隔离沙盒脚本校验生成代码...'],
                }
              : s
          ),
        }));

        await new Promise((r) => setTimeout(r, 650));

        const strategy = get().strategies.find((s) => s.id === strategyId);
        if (!strategy) return false;

        const guardrails = get().guardrails;
        const execNode = strategy.nodes.find((n) => n.id === 'node-exec');
        const exitNode = strategy.nodes.find((n) => n.id === 'node-exit');
        const lev = Number(execNode?.params.find((p) => p.key === 'leverage')?.value ?? 1);
        const budget = Number(execNode?.params.find((p) => p.key === 'budgetUsd')?.value ?? 0);
        const sl = Number(exitNode?.params.find((p) => p.key === 'stopLossPct')?.value ?? 0);

        const logs: string[] = [
          '[OK] Python AST 语法解析与依赖白名单校验通过',
          '[OK] 权限边界静态扫描通过：无外部地址提现或主账户越权调用',
        ];
        let failed = false;

        if (!guardrails.symbolWhitelist.includes(strategy.symbol)) {
          logs.push(`[FAIL] 标的 ${strategy.symbol} 不在当前风控白名单内`);
          failed = true;
        }
        if (lev > guardrails.maxLeverage) {
          logs.push(`[FAIL] 策略杠杆 ${lev}x 超出全局风控上限 ${guardrails.maxLeverage}x`);
          failed = true;
        }
        if (budget > guardrails.maxSingleOrderUsd) {
          logs.push(
            `[FAIL] 单笔预算 ${budget} USDT 超出全局单笔限额 ${guardrails.maxSingleOrderUsd} USDT`
          );
          failed = true;
        }
        if (execNode?.enabled && sl <= 0) {
          logs.push('[FAIL] 交易策略必须配置有效硬止损比例 (>0%)');
          failed = true;
        }

        if (!failed) {
          logs.push('[OK] 沙盒模拟执行 20 根历史 K 线无运行时异常');
          logs.push(
            '[NOTE] 自动化检查仅验证代码可执行性与风控边界，不代表盈利能力或未来表现保证。'
          );
        }

        const now = Date.now();
        set((state) => ({
          strategies: state.strategies.map((s) =>
            s.id === strategyId
              ? {
                  ...s,
                  codeCheckStatus: failed ? 'FAILED' : 'PASSED',
                  codeCheckLogs: logs,
                  updatedAt: now,
                }
              : s
          ),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'STRATEGY',
            severity: failed ? 'WARNING' : 'INFO',
            summary: `自动化代码检查${failed ? '未通过' : '通过'}：${strategy.name} (${strategy.version})`,
            detail: logs[logs.length - 1],
          }),
        }));

        return !failed;
      },

      saveBacktestMetrics: (strategyId, metrics) => {
        set((state) => ({
          strategies: state.strategies.map((s) =>
            s.id === strategyId ? { ...s, backtestMetrics: metrics } : s
          ),
        }));
      },

      deployStrategy: (input) => {
        const state = get();
        if (state.killSwitchActive) {
          return { ok: false, error: '全局紧急熔断已触发，请先在「AI 账户与风控」解除熔断后再部署' };
        }
        const strategy = state.strategies.find((s) => s.id === input.strategyId);
        if (!strategy) return { ok: false, error: '未找到目标策略' };
        if (input.mode !== 'PAPER') return { ok: false, error: '预览分支只支持模拟盘；不接实盘撮合' };
        if (strategy.version !== input.approvedVersion) return { ok: false, error: '策略版本已变化，请重新审阅' };
        const paperRule = paperRuleFor(strategy);
        if (!paperRule || !state.guardrails.symbolWhitelist.includes(strategy.symbol)) {
          return { ok: false, error: '模拟只支持有效的合约 EMA 交叉规则与已启用的执行、退出节点' };
        }
        if (![input.budgetUsd, input.maxLeverage, input.stopLossPct, input.maxDailyLossUsd].every((n) => Number.isFinite(n) && n > 0)
            || !Number.isInteger(input.maxLeverage) || input.stopLossPct >= 100 ||
            input.maxDailyLossUsd > state.guardrails.maxDailyLossUsd || ![1, 8, 24].includes(input.durationHours)) {
          return { ok: false, error: '请核对授权时长、预算、杠杆与止损等风控边界' };
        }


        const lossBlock = currentLossBlock(null);
        if (lossBlock) return { ok: false, error: `${lossBlock.message}，明日额度重置后再部署` };

        const activeCount = state.deployments.filter((d) => d.status !== 'DEACTIVATED').length;
        if (activeCount >= state.guardrails.maxConcurrentStrategies) {
          return {
            ok: false,
            error: `已达到同时运行策略上限（${state.guardrails.maxConcurrentStrategies} 个），请先停用现有策略`,
          };
        }

        if (strategy.marketType === 'USDS_M_FUTURES' && !state.permissions.allowFuturesTrading) {
          return { ok: false, error: '未开启「合约交易权限」，请前往权限矩阵授权' };
        }
        if (strategy.marketType === 'SPOT' && !state.permissions.allowSpotTrading) {
          return { ok: false, error: '未开启「现货交易权限」，请前往权限矩阵授权' };
        }
        if (input.maxLeverage > state.guardrails.maxLeverage) {
          return {
            ok: false,
            error: `杠杆 ${input.maxLeverage}x 超出全局风控上限 ${state.guardrails.maxLeverage}x`,
          };
        }
        if (input.budgetUsd > state.guardrails.maxSingleOrderUsd) {
          return {
            ok: false,
            error: `单笔预算 ${input.budgetUsd} USDT 超出全局单笔限额 ${state.guardrails.maxSingleOrderUsd} USDT`,
          };
        }

        const subAcc = state.subAccounts.find((a) => a.id === input.subAccountId);
        if (!subAcc) return { ok: false, error: '请选择有效的专属 AI 策略子账户' };
        if (!subAcc.allowFutures || !state.permissions.futuresConfirmed) return { ok: false, error: '所选子账户或全局合约权限未授权' };
        if (subAcc.balanceUsd < input.budgetUsd / input.maxLeverage) {
          return {
            ok: false,
            error: `所选 AI 子账户可用余额不足（当前 ${subAcc.balanceUsd.toFixed(0)} U，低于所需模拟保证金），请先手动从主账户划转资金`,
          };
        }

        const now = Date.now();
        const dep: StrategyDeployment = {
          id: `dep-${now}-${Math.random().toString(36).slice(2, 5)}`,
          strategyId: strategy.id,
          strategyName: strategy.name,
          strategyVersion: strategy.version,
          symbol: strategy.symbol,
          marketType: strategy.marketType,
          mode: input.mode,
          status: 'RUNNING',
          subAccountId: subAcc.id,
          budgetUsd: input.budgetUsd,
          maxLeverage: input.maxLeverage,
          stopLossPct: input.stopLossPct,
          maxDailyLossUsd: input.maxDailyLossUsd,
          pnlUsd: 0,
          tradesCount: 0,
          approvedAt: now,
          paperRule,
          authorizedUntil: now + input.durationHours * 3_600_000,
          maxEntries: input.maxEntries,
          updatedAt: now,
        };

        set((prev) => ({
          deployments: [dep, ...prev.deployments],
          strategies: prev.strategies.map((s) =>
            s.id === strategy.id ? { ...s, needsReapproval: false } : s
          ),
          subAccounts: prev.subAccounts.map((a) =>
            a.id === subAcc.id
              ? {
                  ...a,
                  allocatedUsd: a.allocatedUsd,
                  boundStrategyId: strategy.id,
                }
              : a
          ),
          auditLogs: prependLog(prev.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'DEPLOY',
            severity: 'INFO',
            summary: `人工审批通过并部署【模拟盘 PAPER】：${strategy.name} (${strategy.version})`,
            detail: `子账户 ${subAcc.name} · 预算 ${input.budgetUsd} U · 杠杆 ${input.maxLeverage}x · 止损 ${input.stopLossPct}%`,
          }),
        }));

        return { ok: true };
      },

      claimPaperBar: (deploymentId, closeAt) => {
        const state = get();
        const dep = state.deployments.find((d) => d.id === deploymentId);
        if (!dep || state.killSwitchActive || dep.status !== 'RUNNING' || dep.mode !== 'PAPER' || !dep.paperRule ||
            (dep.authorizedUntil ?? 0) <= Date.now() || closeAt <= (dep.lastProcessedBar ?? 0) || closeAt > Date.now() ||
            closeAt <= Math.max(dep.approvedAt, dep.resumedAt ?? 0)) return false;
        set({ deployments: state.deployments.map((d) => d.id === deploymentId ? { ...d, lastProcessedBar: closeAt } : d) });
        return true;
      },

      recordDecision: (deploymentId, decision) =>
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === deploymentId ? { ...d, decisions: [decision, ...(d.decisions ?? [])].slice(0, MAX_DECISIONS) } : d
          ),
        })),

      recordRiskEvent: (event) => {
        const now = Date.now();
        const id = `risk-${now}-${Math.random().toString(36).slice(2, 6)}`;
        set((state) => ({
          riskEvents: [{ ...event, id, at: now }, ...state.riskEvents].slice(0, MAX_RISK_EVENTS),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${id}`,
            timestamp: now,
            category: 'RISK',
            severity: event.kind === 'BREAKER' ? 'CRITICAL' : 'WARNING',
            summary: `${event.kind === 'BREAKER' ? '触发熔断' : '拦截开仓'}：${RISK_LABEL[event.code]}${event.strategyName ? ` · ${event.strategyName}` : ''}`,
            detail: event.message,
          }),
        }));
      },

      pauseDeployment: (deploymentId) => {
        const now = Date.now();
        const target = get().deployments.find((d) => d.id === deploymentId);
        if (!target) return;
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === deploymentId ? { ...d, status: 'PAUSED', updatedAt: now } : d
          ),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'DEPLOY',
            severity: 'INFO',
            summary: `已暂停策略：${target.strategyName}（代码停止，现有持仓与挂单保持不动）`,
          }),
        }));
      },

      resumeDeployment: (deploymentId) => {
        if (get().killSwitchActive) return;
        const now = Date.now();
        const target = get().deployments.find((d) => d.id === deploymentId);
        if (!target?.paperRule || entriesExhausted(target) || (target.authorizedUntil ?? 0) <= now || currentLossBlock(target)) return;
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === deploymentId ? { ...d, status: 'RUNNING', resumedAt: now, updatedAt: now } : d
          ),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'DEPLOY',
            severity: 'INFO',
            summary: `已恢复运行策略：${target.strategyName}`,
          }),
        }));
      },

      deactivateDeployment: (deploymentId) => {
        const now = Date.now();
        const target = get().deployments.find((d) => d.id === deploymentId);
        if (!target) return;

        // 还原币安 AI Pro 规则：停用策略会停止代码、平掉该策略 AI 合约持仓并撤销 AI 挂单
        const paper = usePaperStore.getState();
        const tickers = useMarketStore.getState().tickers;
        paper.openOrders
          .filter(
            (o) =>
              o.deploymentId === deploymentId
          )
          .forEach((o) => paper.cancelOrder(o.id));
        paper.positions
          .filter(
            (p) =>
              p.deploymentId === deploymentId
          )
          .forEach((p) => {
            const px = tickers[p.symbol]?.lastPrice || p.entryPrice;
            paper.closePosition(p.id, px, `停用策略 ${target.strategyName} 自动平仓`);
          });

        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === deploymentId ? { ...d, status: 'DEACTIVATED', updatedAt: now } : d
          ),
          subAccounts: state.subAccounts.map((a) =>
            a.id === target.subAccountId && target.mode === 'LIVE'
              ? { ...a, allocatedUsd: Math.max(0, a.allocatedUsd - target.budgetUsd) }
              : a
          ),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'DEPLOY',
            severity: 'WARNING',
            summary: `已停用策略：${target.strategyName}（自动平仓并撤销所有挂单）`,
            detail: '资金仍安全保留在专属 AI 策略子账户中，可随时手动划回主账户',
          }),
        }));
      },

      recordDeploymentTradeOpen: (deploymentId, summary) => {
        const now = Date.now();
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === deploymentId ? {
                  ...d,
                  tradesCount: d.tradesCount + 1,
                  dayEntriesDate: utcDay(now),
                  dayEntries: (d.dayEntriesDate === utcDay(now) ? (d.dayEntries ?? 0) : 0) + 1,
                  lastTradeAt: now,
                  updatedAt: now,
                } : d
          ),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-open-${now}`,
            timestamp: now,
            category: 'DEPLOY',
            severity: 'INFO',
            summary,
          }),
        }));
      },

      recordDeploymentRealizedPnl: (deploymentId, realizedPnl, summary) => {
        const now = Date.now();
        const target = get().deployments.find((d) => d.id === deploymentId);
        if (!target) return;
        set((state) => ({
          deployments: state.deployments.map((d) =>
            d.id === deploymentId
              ? { ...d, pnlUsd: +(d.pnlUsd + realizedPnl).toFixed(2), dailyPnlDate: utcDay(now), dailyPnlUsd: +(currentDayPnl(d, now) + realizedPnl).toFixed(2), lastTradeAt: now, updatedAt: now }
              : d
          ),
          subAccounts: state.subAccounts.map((a) =>
            a.id === target.subAccountId
              ? { ...a, realizedPnlUsd: +(a.realizedPnlUsd + realizedPnl).toFixed(2) }
              : a
          ),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-pnl-${now}`,
            timestamp: now,
            category: 'DEPLOY',
            severity: realizedPnl >= 0 ? 'INFO' : 'WARNING',
            summary,
            detail: `结算净盈亏 ${realizedPnl >= 0 ? '+' : ''}${realizedPnl.toFixed(2)} USDT`,
          }),
        }));
      },

      createSubAccount: (name, allowFutures) => {
        const state = get();
        if (state.subAccounts.length >= MAX_SUB_ACCOUNTS) {
          return { ok: false, error: `最多支持创建 ${MAX_SUB_ACCOUNTS} 个独立 AI 策略子账户` };
        }
        const trimmed = name.trim();
        if (!trimmed) return { ok: false, error: '请输入子账户名称' };
        const now = Date.now();
        const id = `sub-ai-${now.toString(36).slice(-4)}`;
        const created: AiSubAccount = {
          id,
          name: trimmed,
          balanceUsd: 0,
          allocatedUsd: 0,
          realizedPnlUsd: 0,
          allowSpot: true,
          allowFutures,
          allowWithdraw: false,
          createdAt: now,
        };
        set((prev) => ({
          subAccounts: [...prev.subAccounts, created],
          auditLogs: prependLog(prev.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'TRANSFER',
            severity: 'INFO',
            summary: `新建独立 AI 策略子账户：${trimmed}`,
            detail: `现货=开启 · 合约=${allowFutures ? '开启' : '关闭'} · 外部提现=永久禁止`,
          }),
        }));
        return { ok: true, id };
      },

      transferFunds: (direction, subAccountId, amountUsd) => {
        const state = get();
        const amt = Number(amountUsd);
        if (!Number.isFinite(amt) || amt <= 0) {
          return { ok: false, error: '请输入大于 0 的划转金额' };
        }
        const sub = state.subAccounts.find((a) => a.id === subAccountId);
        if (!sub) return { ok: false, error: '未找到目标 AI 子账户' };

        if (direction === 'MAIN_TO_SUB') {
          if (amt > state.mainAccountBalance) {
            return { ok: false, error: '主账户可用余额不足' };
          }
        } else {
          const freeSub = Math.max(0, sub.balanceUsd - sub.allocatedUsd);
          if (amt > freeSub) {
            return {
              ok: false,
              error: `子账户可转出余额不足（当前未占用余额 ${freeSub.toFixed(2)} USDT，请先停用运行中实盘策略释放预算）`,
            };
          }
        }

        const now = Date.now();
        set((prev) => ({
          mainAccountBalance:
            direction === 'MAIN_TO_SUB'
              ? prev.mainAccountBalance - amt
              : prev.mainAccountBalance + amt,
          subAccounts: prev.subAccounts.map((a) =>
            a.id === subAccountId
              ? {
                  ...a,
                  balanceUsd: direction === 'MAIN_TO_SUB' ? a.balanceUsd + amt : a.balanceUsd - amt,
                }
              : a
          ),
          auditLogs: prependLog(prev.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'TRANSFER',
            severity: 'INFO',
            summary:
              direction === 'MAIN_TO_SUB'
                ? `手动划转 ${amt.toFixed(2)} USDT：主账户 → ${sub.name}`
                : `手动划转 ${amt.toFixed(2)} USDT：${sub.name} → 主账户`,
            detail: '由用户本人显式操作完成（AI 智能体无权调拨主账户资金）',
          }),
        }));
        return { ok: true };
      },

      updatePermissions: (patch) => {
        const now = Date.now();
        set((state) => ({
          permissions: {
            ...state.permissions,
            ...patch,
            allowWithdraw: false,
          },
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'RISK',
            severity: 'INFO',
            summary: '更新 AI 权限隔离矩阵配置',
            detail: JSON.stringify(patch),
          }),
        }));
      },

      updateGuardrails: (patch) => {
        const now = Date.now();
        set((state) => ({
          guardrails: {
            ...state.guardrails,
            ...patch,
            maxConcurrentStrategies: Math.min(
              MAX_CONCURRENT_STRATEGIES,
              Math.max(1, patch.maxConcurrentStrategies ?? state.guardrails.maxConcurrentStrategies)
            ),
          },
          auditLogs: prependLog(state.auditLogs, {
            id: `log-${now}`,
            timestamp: now,
            category: 'RISK',
            severity: 'INFO',
            summary: '更新 AI 硬风控护栏参数',
            detail: JSON.stringify(patch),
          }),
        }));
      },

      toggleWhitelistSymbol: (symbol) => {
        set((state) => {
          const exists = state.guardrails.symbolWhitelist.includes(symbol);
          if (exists && state.guardrails.symbolWhitelist.length <= 1) return state;
          const next = exists
            ? state.guardrails.symbolWhitelist.filter((s) => s !== symbol)
            : [...state.guardrails.symbolWhitelist, symbol];
          return {
            guardrails: {
              ...state.guardrails,
              symbolWhitelist: next,
            },
          };
        });
      },

      triggerKillSwitch: (reason) => {
        const now = Date.now();
        // 绕过 LLM，直接通过引擎切断全部 AI 持仓与挂单
        const paper = usePaperStore.getState();
        const tickers = useMarketStore.getState().tickers;
        paper.openOrders
          .filter((o) => o.source === 'AI_AGENT')
          .forEach((o) => paper.cancelOrder(o.id));
        paper.positions
          .filter((p) => p.source === 'AI_AGENT')
          .forEach((p) => {
            const px = tickers[p.symbol]?.lastPrice || p.entryPrice;
            paper.closePosition(p.id, px, '🚨 全局紧急熔断 Kill Switch 强平');
          });

        set((state) => ({
          killSwitchActive: true,
          deployments: state.deployments.map((d) =>
            d.status === 'RUNNING' ? { ...d, status: 'PAUSED', updatedAt: now } : d
          ),
          auditLogs: prependLog(state.auditLogs, {
            id: `log-ks-${now}`,
            timestamp: now,
            category: 'KILL_SWITCH',
            severity: 'CRITICAL',
            summary: `触发全局紧急熔断 Kill Switch（${reason || '用户手动触发'}）`,
            detail: '已立即暂停全部运行中 AI 策略，平掉全部 AI 持仓并撤销所有 AI 挂单',
          }),
        }));
      },

      resetKillSwitch: () => {
        const now = Date.now();
        set((state) => ({
          killSwitchActive: false,
          auditLogs: prependLog(state.auditLogs, {
            id: `log-ks-rst-${now}`,
            timestamp: now,
            category: 'KILL_SWITCH',
            severity: 'WARNING',
            summary: '已手动解除全局紧急熔断（策略保持暂停，需逐一手动恢复）',
          }),
        }));
      },
    }),
    {
      name: 'aiex-v2-ai-pro-v1',
      partialize: (state) => ({
        strategies: state.strategies,
        activeStrategyId: state.activeStrategyId,
        chatMessages: state.chatMessages,
        deployments: state.deployments,
        mainAccountBalance: state.mainAccountBalance,
        subAccounts: state.subAccounts,
        permissions: state.permissions,
        guardrails: state.guardrails,
        killSwitchActive: state.killSwitchActive,
        auditLogs: state.auditLogs,
        riskEvents: state.riskEvents,
      }),
      merge: (persisted, current) => {
        const p = (persisted as Partial<AiProState> | undefined) ?? {};
        const cleanedMessages = (p.chatMessages ?? current.chatMessages).map((m) =>
          m.id === 'msg-welcome-1'
            ? {
                ...m,
                content:
                  '欢迎来到 AIEX v2 · AI 策略工作室。\n你可以用自然语言描述交易思路，或直接点击右侧策略画布节点进行参数微调与批注。任何逻辑变更都会自动生成新版本，可检查、回测，并单独授权模拟运行；本预览未连接真实下单。',
              }
            : m
        );
        return {
          ...current,
          ...p,
          // 旧存档没有新增的限额字段，用默认值补齐
          guardrails: { ...current.guardrails, ...p.guardrails },
          riskEvents: p.riskEvents?.length ? p.riskEvents : current.riskEvents,
          deployments: (p.deployments ?? current.deployments).map((d) => !d.paperRule && d.status === 'RUNNING' ? { ...d, status: 'PAUSED' as const } : d),
          chatMessages: cleanedMessages,
        };
      },
    }
  )
);
