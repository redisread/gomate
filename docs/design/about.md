# 关于我们页（`/about`）设计说明

公开静态页面的入口、内容结构、交互和主题约定。

## 1. 路由与入口

- 路由：`packages/app/src/navigation/routes.ts` 的 `Route` union 增加 `{ name: "about" }`；`parseRoute` 解析 `/about` 与 `/about/`（忽略 query/hash），`routeToPath` 输出 `/about`。其余路由与默认路由不变。
- 入口：仅宽屏（≥900px）未登录游客首页页脚「关于我们 →」（`guest-about-link`）应用内进入 `/about`；不新标签、不外链。
- 窄屏（<900px，手机浏览器 / PWA / 原生 App）首页页脚不显示「关于我们 →」入口；`/about` 本身仍做窄屏自适应，直链 / 分享链接在窄屏可正常打开并通过顶栏返回。
- 访问权限：未登录与已登录都可访问；不套登录后外壳、不套游客底栏。
- `App.tsx`：`route.name === "about"` 时沿用 `sessionReady` 启动态（`renderSessionStartup`），就绪后渲染 `AboutPage`；不渲染 `GuestHome` / 外壳。返回首页、登录、注册沿用现有 `navigate` / `onLogin` / `onRegister`；从 about 去登录 / 注册后 `next` 默认 `/`。
- 直链刷新 `/about` 可直达；浏览器前进/后退正常。页面纯展示，不发请求。

## 2. 页面结构

根节点 `testID="about-page"`：固定顶栏 + `Scroll testID="about-scroll"`（`flex: 1`，页脚在 scroll 内）+ 圣诞 `SnowDrift testID="festive-snow-drift-about"`（绝对定位页面底部，`height={26}`，同首页 `festive-snow-drift-guest`）。

### 2.1 顶栏

- 宽屏：容器最大宽 1180、左右 24，高 78。左：`BrandMark` 38 + `GoMate` 26/800 + 胶囊「关于我们」（`amberSoft` 底 / `amberInk` 字，高 28，13/700）。右：`← 返回首页` 文字按钮（16 左箭头 + 15/700 `ink2`，高 44）+ 未登录时 `登录` 文字按钮（15/700 `ink`，高 44）+ `注册` 主按钮（`amber` 底 / `amberText` 字，15/700，高 44，左右 22，主按钮阴影）。
- 窄屏：高 64，左右 16。左：`BrandMark` 32 + `GoMate` 21/800，无「关于我们」胶囊。右：`← 返回` 文字按钮（15 左箭头 + 14/700 `ink2`，高 44）+ 未登录时 `登录` 主胶囊（高 40，左右 16，14/700）。
- 已登录：不显示登录 / 注册，只留返回。品牌（圆标 + GoMate，testID `about-brand-home`）与返回按钮（`about-back-home`）都触发 `onBackHome`。顶栏无底部分隔线（与设计稿一致）。

### 2.2 Hero

- Kicker 胶囊「● 关于 GoMate」：`amberSoft` 底，高 32，左右 14，圆角 999；7px `amberDeep` 圆点 + 13/700 `amberInk` 文字。
- H1（`about-hero-title`，role header / level 1）：两行「让想去的地方，」「变成一起出发。」；第一行 `ink`，第二行 `amberDeep`。宽 56/800、行高 68、字距 -1.2；窄 34/800、行高 42、字距 -0.6；距 kicker 20（窄 14）。
- 引导段：`GoMate 是一个极简的「地点组队」平台，把值得探索的地点、明确的出发安排和合适的同行者放在一起。` 宽 18/32、最大宽 640，窄 15/27，`ink2`；距 H1 22（窄 14）。Hero 容器上 52 / 下 12（窄 28 / 6）。

### 2.3 内容段（5 段）

段间距宽 64 / 窄 44（「保持联系」段按设计稿 56 / 40）；窄屏单列堆叠，卡片间距 12；宽屏 3 列 `gap 16`，卡片容器最大宽 1180。

各段标题结构：kicker 13/800、字距 1.2、`amberInk`；H2 宽 30/800、行高 40，窄 24/33，字距 -0.5、`ink`，距 kicker 8；有导语时导语距标题 10，宽 15.5/26、窄 14/23，`ink2`，最大宽 640。

卡片通用：`card` 底、1px `line` 描边、圆角 22、内边距宽 24/24/26（上/左右/下）、窄 20/18/20，卡片阴影同现有 `SHADOW_CARD`；卡片标题 h3 宽 18/800、窄 16.5/800、字距 -0.2、`ink`，距图标/序号 14；说明文字宽 14.5/25.5、窄 14/24.5、`ink2`，距标题 8。

#### a. 一次清晰的出发（kicker `HOW IT WORKS`）

3 张编号卡，序号圆 34（`amberSoft` 底、`amberInk` 15/800）：

1. **挑个顺眼的地方** — `翻翻城里和周边的好去处；选择困难的话，直接让首页帮你抽一签。`
2. **看清安排，不猜盲盒** — `几点集合、去哪儿、还剩几个位，点开一目了然。`
3. **找对节奏，一起出门** — `看中哪场就加入；没碰上合心意的，自己攒个局也行。`

#### b. 我们为什么做 GoMate（kicker `WHY GOMATE`）

`bgSoft` 圆角块（1px `line` 描边，圆角宽 26 / 窄 22，内边距宽 30/34/32、窄 22/20/24）：

- 小标题：`让「改天去看看」，真的变成这周末`（宽 21/800、窄 18/800、字距 -0.2、`ink`）
- 正文：`刷到一张好看的照片、听朋友随口安利了一家老店，心里动了念头，却常常因为没人同行、懒得查路线而不了了之。我们想把「去哪、几点见、和谁去」摆到一页纸上，让出门变回一件轻松的小事。`（宽 15.5/29、窄 14.5/26.5、`ink2`，距标题 10）

#### c. GoMate 能帮你做什么（kicker `WHAT YOU CAN DO`）

3 张图标卡：图标底 40×40 圆角 14 方块，`amberSoft` 底 + 1px `amberBorder` 描边，线图标 20 `amberInk`（指南针 / 双人 / 清单）：

- **逛逛城里的好去处** — `看看每个地方有什么好玩的、怎么走最舒服，先种个草。`
- **加入队伍，或自己攒局** — `挑一场时间合适的加入，或者把你想去的地方发出来，等合拍的人来碰头。`
- **在群里碰个头** — `加入后进活动群和大家打个招呼，集合地点、见面方式提前在公告里对齐。`

#### d. 社区原则（kicker `COMMUNITY`）

导语：`出门图的是开心和安心。我们不硬凑局，也不搞盲盒社交——说清计划、坦诚沟通、彼此舒服，才是最好的同行。`

3 张绿色系图标卡：`card` 底 + 1px `line` 描边；图标底 `greenSoft`、边框 `green` 20% 透明度，线图标 20 `green`（眼睛 / 心 / 盾）：

- **把话说明白** — `发起人写清楚去哪、几点见、大概要走多远；想加入的人先看明白再决定，谁都不踩坑。`
- **相处留余地** — `出发前欢迎多问几句，临时去不了也直接说一声。合得来就一起走，不勉强最自在。`
- **安全放第一** — `看天出门、量力而行；天气或路况不对劲时，果断改期不硬撑。`

下方提示条（`about-warning`）：`amberSoft` 底 + 1px `amberBorder` 描边、圆角 22、内边距宽 22/24、窄 18/18，横向 flex 顶部对齐 gap 14；左侧 28×28 警示图标 22 `amberInk`：

- 标题：`安全提醒：出门前自己多留个心眼`（宽 16.5/800、窄 15.5/800、`ink`）
- 正文：`GoMate 只提供地点信息和约伴工具，不是旅行社，也不提供领队或救援服务。天气、交通和场地开放随时可能变化，出发前记得自己核实路况和风险，照顾好自己。`（宽 14.5/25.5、窄 13.5/23.5、`ink2`，距标题 6）

#### e. 保持联系（kicker `KEEP IN TOUCH`）

`amberSoft` 圆角大卡（`about-contact`，1px `amberBorder` 描边，圆角宽 28 / 窄 22，内边距宽 38/40/40、窄 24/20/22）；宽屏左文案右按钮（gap 32，垂直居中），窄屏上下：

- 标题：`一起把出发变得更简单`（h2，宽 28/800、窄 22/800、字距 -0.5、`ink`，距 kicker 8）
- 正文：`如果你有产品反馈、内容纠错、社区建议或合作想法，欢迎发送邮件，我们会尽快回复。`（宽 15.5/27、窄 14/24.5、`ink2`，最大宽宽屏 600，距标题 10）
- 邮件按钮（`about-email`）：`amber` 底 / `amberText` 字，高宽屏 52 / 窄 46，左右 24，圆角 999，mail 图标 18 + `hi@gomate.live`（宽 16/700、窄 15/700），gap 8，主按钮阴影；窄屏距正文 18、左对齐。点击调用 `openUrl("mailto:hi@gomate.live")`。

### 2.4 页脚

Web 在版权下方显示当前 HTML 携带的版本和提交号前 8 位，例如 `Web 0.1.0 · 1234abcd`（`about-web-version`，12 `muted`）。由浏览器宿主读取，无网络请求。旧页面无标记时和原生端均隐藏这一行。

顶部 1px `line` 分隔线；距上内容宽 56 / 窄 44，内边距上宽 20 / 窄 18、下宽 44 / 窄 40；横向 space-between、垂直居中。左 `© 2026 GoMate 版权所有`（`about-footer-copy`，12.5 `muted`，字距 0.2）；右文字按钮「回到顶部 ↑」（`about-back-to-top`，13/700 `amberInk` 下划线 + 14 上箭头，minHeight 44，role button）。不放首页页脚那套品牌 / 标语 / 关于我们 / 节日开关。

## 3. 交互与无障碍

- 回到顶部：`about-back-to-top` 点击把 `about-scroll` 滚回顶部（约 300ms 平滑；`prefers-reduced-motion` / `reduceMotion()` 时直接跳顶）。
- 回到顶部后的焦点：NSH `ViewRef.focus()` 目前只支持输入框 / 可点击视图，标题文本不支持 focus；保持按钮焦点，不做强制转移。
- 所有按钮 / 可点区域带 `role="button"`、`PRESSABLE`、`hoverStyle`、`activeStyle`（opacity 0.72–0.75）、`focusVisibleStyle={FOCUS_RING()}`；点击区高度 ≥44px。
- 语义：H1 为全页唯一一级标题（`about-hero-title`），段标题 h2，卡片 / 提示条标题 h3。
- 图标：全部用 `View` + `IconBar` 内联线条绘制（2px 圆头），不引入图片资源或新依赖。

## 4. 主题与圣诞皮肤

- 颜色全部来自 `guestColorsForTheme(theme, side)` palette token（`bg` / `bgSoft` / `card` / `ink` / `ink2` / `muted` / `line` / `line2` / `amber` / `amberText` / `amberDeep` / `amberSoft` / `amberBorder` / `amberInk` / `green` / `greenSoft`），不新增硬编码色值；4 套主题（warm / forest / sea / sakura）× 浅/深自动适配。绿色图标边框用 `hexToRgba(C().green, 0.2)` 由 palette 派生。
- 圣诞活动期：页面底部渲染 `SnowDrift`（`festive-snow-drift-about`，`height={26}`），页脚底部留白 40px 确保版权行与回到顶部不被雪堆遮挡；about 页不显示节日开关。品牌圆标不加圣诞帽 / 雪堆（与设计稿一致）。

## 5. 验收点

- 宽 1280 / 窄 390 × 浅/深 + 圣诞皮肤截图对照设计稿；无横向溢出、无 console 错误。
- 宽屏游客首页页脚点「关于我们 →」进入 `/about`，地址为 `/about`；about 页点「返回首页」/ 品牌回首页；点登录 / 注册进入登录页；直链 / 刷新 `/about` 正常；已登录访问 about 不显示登录 / 注册，返回后进入已登录外壳。
- 窄屏首页页脚没有「关于我们 →」；窄屏直接打开 `/about` 布局正常（顶栏只有返回 + 登录主胶囊）。
- 点邮件按钮打开 `mailto:hi@gomate.live`；点「回到顶部」滚回顶部（含 reduced-motion 分支）。
