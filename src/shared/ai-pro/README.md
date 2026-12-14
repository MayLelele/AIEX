# AI Pro 共享状态与策略编译底座 (`src/shared/ai-pro/`)

## 业务职责
参照币安 AI Pro（Binance AI Pro）架构，统一管理 AI 策略全生命周期状态：
- 策略画布节点与 Python 代码编译（版本自动递增、逻辑变更需重新审批）
- 自动化代码检查（沙盒语法与风控边界校验）
- 模拟盘（Paper）与实盘（Live）双轨独立部署（同时运行上限 10 个策略）
- 主账户与专属 AI 策略子账户物理隔离及手动划转（AI 提现权限永久锁定关闭）
- 五层权限隔离、六道硬风控护栏与全局紧急熔断 Kill Switch

## 数据流
- UI 层（`ai-pro-studio`、`ai-account-risk`、`market-header`、`WorkspaceNavigation`）统一读写 `useAiProStore`。
- 停用策略或触发全局 Kill Switch 时，直接联动 `usePaperStore` 撤销 AI 挂单并平掉 AI 持仓。

## 交互关键点
- 任何对话修改或画布参数变更都会递增 `version` 并重置 `codeCheckStatus` 为 `IDLE`。
- 实盘部署必须校验子账户余额与全局风控护栏。

## 待办扩展
- 接入真实后端策略运行容器与链上/交易所 API 密钥隔离签名服务。
