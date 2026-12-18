# 流动性猎杀与反转狙击共享量化底座 (`src/shared/sniper`)

## 1. 业务职责
为原生 Lightweight Charts K 线主图叠加层（`src/features/chart-panel/SniperLayer.tsx`）与右侧猎杀专席面板（`src/features/liquidity-sniper/`）提供统一的止损池投影、扫损插针（SFP）侦测、微观订单流吸收计算与 ATR 反转狙击轨道推演，避免跨 `features` 私有引用。

## 2. 数据流
- 当主图启用任一猎杀图层（`热力止损池` / `扫损靶心` / `AI 狙击轨道`）时，主图直接将当前周期的 `bars` 同步至 `useSniperStore`（`syncFromChart`），使主图切换任意周期（`1m`–`1D`）时右侧诊断与狙击舱实时同频；若主图未开启猎杀图层，则由 `useSniperCandleSync()` 自动回退订阅共享 K 线网关。
- 融合 `useMarketStore` 的标记价、买卖盘口深度与逐笔成交，输出多空止损池磁吸天平、三维接针吸收分与 `1R` 保本狙击蓝图。

## 3. 核心算法关键点
- `computeLiquidityPools`：基于近期摆动极值与 `14` 周期 ATR 投影上下双向 `25x / 50x / 100x` 强平止损密集带。
- `detectFvgZones`：扫描近 80 根 K 线中尚未完全回补的 3-K 线机构公允价值缺口（FVG 流动性真空带与 50% CE 均衡轴）。
- `detectSweepEvents`：识别刺破前高/前低后快速收回的长影线扫损反转 K 线。
- `buildSniperBlueprint`：按 `ARMED`（扫损已确认市价狙击）、`AMBUSH`（逼近止损池限价接针）、`STALKING`（潜伏轨道）三态生成入场、ATR 止损、`1R` 保本与对侧止损池目标价。

## 4. 待办扩展
- 支持跨周期共振止损池权重加权。
