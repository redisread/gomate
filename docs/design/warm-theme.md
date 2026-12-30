# GoMate 暖色主题统一设计说明（登录后全部界面）

全产品暖色主题规范，覆盖共享界面和各平台宿主配置。配色与形状沿用 `docs/design/guest-home.md` 的「周末号外」视觉规范。

## 1. 目标与范围

**目标**：全产品只有一套视觉——游客首页（G01 / G01W）的暖色「周末号外」气质。登录后不再切回素净的黑白界面；游客首页、登录/注册页、登录后的每一个页面和弹层看起来是同一个产品。

**范围**

- 登录后外壳：窄窗顶栏 / 底栏，宽窗顶栏 / 侧栏 / 账户区。
- 发现 D01 / D01W、城市切换 D05、地点 P01 / P02、活动详情 A02、分享 A03。
- 发布与编辑 H01–H12（表单、复盘、成功页）、我的行程 J01–J04、消息列表与对话、通知列表与详情、我的 S06 / S07。屏蔽与举报 UI 已下线，历史接口与深链兼容说明见 `docs/design/profile.md`。
- 登录 / 注册 S01 / S02、邮箱验证 `/verify-email`、重置密码 `/reset-password`。浏览器 OAuth `/consent` 前端链路已下线，原生 OAuth token 契约见 `docs/api-contract-phase1.md` §8。
- 全部现行弹层（确认、分享、城市切换、地点/标签选择等）、空态、错误态、加载态、未读徽标。屏蔽与举报弹层已下线。

**不改**：业务逻辑、路由、文案、数据口径、API、数据库、原生端 Rust 代码、游客首页的功能与版式。游客首页只做一处颜色对齐（`muted` 调深，见 §3.4）。

## 2. 设计原则

1. **奶油纸面 + 琥珀强调**：页面底是暖奶油 `#FBF4E5`，卡片是更亮的纸白 `#FFFDF8`；琥珀黄只用于「主操作 / 当前选中 / 自己的话」，不铺大面积。
2. **墨色文字，不用纯黑**：主文字 `#211B13`，次级 `#4A4033`，辅助 `#6F6455`；暖色描边 `#E9DDC7` 代替冷灰线。
3. **形状有层次**：卡片 20px 圆角 + 柔和暖阴影；面板/弹层 24px；输入框与内嵌小块 12px；按钮、胶囊、筛选全圆角（999px）。
4. **同一语义一个颜色**：成功用绿（已成行），提醒/空位用粉（还空着），危险用砖红，其余一律暖中性；不再出现黑白灰蓝的第二套配色。
5. **暖色是默认调性**：浅色使用游客首页的暖色纸面，外观偏好仍可切换到当前实现提供的深色主题；深色保持暖色语义与可读对比。

## 3. 主题 token（唯一来源：`packages/app/theme.json`）

### 3.1 接入方式

NSH 0.11.0 原生支持主题文件：`nsh.json` 的 `"theme"` 指向 shadcn `cssVars` 格式的 JSON，类名直接使用 token（`bg-background`、`bg-primary`、`border-border`、`rounded-(--radius-card)`、`bg-(--amber-ink)` 等），TSX 里可用 `token("amber-ink")`。已在本地用 nsh 0.11.0 实测通过：**相对路径跨目录引用主题文件可用**（`"theme": "../../packages/app/theme.json"`），自定义 token 与 `"tailwind".shadow` 自定义阴影类（`shadow-card`）均可用。

- 新增 `packages/app/theme.json`（内容见 §3.2），作为全产品唯一颜色与圆角来源。
- `apps/web/nsh.json`、`apps/desktop/nsh.json`、`apps/mobile/nsh.json` 都加：
  - `"theme": "../../packages/app/theme.json"`
  - `"tailwind": { "shadow": { … } }`（见 §3.2 末尾，三个文件必须逐字一致）
- `"theme"` 提供暖色基础 token。应用运行时的外观偏好在 `packages/app/src/appearance/` 选择浅色或深色主题，`GuestHome` 通过 `guestColorsForTheme(...)` 按当前主题生成 palette，游客首页的卡片与抽签视觉保持同一套语义颜色。
- 现有 `App.tsx` 已全部使用语义类（`bg-background` / `bg-card` / `text-foreground` / `text-muted-foreground` / `bg-primary` / `text-primary-foreground` / `border-border` / `bg-muted` / `text-destructive` / `rounded-(--radius)`）。换主题后全局自动变暖，再按 §4 做组件级打磨、按 §5 逐页收口。

### 3.2 `packages/app/theme.json`

```json
{
  "cssVars": {
    "theme": {
      "radius": "16px",
      "radius-card": "20px",
      "radius-panel": "24px",
      "radius-field": "12px",
      "radius-chip": "999px"
    },
    "light": {
      "background": "#FBF4E5",
      "foreground": "#211B13",
      "card": "#FFFDF8",
      "card-foreground": "#211B13",
      "popover": "#FFFDF8",
      "popover-foreground": "#211B13",
      "primary": "#EAB54B",
      "primary-foreground": "#241A06",
      "secondary": "#FDF8EE",
      "secondary-foreground": "#4A4033",
      "muted": "#F8EBCF",
      "muted-foreground": "#6F6455",
      "accent": "#F3E6C8",
      "accent-foreground": "#211B13",
      "destructive": "#A8331F",
      "destructive-foreground": "#FFFDF8",
      "border": "#E9DDC7",
      "input": "#9E8A63",
      "ring": "#A8720F",
      "amber-deep": "#D69C2A",
      "amber-line": "#B07A18",
      "amber-soft": "#F8EBCF",
      "amber-border": "#EFD9A8",
      "amber-ink": "#5C4210",
      "bg-soft": "#FDF8EE",
      "ink-2": "#4A4033",
      "line-2": "#F0E6D2",
      "pink": "#F6CFC4",
      "pink-ink": "#8A2B1E",
      "green": "#2F6B4F",
      "green-soft": "#DCEADF",
      "deck-1": "#EFE1C4",
      "deck-2": "#E9D9B6",
      "overlay": "rgba(33, 27, 19, 0.45)"
    }
  }
}
```

三个 `nsh.json` 里共用的阴影扩展（写入各自 `"tailwind"` 段）：

```json
"tailwind": {
  "shadow": {
    "card": "0 16px 26px -20px rgba(90,66,20,0.5)",
    "lift": "0 18px 30px -22px rgba(90,66,20,0.45)",
    "amber": "0 8px 18px -8px rgba(214,156,42,0.55)",
    "panel": "0 20px 36px -28px rgba(90,66,20,0.5)"
  }
}
```

若 `"tailwind".shadow` 在某个宿主上不生效，退路是在 `packages/app` 里放导出的阴影字符串常量用内联 `style`，颜色方案不变。

### 3.3 token 用途与对比度基线

| token | 值 | 用途 | 对比度（实测） |
|---|---|---|---|
| `background` | `#FBF4E5` | 页面底（奶油纸面） | — |
| `foreground` | `#211B13` | 主文字 | 15.6:1 on background |
| `card` / `popover` | `#FFFDF8` | 卡片、弹层底 | — |
| `card-foreground` / `popover-foreground` | `#211B13` | 卡片上文字 | 17:1 on card |
| `primary` | `#EAB54B` | 主按钮底、选中 tab、筛选选中、自己发出的气泡 | — |
| `primary-foreground` | `#241A06` | 主色上的文字 | 9.2:1 on primary；7.1:1 on amber-deep |
| `secondary` | `#FDF8EE` | 面板软底（同 `bg-soft`） | — |
| `muted` | `#F8EBCF` | 柔和块、选中卡片、胶囊/标签底、对方气泡、头像底 | — |
| `muted-foreground` | `#6F6455` | 辅助文字（比游客首页 `#8E8375` 略深，保证密集小字 AA） | 5.3:1 bg / 5.7:1 card / 4.9:1 on muted |
| `accent` | `#F3E6C8` | 组件内部悬停 / 高亮行底 | — |
| `destructive` | `#A8331F` | 错误文字、危险操作描边/底色 | 6.5:1 on card；6.1:1 on bg |
| `destructive-foreground` | `#FFFDF8` | 危险底色上的文字 | 6.5:1 on destructive |
| `border` | `#E9DDC7` | 卡片描边、分隔线 | 装饰性 |
| `input` | `#9E8A63` | 输入框描边（需可辨认） | 3.3:1 on card；3.1:1 on bg |
| `ring` | `#A8720F` | 键盘焦点环 | 4.1:1 card / 3.8:1 bg / 3.5:1 on amber-soft |
| `amber-deep` | `#D69C2A` | 主按钮按下态、装饰强调（**不可作小字色**） | 2.4:1 on card |
| `amber-line` | `#B07A18` | 选中态描边 | 3.7:1 card / 3.2:1 amber-soft |
| `amber-soft` | `#F8EBCF` | 同 `muted`，供语义直读与游客首页对齐 | — |
| `amber-border` | `#EFD9A8` | 浅琥珀描边（kicker/引导块） | — |
| `amber-ink` | `#5C4210` | 链接、强调文字（浅底上的「琥珀文字」） | 9.2:1 card；7.9:1 on amber-soft |
| `bg-soft` | `#FDF8EE` | 顶栏 / 侧栏 / 面板软底 | — |
| `ink-2` | `#4A4033` | 正文次级字（同 `secondary-foreground`） | 10:1 card / 9.3:1 bg |
| `line-2` | `#F0E6D2` | 卡片内细分隔线 | — |
| `pink` / `pink-ink` | `#F6CFC4` / `#8A2B1E` | 空位胶囊、提醒软底 / 其上文字 | 6.0:1 |
| `green` / `green-soft` | `#2F6B4F` / `#DCEADF` | 已成行、成功 / 其上文字 | 5.1:1 |
| `deck-1` / `deck-2` | `#EFE1C4` / `#E9D9B6` | 游客首页牌背 | — |
| `overlay` | `rgba(33,27,19,0.45)` | 弹层遮罩（暖墨色半透明） | — |

圆角 token：`radius` 16px（通用）、`radius-card` 20px（卡片）、`radius-panel` 24px（弹层/面板/登录卡）、`radius-field` 12px（输入框、内嵌小块、封面缩略图）、`radius-chip` 999px（按钮、胶囊、筛选、tab）。

### 3.4 游客首页对齐

- 游客首页其余颜色与版式**一律不变**（PR #26 已验收）。
- 唯一改动：`packages/app/src/guest-home/guest-home.ts` 的 `GUEST_COLORS.muted` 由 `#8E8375` 调深为 `#6F6455`，与主题 `muted-foreground` 同值（游客页 12.5–14px 辅助小字对比度 3.4:1 → 5.3:1）。同步更新 `docs/design/guest-home.md` §6 的取值表。
- 防止两份颜色漂移：`theme.json` 为唯一来源。若 NSH 打包支持 JSON import，`GUEST_COLORS` 直接由 `theme.json` 派生；否则保持字面量，并在 `apps/web` 加单测断言 `GUEST_COLORS` 与 `theme.json` 的对应 token 逐一相等（映射：`bg→background`、`bgSoft→secondary`、`card→card`、`ink→foreground`、`ink2→ink-2`、`muted→muted-foreground`、`line→border`、`line2→line-2`、`amber→primary`、`amberText→primary-foreground`、`amberDeep→amber-deep`、`amberSoft→amber-soft`、`amberBorder→amber-border`、`amberInk→amber-ink`、`pink→pink`、`pinkInk→pink-ink`、`green→green`、`greenSoft→green-soft`、`deckBack1→deck-1`、`deckBack2→deck-2`）。
- 把可复用的视觉小件从 `GuestHome.tsx` 抽到共享模块（如 `packages/app/src/appearance/warm-ui.tsx`）：`BrandMark`、地点封面（`coverPalette` / `coverInitial` 的渐变首字封面）、以及按钮/卡片/胶囊的样式常量。游客首页与登录后 UI 共用同一份实现，游客首页输出保持像素级不变（只随 `muted` 变化）。

## 4. 组件规范（登录后 UI）

> 类名写法为建议；等价的语义 token 组合均可，但颜色、圆角、层次要与下表一致。不要保留任何旧的中性色 / 纯黑 / 纯白底（`bg-black`、`bg-white`、`text-zinc-*` 等）。

### 4.1 页面、卡片与列表块

- 页面底：`bg-background`（已有）。列表容器本身不加底，直接放在奶油纸面上。
- 卡片（活动卡、地点卡、行程卡、通知行、会话行、资料卡、空态块、引导块）：`bg-card border border-border rounded-(--radius-card) shadow-card p-4`（大块 `p-5`）。
- 选中态（宽窗发现选中活动、选中地点、选中筛选/标签）：`border-(--amber-line) bg-(--amber-soft)`；文字仍为 `text-foreground`。
- 内嵌柔和块（详情里的时间地点信息块、登录页活动摘要、分享链接框、只读锁定字段）：`bg-muted rounded-(--radius-field) p-3`/`p-4`，保持现有结构。
- 卡片内分隔线：`border-(--line-2)`。
- 不要给页面加新的大色块或插图；保持现有信息密度与间距，只换材质与形状（圆角、描边、阴影、胶囊）。

### 4.2 按钮

所有按钮保持 `min-h-11`（可点区域 ≥44px）与既有 testID / 行为。

- **主按钮**（`bg-primary` 系）：`rounded-(--radius-chip) bg-primary px-5 py-3 shadow-amber active:bg-(--amber-deep)`，文字 `text-base font-bold text-primary-foreground`。
- **次按钮**（`border border-border` 系）：`rounded-(--radius-chip) border-[1.5px] border-border bg-card px-5 py-3 active:bg-(--amber-soft)`，文字 `text-base font-semibold text-(--ink-2)`（若任意边框宽度写法不被支持，用 1px `border-border` 亦可）。
- **危险按钮**（确认弹层里的离开 / 取消活动 / 移除成员 / 退出登录）：保持描边式，`rounded-(--radius-chip) border-[1.5px] border-destructive bg-card px-5 py-3 active:bg-(--pink)`，文字 `font-semibold text-destructive`。
- 当前没有独立的实底危险按钮。新增危险操作前先确认语义色与深色模式对比度。
- **文字链接 / 行内操作**：「已选」「查看全部」「去登录」等可点文字：`text-(--amber-ink) font-semibold underline underline-offset-2`（按下 `text-(--amber-deep)`）。安静的辅助链接（清除筛选等）可保持 `text-muted-foreground underline`，按下变 `text-(--amber-ink)`。**禁止 `text-primary` 作文字色**（全仓唯一一处 `已选` 需改）：琥珀底在纸面上只有 2.2:1。
- 加载中 / 禁用：沿用现有 `accessibilityState.disabled` 与文案，可加 `opacity-60`。

### 4.3 输入与表单

- `Input` / 多行输入 / 选择器（地点、日期时间、人数、标题等）：`rounded-(--radius-field) border border-(--input) bg-card px-3 text-base text-foreground`，占位符 `placeholder:text-muted-foreground`；保持 `h-11`（多行 `min-h-24`）。
- 焦点态：交给主题 `ring`（`#A8720F`）；若 `Input` 支持 `focus:` 类，加 `focus:border-(--amber-line) focus:ring-2 focus:ring-(--ring)`，保证键盘焦点清楚可见（在奶油底与卡片上 ≥3:1）。
- 字段标签：`text-sm font-semibold text-(--ink-2)`；辅助说明 `text-xs text-muted-foreground`；错误 `text-sm text-destructive`。
- 只读 / 锁定字段：保留 `bg-muted`（琥珀软底）块，文字 `text-foreground`。
- 勾选 / 单选 / 分段选择（如活动类型、玩法标签）：选中 = `rounded-(--radius-chip) bg-primary text-primary-foreground font-semibold`，未选 = `rounded-(--radius-chip) border border-border bg-card text-(--ink-2)`（即现有结构换主题色）。

### 4.4 胶囊、筛选、状态与徽标

- 默认胶囊 / 标签：`rounded-(--radius-chip) border border-border bg-card px-3 py-1 text-xs text-(--ink-2)`。
- 选中胶囊 / 筛选项：`rounded-(--radius-chip) bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground`（沿用现有结构）。
- 状态语义（活动生命周期、成员状态、名额）：
  - 还有空位 / 即将满员：`bg-(--pink) text-(--pink-ink)`；「还空着 N 个位」用此色（与游客首页一致）。
  - 已成行 / 已确认 / 成功 / 邮箱已验证：`bg-(--green-soft) text-(--green)`。
  - 已满员：`bg-(--amber-soft) text-(--amber-ink)`（border `border-(--amber-border)` 可选）。
  - 已取消 / 已结束 / 已过期 / 中性信息（同行人数、标签）：`bg-muted text-muted-foreground` 或 `bg-muted text-foreground`。
- 未读徽标（底栏消息 tab、通知列表、会话行）：`bg-destructive text-destructive-foreground`（`text-xs font-semibold`）。未读圆点可用 `bg-(--amber-deep)`；未读行可加 `bg-(--amber-soft)` 或左侧 `border-l-2 border-(--amber-line)` 标记，二者选一，全应用一致。
- 头像圆：默认 `bg-muted` + `text-foreground`；账户/本人头像用 `bg-primary text-primary-foreground font-bold`。（2026-12-20 起用户头像改为 winkfold Doodles 默认头像图，首字圆圈作为加载失败或无 `user_id` 时的回退，配色规则不变；见 `docs/design/default-avatar.md`。）

### 4.5 导航外壳

- **窄窗顶栏**：奶油底（`bg-background` 或 `bg-(--bg-soft)`）+ 底边 `border-b border-border`；左侧 `BrandMark(24)` + 「GoMate」`text-base font-extrabold tracking-tight text-foreground`；城市切换为胶囊 `rounded-(--radius-chip) border border-border bg-card px-3 py-1.5`，文字 `text-sm font-medium text-(--ink-2)`，箭头用 `text-(--amber-ink)`。
- **窄窗底栏**：`bg-card border-t border-border`；item 全圆角胶囊，选中 `bg-primary` + `text-primary-foreground font-bold`，未选 `text-muted-foreground`，按下 `active:bg-(--amber-soft)`；未读徽标按 §4.4。
- **宽窗顶栏**：同窄窗顶栏，品牌区 + 城市胶囊 + 页面标题（`text-lg font-extrabold tracking-tight text-foreground`）。
- **宽窗侧栏**：`bg-(--bg-soft) border-r border-border`；导航项胶囊，选中 `bg-primary` + `text-primary-foreground font-bold`，未选 `text-(--ink-2)` / `active:bg-(--amber-soft)`；底部账户区 `border-t border-border`，头像琥珀底墨字，昵称 `font-bold`，状态行 `text-muted-foreground`。
- 登录后外壳不显示游客首页的「登录 / 注册」引导；未登录访问受保护页时沿用现有 `require-login` 块（做成卡片 + 主按钮）。

### 4.6 弹层与确认

- 所有 `Dialog`（确认、分享、举报、城市切换、选地点、选标签、退出登录等）：容器 `bg-card rounded-(--radius-panel) shadow-panel p-6`（宽窗弹层可 `max-w-[420px]` 保持不变）；遮罩 `backdropClass="bg-(--overlay)"`（替换现有 `bg-black/40`）。
- 标题 `text-xl font-extrabold tracking-tight text-foreground`；正文 `text-sm text-muted-foreground`；按钮按 §4.2 竖排或横排保持现有结构。
- 城市切换列表行：选中 `bg-(--amber-soft) border border-(--amber-line) rounded-(--radius-field)`，未选 `border border-transparent`。
- 弹层内错误提示 `text-sm text-destructive`。

### 4.7 文字层级

- 页眉 H1（「想出门，和谁一起去？」、各页 `role="header"` 的一级标题、详情标题）：`text-2xl font-extrabold tracking-tight text-foreground`（详情标题已是 text-2xl；窄窗宽窗一致）。
- 区块标题 / 卡片标题：`text-lg font-bold`（或 `text-base font-bold`）；小标题 `text-sm font-semibold text-(--ink-2)`。
- 正文 `text-base text-foreground`；辅助 `text-sm text-muted-foreground`；说明 `text-xs text-muted-foreground`。
- 页面 kicker（如「发现 / 找可加入的活动」「活动详情 / 玩法」）：`text-xs font-semibold tracking-wide text-(--amber-ink)` 或保持 `text-sm text-muted-foreground`；选前者时整应用一致。
- 不放大/缩小现有字号体系，只调整字重与颜色；长文本仍可换行、不截断。

### 4.8 复用游客首页的视觉件

- `BrandMark`：启动态（已有）、窄窗顶栏、宽窗侧栏、登录 / 注册 / verify-email / reset-password / consent 页头统一使用。
- 地点封面：P01 地点卡与 P02 地点详情用游客首页同一套「确定性的暖色渐变 + 首字」封面（`coverPalette` / `coverInitial`），尺寸约 120–140px 高、圆角 `radius-field`（缩略图 12px）；抽到/热门里的同一地点封面应一致。
- 游客首页的主按钮（琥珀底 + 墨字粗体 + 琥珀投影）、卡片（纸白 + 暖描边 + 暖投影）、胶囊即登录后组件的基准，两边保持同一套数值。

### 4.9 加载 / 空 / 错误态

- 启动态保持现状（奶油底 + `BrandMark` + 「加载中…」）。
- 列表加载中文案保持 muted；空态块用卡片样式（§4.1）；错误文字 `text-destructive`，重试按钮用次按钮；成功提示块用 `bg-(--green-soft)` + `text-(--green)`（若现有页面有成功态），提醒块用 `bg-(--amber-soft)` + `text-(--amber-ink)`。

## 5. 逐页落点

| 页面 | 关键落点 |
|---|---|
| 窄窗外壳 | 顶栏品牌 + 城市胶囊；底栏纸白底、选中琥珀胶囊；未读徽标深红底奶油字 |
| 宽窗外壳 | 顶栏 + 页面标题 800；侧栏软底 `bg-soft`、选中琥珀胶囊、账户区头像琥珀底 |
| 发现 D01 / D01W | 页眉 H1 800 + kicker；筛选胶囊（选中琥珀实底）；活动卡卡片式；宽窗选中项 `amber-line + amber-soft`；空态卡片；「加载更多」次按钮 |
| 城市切换 D05 | 弹层卡片式（24px 圆角、暖阴影、暖遮罩）；选中行琥珀软底 + 描边 |
| 地点 P01 / P02 | 地点卡 + 渐变首字封面；详情顶部封面 + 信息块；活动卡复用；空态卡片 |
| 活动详情 A02 | 标题 800；生命周期 / 名额胶囊按 §4.4；时间地点信息块 `bg-muted` 12px 圆角；发起人 / 成员区头像与胶囊；操作按钮按 §4.2（加入 = 主按钮，离开 = 危险描边） |
| 分享 A03 | 弹层卡片式；链接框 `bg-muted` 12px；复制 = 主按钮，其余次按钮 |
| 发布 / 编辑 H | 表单输入框按 §4.3；类型 / 标签胶囊；复盘卡与成功页卡片式，成功页主按钮；错误文字砖红 |
| 行程 J | 行程卡卡片式 + 状态胶囊；空态卡片 + 主按钮去发现 |
| 消息 | 会话列表行卡片式（未读标记全应用一致）；对话气泡：自己 `bg-primary + text-primary-foreground`，对方 `bg-muted + text-foreground`；系统消息 muted；输入栏纸白底 + 新输入框；公告条 `amber-soft` |
| 通知 | 通知行卡片式；未读标记与「消息」一致；详情卡片式；全部已读 = 次按钮 |
| 我的 S06 / S07 | 见 `docs/design/profile.md`（v2，2026-12-20）：只读身份卡（头像 56/72 琥珀底、昵称 800 作 H1、简介只读 +「编辑资料」次按钮）；账号卡设置行列表（邮箱验证状态胶囊 + 行内发送验证邮件、当前城市、退出登录红字行）；编辑态为手机独立编辑页 / 宽窗居中弹层，表单按 §4.3，保存置灰与短暂 toast 按其约定 |
| 登录 / 注册 S01 / S02 | 居中卡片 `bg-card border border-border rounded-(--radius-panel) shadow-card p-6`，卡顶 `BrandMark` + 「GoMate」；主按钮琥珀胶囊；输入框按 §4.3；切换登录/注册、忘记密码用 `amber-ink` 链接；错误文字砖红 |
| verify-email / reset-password | 同上居中卡片；成功块 `green-soft + green`；过期/失败砖红或中性，按钮按 §4.2 |
| 浏览器 OAuth consent | 已下线，不属于现行 Web UI；原生 OAuth token 契约见 `docs/api-contract-phase1.md` §8 |
| 全部弹层 | §4.6 |

## 6. 不做的事

- 不新增另一套品牌色。深色模式由现行外观偏好提供，继续使用暖色语义并保持文字与控件对比度。
- 不新增图标包、不引入远程图片或字体；不改变布局尺寸与信息层级（除把方按钮改胶囊、圆角按 §3 调整外，不改间距与排布）。（以上为暖色主题任务范围；之后默认头像任务 #31 引入 API 生成的同源 SVG 并补充 CSP `img-src`，见 `docs/design/default-avatar.md`；资料页 v2 重构引入编辑入口铅笔、保存成功对勾等内联 SVG 小图标并重排「我的」页信息层级，见 `docs/design/profile.md`。）
- 不改任何路由、文案、接口、数据口径与交互流程；不重命名 testID。
- 不动游客首页的版式与除 `muted` 外的颜色。

## 7. 可访问性

- 正文与辅助文字 ≥4.5:1（`muted-foreground #6F6455` 已按此选值；`amber-ink #5C4210` 用于文字/链接；**禁止**用 `amber` / `amber-deep` 作小字色，`amber-deep` 只作装饰与按下态底）。
- 输入框描边 `#9E8A63`（≥3:1）、焦点环 `#A8720F`（≥3.5:1）、选中描边 `amber-line #B07A18`（≥3:1）满足非文字对比度。
- 状态不只用颜色：保留现有文字标签（已成行 / 已满员 / 还空着 N 个位 等）。
- 所有按钮/卡片/链接保持 ≥44px 可点高度与按下反馈；键盘焦点可见。

## 8. 测试与验收

**自动化**

- `apps/web`：新增主题一致性单测——（a）`GUEST_COLORS` 与 `packages/app/theme.json` 对应 token 相等（§3.4 映射）；（b）`apps/web`、`apps/desktop`、`apps/mobile` 三个 `nsh.json` 的 `theme` 路径与 `tailwind.shadow` 完全一致。
- 既有全部测试保持通过（`nsh check`、`nsh test`、worker 测试、`pnpm run build`，workspace `pnpm lint` / `typecheck` / `test`；Web 与 Mobile 的 native job 按路径运行，桌面 CI 与发布目前暂停）。
- 全仓检索确认：无残留 `bg-black`、`bg-white`、`text-primary` 作文字、`bg-destructive` 配 `text-primary-foreground`、无旧 `bg-black/40` 遮罩。

**视觉验收（Bob 回传截图 Artifact）**

- 窄窗 390 与宽窗 1280：登录页、发现（窄窗列表；宽窗列表+选中详情）、城市切换弹层、地点列表、地点详情、活动详情、发布表单与复盘、行程、消息列表、对话页、通知列表、通知详情、我的、确认弹层（危险按钮）、分享弹层、重置密码页、verify-email 页（可合并同屏截图，但上述每类至少一张）。
- 系统深色外观下 1–2 张（如发现页），确认使用当前深色主题的暖色语义、文字和控件清晰可读。
- 游客首页改动前后对比：仅辅助文字略深，版式与其余颜色不变。
- 预览验收：合并后 Bob 从 main 重部署 preview Web，我在真实 preview 上复核 bundle 与关键页面截图/实际页面，再请 Victor 体验确认；正式环境部署仍需 Victor 拍板。

## 9. 实现注意事项

- `Input` / `Dialog` / `Button` 等 `nsh/base` 组件对 `class` 的合并规则、焦点环颜色、`placeholder:` / `focus:` 类支持以 NSH 0.11.0 实测为准；如某个类不生效，用等价主题 token 或内联 `style` 达成同样视觉。
- `shadow-*` 类、`border-[1.5px]` 任意值若在宿主不生效，按 §3.2 / §4.2 的退路处理。
- 三个 `nsh.json` 都改了配置，主题在桌面 / 手机与 Web 共用的 `packages/app` 中生效；Web 与 Mobile 由 native CI 覆盖，桌面 CI 与发布目前暂停。
