# 手动合约下单面板 (`src/features/trade-panel`)

## 1. 业务职责
提供手动开仓下单交互（市价委托 / 限价委托、杠杆调节、仓位比例快捷计算、止盈止损设置），将委托单送入本地虚拟撮合引擎。

## 2. 核心数据与状态流
- **价格获取**：市价开多默认取盘口卖一价 (`asks[0].price`)，市价开空默认取买一价 (`bids[0].price`)，贴近真实交易所滑点规则。
- **下单执行**：调用 `usePaperStore.getState().placeOrder({ ..., source: 'MANUAL' })`。

## 3. 交互与动效关键点
- 面板标题带箭头，**默认收起**（收起时只显示标题与可用余额），点击展开/收起；展开状态记忆在 `localStorage`（键 `ai-futures-trade-panel-expanded`）。箭头旋转用 `springSnappy`，表单高度折叠用 `springGentle`。
- 委托类型胶囊使用 `motion` 的 `layoutId` 共享动画。
- 限价输入框与止盈止损面板使用 `AnimatePresence` 实现平滑高度折叠。
- **AI Pro 策略直连（v2.0）**：面板顶部可下拉选择任意 `RUNNING` 状态的 AI Pro 部署实例，点击「开多 / 开空」调用 `executeDeploymentSignal`，按画布预算、杠杆与止盈止损直接在交易台开仓。
- **TP/SL 快捷百分比（v2.0）**：止盈止损区提供 `+2% / +5% / +10%` 与 `-1% / -2% / -3%` 胶囊，基于当前参考价自动回填。
- **费率预估（v2.0）**：实时展示预估占用保证金，并按委托类型显示手续费（市价 Taker 0.05% / 限价 Maker 0.02%）。

## 4. 对外接口 & 待办扩展
- 对外唯一导出：`<TradePanel />`。
- 依赖：`@/shared/ai-pro/aiProStore`（读取部署实例）、`@/shared/ai-pro/aiProExecution`（执行策略信号）、`@/shared/layout/layoutStore`（跳转策略工作室）。
- 待办扩展：增加“只减仓 (Reduce-Only)”选项与分批止盈设置。
