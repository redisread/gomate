# GoMate 桌面网页端「地点」tab 设计说明（主从两栏：紧凑行列表 + 自动选中详情）

本次改动仅用于已登录的 Web 用户。窗口宽度达到 900px 时，`/places` 采用主从两栏。访客、原生应用（含宽窗）、窄屏和独立地点详情页 `/places/:id` 保持原有布局与操作。

## 1. 现状问题（2026-12-23 preview 实测，1440×900）

1. 左栏固定 380px，却塞入整张详情大卡（132px 封面 + 完整介绍 + 标签 + 活动数），单卡约 426px 高：首屏只见 1 张完整卡，19 个地点要滚约 8,600px；右栏 1060px 大部分空白。
2. 筛选 chips 在 340px 内容宽里横向滚动截断：玩法行「徒步」被切一半、第 4 个「美食」完全不可见；标签行「亲子」被切，后面 4–5 个标签要横向滑动。
3. 进入页面右侧只有「在左侧选一个地点」引导卡，不自动选中；左卡已把详情写完，右侧只是重复。
4. 细节：面包屑「地点 / 地点列表」「地点 / 地点介绍」像内部文案；活动数为 0 时同时显示「加载中…」；「分享地点 ↗」单独飘在封面右上；选中地点不写 URL，刷新/分享即丢；任意筛选变化都清空选中退回引导卡。
5. 宽屏详情空状态里的「看看其他地点」按钮会回到同一列表，宽屏下没有意义。

## 2. 桌面宽屏方案

### 2.1 左栏列表（`places-list-pane`，420px，`p-3`，纵向间距 8px）

- **页头**：去掉「地点 / 地点列表」面包屑（顶栏已高亮「地点」）；标题「逛{城市}的地点」不变（H1 `text-2xl font-extrabold`）；标题行右侧新增结果计数 `places-result-count`（`text-sm text-muted-foreground`）：
  - 全部加载完且无筛选：`共 N 个地点`
  - 有筛选（搜索/玩法/标签/有活动可加入）且加载完：`找到 N 个地点`
  - 还有下一页（`next_cursor` 非空）：`已显示 N 个地点`（配合「加载更多地点」按钮）
  - 仅在加载完成、无错误且列表非空时显示。
- **搜索框**：不变（`places-search-row` / `places-search` / `places-search-clear`）。
- **筛选区**（`places-filters`，gap 8）：宽屏改为**可换行**，不再横向滚动、不再截断：
  - 玩法行 `places-type-wrap`（`flex-row flex-wrap items-center gap-1`）：4 个玩法 chip（`places-type-*`）+「有活动可加入」（`places-open-only`）+「清除」（`places-clear`，有筛选时）。
  - 标签行 `places-tag-wrap`：已选标签（`places-tag-*`）+ 常用标签（`places-tag-common-*`，最多 8 个）+「🏷 标签」（`places-tags-open`）。窄屏的横向滚动 `places-type-scroll` / `places-tag-scroll` 保留不动。
  - 桌面 chip 保持 40px 最小高度、颜色和选中态，水平内边距 8px、间距 4px（`min-h-10 rounded-(--radius-chip)`）。
- **列表项** `location-card-{id}` 改紧凑行（`compact`）：
  - 容器：`flex-row items-center gap-3 rounded-(--radius-card) border px-3 py-1.5 shadow-card`；选中 `border-(--amber-line) bg-(--amber-soft)`，未选 `border-border bg-card`。
  - 左：`PlaceCover` 56×56（`monogramSize 26` / `decorSize 44` / `radius 10`）。
  - 右（`min-w-0 flex-1 gap-0.5`）：
    - 第 1 行：名称（`text-[15px] font-bold`，单行省略）；有可加入活动时右侧 amber 小徽标 `location-count-{id}`「N 个活动可加入」（`text-xs font-semibold text-(--amber-ink)`，`bg-(--amber-soft)`；选中行内改 `bg-card border border-(--amber-line)` 以免同色不可见）。无活动时不显示（不再写「暂无活动」占一行）。
    - 第 2 行：`适合 {玩法}`（`location-suitable-{id}`，`text-xs font-semibold text-(--amber-ink)`，无适合类型时省略）。
    - 第 3 行：标签 `location-tags-{id}`，最多 2 个 chip（`px-2 py-0.5`）+ 溢出 `location-tags-extra-{id}`「+N」（`text-xs font-semibold text-muted-foreground`）；无标签时省略。
  - **不再在列表里显示**完整介绍（只留在右栏详情）。行高随内容变化，列表行间距 4px，首屏可见 6–8 个地点。

### 2.2 右栏详情（`places-detail-pane`）

- 内容列宽 `max-w-[560px] → max-w-[720px]`（`self-center`，`p-5`）。
- **自动选中**：宽屏进入 `/places`（无 `place` 参数）时，列表加载完成后自动选中第一条，并把它写进地址栏；有 `?place=<id>` 时选中该地点（深链/刷新/分享保持）；若该 id 不在当前结果里则回退到第一条。
- **选中态写进 URL**：`/places?...&place=<id>`（追加在 `open` 之后）。点选卡片 `history: push`；自动选中 / 回退第一条 `history: replace`（不污染后退栈）。
  - 浏览器后退/前进在同一筛选列表的两个地点之间切换时只换右栏详情，不重新拉列表。
  - 换筛选（搜索、玩法、标签、有活动可加入、清除、切城市）时：先保留当前选中；新列表返回后若仍包含它则继续选中，否则回退到第一条；列表为空时清除选中（URL 去掉 `place`）并显示引导卡。切城市清空选中并自动选新城市第一条。
  - 从右栏进入活动详情再返回（`goBack`）恢复到同一地点。
- **详情排版**：
  - 封面 `place-detail-cover` 高 136 → 180（`monogramSize 96` / `decorSize 148`）。
  - 去掉宽屏的「地点 / 地点介绍」面包屑（窄屏保留）。
  - 标题行：名称 `place-name`（`flex-1`）+「分享地点 ↗」`place-share` 放在同一行右侧（`min-h-11 shrink-0`）；去掉原先独立在封面右上的那一行（独立详情页保留原有返回与分享按钮行）。
  - 「这里的活动」：首次加载中（`activitiesLoading` 且列表为空）只显示标题与「加载中…」，加载完再显示 `place-activity-count`「N 个活动」，不再出现「0 个活动 / 加载中…」并排。
  - 活动空状态里的「看看其他地点」（`place-see-places`）在桌面 Web 双栏中隐藏，该布局只留「去看看全部活动」。
  - 引导卡 `places-guide`（「在左侧选一个地点」）保留，仅在没有选中地点时出现（筛选无结果、列表为空、加载失败）。

### 2.3 不变的部分

- 窄屏（`places-scroll`）卡片、面包屑、横向滚动筛选、单页详情（`place-scroll`）与所有现有 testID/文案不变。
- 窄屏卡片仍显示完整介绍、「暂无活动」、最多 3 个标签 + 溢出。
- 顶部导航、城市切换、分享海报、标签弹窗（窄屏底部抽屉 / 宽屏居中弹层）行为不变。

## 3. 选择与地址同步

- `packages/app/src/navigation/routes.ts` 解析和生成 `place`，空白值视为未选择。`packages/app/src/app/app-controller.tsx` 在首次加载完成后，把本次列表实际使用的 `city_id` 和选中项一起写入当前历史记录。切城后再后退，原记录仍指向原城市。
- `reconcilePlaceSelection` 在首屏、翻页、复用列表和切换布局时校正选中。目标尚未出现且存在下一页时继续按游标加载，直到找到目标或明确到达末页。请求失败可重试，过时请求不写入新列表。
- 重复点击已激活的地点 tab 保留当前筛选和选中。浏览器历史仅变更选中项时复用已有列表。主动点行使用 `push`，自动回落、补齐城市和收窄窗口使用 `replace`。窗口收窄时保留城市与筛选，移除 `place`。再次展开时自动选首项。
- `packages/app/src/screens/PageContentScreen.tsx` 把登录态、Web 平台和宽度决定的布局传给 `PlacesList`。地点列表状态由 `packages/app/src/stores/places.ts` 管理。只有主从布局的 `PlaceDetail` 改变封面、分享按钮和空状态。右栏坐标地图嵌入当前地点详情，使用地点的可空 `latitude` / `longitude`，无坐标时保留地点信息布局并显示无地图状态。

## 4. 验收清单

- 1440×900 / 1280×800 登录后进入「地点」：自动选中第一条且右栏显示详情；地址栏出现 `place=<id>`；刷新/粘贴该地址仍选中同一地点；`?place=` 不存在时回退第一条。
- 列表为紧凑行（56px 缩略图 + 名称 + 适合/活动徽标 + ≤2 标签），首屏可见 ≥ 6 个；无「暂无活动」占位；结果计数文案随筛选/分页变化。
- 筛选区玩法与标签全部完整换行显示，无半截胶囊、无横向截断（对比 `places-type-wrap` 内各 chip 的右边界 ≤ 左栏右边界）。
- 点选另一地点：详情切换、URL 更新；浏览器后退/前进在两个地点间切换且不重拉列表。
- 输入搜索/切玩法/标签/有活动可加入：当前地点仍在结果中则保持选中与详情；不在则回退第一条；无结果时显示空态卡与引导卡；切城市后选中新城市第一条。
- 右栏详情：封面 180、无面包屑、分享在标题行右侧、活动加载时无「0 个活动 + 加载中…」并排；空活动卡宽屏只有「去看看全部活动」。
- 从右栏点活动详情再返回：回到同一地点并保持选中。
- 窄屏 390×844：与改动前一致（大卡、面包屑、「暂无活动」、横向滚动筛选、单页详情、`place-back`、`place-see-places`），`/places` 不带 `place=`。
- 浅色/深色/圣诞主题、无横向溢出、无新增 console 错误。
- 单测：`routes.test.ts`（`place` 参数往返/容错）、新 `places-desktop.test.tsx`（自动选中、深链、筛选保留/回退、结果计数、紧凑行/换行筛选、窄屏无回归）、`phase1.test.tsx` 宽屏用例按新行为更新；web `nsh test`、`nsh check`、`pnpm fmt:check`、`pnpm knip` 全过。
