# 本地虚拟撮合引擎 (`src/shared/paper-engine`)

## 1. 模块职责
在无需真实交易所账户与 API Key 的前提下，基于实时市场价格完成**仿真开平仓、保证金核算、限价挂单触价成交、止盈止损触发及浮动盈亏（PnL）计算**。

## 2. 核心状态 (`usePaperStore`)
- 目标交易限价单带 goalExpiresAt，本地时间或成交时间到达期限后禁止撮合。目标交易停止时由执行器按标记撤销和解冻，不影响其他委托。
- 会话内 entryFillId 与选中持仓互斥。查看成交依据记录成交 ID，点选持仓则清除该 ID，不修改模拟账户。
保本止损按合约价格精度取整，缺少元数据时按币种和入场价回退。持仓和挂单即使切离当前图表也会保持行情订阅。

- spot 为独立现货模拟钱包，初始 10,000 USDT，与合约资金分开。tradeSpot 使用 15 秒内的现货价格模拟市价买卖，数量最多八位小数，不计手续费，不借币。余额、持币与最近 200 笔成交随账户持久化和重置。
状态通过 `zustand/middleware` 的 `persist` 自动持久化至浏览器 `localStorage`（键名：`ai-futures-paper-account-v1`），采用**双账户架构**：
- `mainBalance`: **主账户（资金账户）**余额（初始 `500,000 USDT`），不直接参与合约撮合，可随时双向划转至 AI 交易账户。
- `availableBalance`: **AI 交易账户**可用保证金余额（初始 `100,000 USDT`），所有手动与 AI 策略下单均消耗该账户资金。
- `aiCapitalBase`: AI 交易账户累计净投入本金基准（随划入/划出动态加减），确保划转不污染真实收益曲线。
- `transfers`: 最近 30 条主账户 ⇄ AI 交易账户划转流水；`transferFunds(direction, amount)` 执行双向免手续费划转。
- `positions` 保存手动和 AI 持仓。`openedAt` 始终为首次开仓时间，`effectiveAt` 在开仓、加仓或移动保本止损时更新。旧账户从最近的持仓流水和保本记录恢复生效时间。
- `usePositionSelection` 保存当前选中持仓的 ID 与币种，供列表和主图联动，仅在本次会话生效。
- `openOrders`: 当前未成交的限价委托单。挂单保证金按委托价 × 数量 ÷ 杠杆计算，从可用余额划入冻结资金，仍计入账户权益。撤单时退回可用余额。
- AI 委托可携带可选的 `aiDecision` 开仓依据。市价成交直接写入开仓流水，限价成交从挂单传递原快照。开仓流水同时保留当时的第一阶段落袋价，供历史节点展示。
- `tradeHistory`: 本地保留最近 1,000 条开仓、分批止盈和平仓成交。包含可选的 `positionId`、`leverage`、`takeProfit`、`stopLoss`、`triggerTitle` 等字段，向后兼容已有记录并用于串联交易节点。

## 3. 对外暴露核心方法与真实费率模型
- 同币同向按 source 和 deploymentId 隔离。委托、持仓、部分平仓与最终成交传递 deploymentId 和 strategyName。App 根据持久化的风控开关同步 aiHalted，熔断时拒绝 AI 市价和限价开仓，保留手动下单和平仓。

- **真实合约费率模拟**：按币安 U 本位标准计费——吃单（市价/止损）`0.05%`（`TAKER_FEE_RATE`）、挂单（限价触价）`0.02%`（`MAKER_FEE_RATE`）；开仓即扣除开仓手续费，平仓与分批落袋结算时扣除平仓手续费并记录扣除双边手续费后的净已实现盈亏。
- `placeOrder(input)`：手动下单面板 (`trade-panel`) 与 AI 交易助手 (`ai-copilot`) **共用同一下单入口**（支持传入 `partialTpPrice` 第一阶段落袋价）。
- `calcBreakevenStop` 统一计算持仓表预览与分批成交后的保本止损价。
- `partialCloseAndBreakeven(positionId, markPrice, ratio)`：**🛡️ 利润守护者执行入口**——触及 `partialTpPrice` 时自动平掉 50% 仓位结算落袋净盈利，并将剩余 50% 仓位的止损价移至**真保本价**（开仓均价顺盈利方向偏移 `0.12%` 缓冲，覆盖双边手续费与资金费率/滑点，标记 `breakevenMoved: true`），同时写入 `PARTIAL_CLOSE_LONG / PARTIAL_CLOSE_SHORT` 流水供节点画布展示。
- `calcPositionSettlement(position, exitPrice)` 供止盈止损预估和全平结算共用，按当前剩余仓位及开平仓手续费计算净盈亏。
- `closePosition(positionId, markPrice, reason)`：按传入的模拟成交价平仓，扣除平仓手续费并结算净盈亏。
- `onPriceTick(symbol, currentPrice, tradeTimeMs?)` 按行情层传入的成交顺序检查限价委托、止盈、分批保本、止损及模拟强平。同一毫秒可有多笔成交，由行情层按成交 ID 去重和排序。K 线高低点不参与撮合。
- 传入交易所成交时间时，早于挂单创建或当前仓位生效的成交不会触发该委托或仓位。限价入仓、部分止盈和全平时，行情层的毫秒时间作为 `placeOrder`、`partialCloseAndBreakeven` 和 `closePosition` 的可选末参数写入流水。未传时间时沿用本地时钟。

## 4. 成交提示音与待办扩展
应用挂载时通过 `listenForTradeSounds` 订阅新增成交流水，页面交互后启用 Web Audio。开仓、加仓播放上行双水滴，部分或全部平仓播放下行双水滴。手动与 AI 成交共用规则，120 毫秒内同类成交合并提示。恢复历史、挂单和撤单静音。后续可扩展独立音量设置。
