# 分享海报渲染器冻结约定（P3，任务 #85）

分享海报渲染器的冻结约定和 golden 防回归规则。

## 1. 冻结约定

- **固定暖色品牌样式**：海报颜色取自 `packages/app/src/guest-home/guest-home.ts` 的静态暖色色板（`GUEST_COLORS` / `GUEST_COVER_PALETTES`），是固定的「号外头版」视觉。渲染器与预览弹层**不读运行时主题、深色模式或圣诞活动**（不读 `appearanceResolved()` / `appearanceNow()` / campaign 状态）。
- **不再新增平台/主题分支**：`packages/app/src/poster/poster-layout.ts`（纯文本/排版计算）、`packages/app/src/poster/poster-canvas.ts`（Canvas 绘制与 PNG 编码）和 `packages/app/src/poster/poster-dialog.tsx`（预览/导出弹层）保持平台、主题无关；不要在这里加 `platform === ...`、`dark:`、主题色 token、活动换肤或按宿主分叉的绘制逻辑。
- **新平台只改适配层**：平台能力差异只放在 `poster-export.ts`（能力矩阵与 `PosterExportHost`）与 `poster-export-native.ts`（原生壳导出/分享/复制）以及各宿主入口的注册接线；渲染器、数据模型 `poster.ts`、二维码 `qr.ts` 不感知平台。
- **新需求先评审**：任何视觉设计、布局、文案或平台/主题定制需求，先由任务评审确认再动渲染器；不要用增量条件分支绕过冻结。数据模型（`poster.ts`）只放公共详情页字段，私有数据永不进入海报。

## 2. Golden 防回归

测试位于 `apps/web/tests/poster-golden.test.ts`，快照在 `apps/web/tests/poster-golden.fixtures.json`。使用确定性的文本测量器生成布局 display list（不依赖真实字体/像素 diff 依赖），覆盖：

- **活动海报**：长标题（两行 + 省略号）、长地址 + 满员（「已满员 · N/M 人」与可选地址截断/丢弃）、无简介（跳过简介区域、二维码位置不漂移）。
- **地点海报**：长标题 + 长地址、无简介。
- **二维码边界**：长 URL 先尝试 Q 级别，`box < 5` 时降级到 M 级别且 `box = 5` 的布局快照；M 级别仍 `box < 5` 的 `qr_too_dense` 失败路径（以及超长数据的 `qr_too_long`）。
- **Base64 分块回归（#72）**：跨 32KB 分块边界的 `bytesToBase64` 长度/摘要/首尾片段/末尾 padding 快照，防止再次出现中间补齐或位移。
- 每个布局快照包含：`facts`（标题/信息行/简介/URL/二维码/页脚布局事实）、正文 `ops`（不含装饰纸纹点与二维码模块矩形）、纸纹点数量与摘要、二维码模块矩形数量与摘要、全部 ops 的数量与摘要。任何颜色、文案折行、位置、二维码或纸纹变化都会改变快照。

## 3. 快照更新策略

- 非视觉重构（搬家、类型收紧、测试整理）**不应改动 golden 快照**；若快照变化，先查明是否改变了渲染输出。
- 经评审确认的视觉/布局/文案变更，须在同一 PR 明确说明原因，并更新 `apps/web/tests/poster-golden.fixtures.json`：运行 `cd apps/web && nsh test tests/poster-golden.test.ts`，按失败输出中的 actual 快照替换对应条目，人工检查 diff 后再提交。禁止为了让 CI 变绿而盲目整文件覆盖快照。
- 验收截图按任务 #86 策略最多 1–2 张关键图；常规改动以测试结果和布局快照 diff 说明，不把整批截图提交进仓库。
