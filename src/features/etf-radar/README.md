# BTC 现货 ETF 资金流向与情报 (`src/features/etf-radar`)

## 1. 业务职责
为交易工作区提供独立的 **BTC 现货 ETF 资金流向模块**（可从「编辑布局」悬浮菜单点击添加或拖放至任意分栏），重点拆解每日**总流入（Gross Inflow）与总流出（Gross Outflow）**的双向博弈，并叠加同期 BTC 收盘价格与实时 ETF 机构快讯。

## 2. 数据流
- 优先直连支持 CORS 的 `https://www.tftc.io/bitcoin-etf-flows/data.json`（并自动回退本地 Vite 代理 `/proxy-etf-series` 与 `/proxy-bitcoin-etf`）拉取 `TFTC / SoSoValue` 完整 `days` 交易日历史序列（含每日各发行商 `perEtfUsd`、净流向、`totalNetAssetsUsd` 与 `btcCloseUsd`），内存缓存 5 分钟。
- 实时 BTC 价格复用 `useMarketStore.tickers.BTCUSDT`。
- ETF 专属快讯从 `useNewsStore.items` 中按 `ETF / IBIT / FBTC / GBTC / 贝莱德 / 富达 / 灰度 / SEC` 等关键词智能筛选（挂载本模块时，工作区自动开启快讯源刷新）。

## 3. 交互关键点
- 资金流首次加载使用指标、柱图和列表组合骨架，加载完成后区分无数据和请求失败。

- **双向资金博弈仪表盘**：支持 `7D / 14D / 30D / 60D` 窗口切换，展示总流入、总流出、双向占比进度条、换手规模、净流向、总资产 AUM 与连续流入/流出天数。
- **双向镜像柱 × BTC 价格图**：零轴上方绘制总流入绿柱、零轴下方绘制总流出红柱，叠加 BTC 价格走势线；悬停实时预览该日详情，点击柱子可锁定该交易日并联动下方机构明细。
- **机构流向与 ETF 资讯切换**：机构流向使用居中零轴双向进度条直观呈现各发行商当日买盘/抛压及历史累计净流入，支持按波动/流入/流出/累计排序。

## 4. 对外接口与待办扩展
- 对外仅通过 `index.ts` 导出 `<EtfRadarPanel />`。
- 后续可扩展美股 ETH 现货 ETF 与港股现货 ETF 切换。
