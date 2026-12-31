# GoMate「我的」个人资料页设计说明（v2：只读资料页 + 独立编辑态 + 账号设置）

本文件描述「我的」资料页的只读结构、编辑态、账号设置和验收要求。

## 1. 决策与范围

旧页「奇怪」的根因：它是一张常驻的数据库编辑表单，却挂在「我的」这个 tab 的壳里（页眉「我的 / 个人中心」+ 大标题「我的」同义反复；「已登录 · 深圳」是侧栏状态字；邮箱未验证黄块没有任何操作，且注册时不发验证邮件、前端也从未调用现成的发送接口；整页是表单，「保存资料」在 390×844 首屏折叠线以下；退出登录红按钮与保存按钮打架；宽窗 560px 单列右侧大片留白）。

本次决定：

1. **「我的」默认是只读资料页**；右上角（宽窗为身份卡底部）明确的「编辑资料」按钮（铅笔图标 + 文字）。
2. **点「编辑资料」才进入编辑态**：手机为整屏专注编辑页（无底部导航，顶栏 取消 / 编辑资料 / 保存）；宽窗为居中弹层（取消 / 保存）。点「保存」才写库。
3. **页面结构**：身份头（头像 + 昵称 + 简介）+ 账号卡（邮箱与验证、当前城市、设置、退出登录）。去掉「我的 / 个人中心」页眉、独立「我的」标题和「已登录 · 深圳」。屏蔽与举报入口已按后续产品决定下线，历史说明见 §5。
4. **账号卡补上验证邮件入口**：接现有 `POST /v1/auth/send-verification-email`，修好「注册后从未发过验证邮件、过期页却叫用户重发」的断点。
5. **性别字段本期从界面撤掉**（`me.patch` 不再发送 `gender`，后端字段与已有数据保留）。
6. **只改前端**：`packages/app`、`apps/web` 测试、文档。不改 API、DB、URL 路由；仅 `/verify-email` 过期页文案改为指向「我的」。
7. 宽窗两栏（左 264px 身份卡 + 右账号卡，内容 max-w 820）；390×844 真机高度首屏完整放下，无折叠问题；另验 390×660。

## 2. 只读资料页

### 2.1 窄窗（<900px，单列，gap 16）

- 外壳：现有窄窗顶栏（BrandMark + GoMate）与底部导航不变；`/me` 内容 `p-5`。
- **身份卡**（`bg-card border border-border rounded-(--radius-card) shadow-card p-4`，纵向 gap 12）：
  - 顶行：`UserAvatar` 56px（`h-14 w-14`，`tone="self"`）+ 昵称（20px / 800 / tracking-tight，作为页面 H1：`role="header" accessibilityLevel={1}`，`testID="me-nickname"`，`flex-1 min-w-0`，长昵称换行）+ 「编辑资料」按钮（`testID="me-edit-profile"`，铅笔图标 14px + 文字，次按钮胶囊 `min-h-11 px-3.5 border-[1.5px] border-border bg-card text-sm font-semibold text-(--ink-2)`）。
  - 简介只读：14px / line-height 1.55 / `text-muted-foreground`（`testID="me-bio"`）；为空时显示邀请文案「写一句简介，让同行的人更快认识你」。
- **账号卡**：见 §4、§5。
- 不再渲染：eyebrow「我的 / 个人中心」、H1「我的」、`me-status`「已登录 · 深圳」、旧的 `me-unverified` 黄块、常驻 `profile-form`、底部 `signOutNote` 脚注。

### 2.2 宽窗（≥900px，两栏）

- 外壳：顶栏「我的」（`pageTitle()` 不变）、侧栏与侧栏账户区（头像 + 昵称 + `account-status`「已登录 · 城市」）全部保持不动。
- 内容：`max-w-[820px] mx-auto`，两栏 gap 20：左 264px 身份卡（`p-5`，头像 72px、昵称 22px / 800、简介、「编辑资料」整宽次按钮 `min-h-[46px]`）；右 `flex-1` 账号卡。
- `/me` 的 `pageContent` 由旧 `max-w-[560px]` 改为宽窗时的 `max-w-[820px]` 两栏容器；窄窗仍单列。

## 3. 编辑态

### 3.1 入口与形态

- 只从「编辑资料」按钮进入；进入时把 `me().nickname ?? ""` 与 `me().bio ?? ""` 复制到草稿信号（不改 `me`、不写库），并记录进入时的快照。
- **手机（narrow）**：整屏编辑页替换窄窗外壳（隐藏顶栏品牌、底部导航；不新增 URL 路由，用 App 内状态信号）。
  - 顶栏 sticky 高 56：`bg-(--bg-soft)`、底边 `border-border`；左「取消」（文字按钮 `min-h-11 px-2.5`，`text-(--ink-2)`）、居中标题「编辑资料」（16px / 700）、右「保存」胶囊（`min-h-9 px-4 text-sm font-bold`，可点：`bg-primary text-primary-foreground shadow-amber`；置灰：`bg-[#EFE4CC] text-[#A3957D]` 无阴影，`accessibilityState={{ disabled }}`）。
  - 内容 `p-5` gap 3：表单卡（`p-4`，字段纵向 gap 4）：
    - 昵称：label 行「昵称」+ 右侧计数 `N/30`（12px muted）；`Input` `testID="profile-nickname"`，高 46px，`rounded-(--radius-field) border-[1.5px] border-(--input)`，placeholder「1–30 字」。
    - 简介：label 行「简介」+ 右侧计数 `N/200`；多行 `Input` `testID="profile-bio"`，高 104px，placeholder「比如：周末爱逛老城区，喜欢拍照和速写」。
  - 卡下说明（12px muted）：「昵称会显示在你的行程和消息里；简介会显示在这个页面。」
- **宽窗**：居中弹层（复用 `Dialog`，`testID="profile-edit-dialog"`，`role="dialog"`，`max-w-[440px] rounded-(--radius-panel) bg-card shadow-panel p-6`，`backdropClass="bg-(--overlay)"`）：标题行「编辑资料」（18px / 800）+ 关闭 X（44px 触达，`testID="profile-edit-close"`）；同两字段；底部右对齐「取消」（次按钮胶囊 `min-h-11 px-5`）与「保存」（主按钮胶囊 `min-h-11 px-6`，同样按 dirty 置灰；`accessibilityState.disabled`）。按钮文案统一「保存」，不再用「保存资料」。
- testID：`profile-edit-page`（手机编辑页容器）/ `profile-edit-dialog`（宽窗弹层）；`profile-edit-cancel`、`profile-edit-save` 两种形态共用；`profile-nickname`、`profile-bio` 沿用；新增 `profile-nickname-count`、`profile-bio-count`。

### 3.2 dirty 与按钮可用性

- `dirty = 草稿昵称 !== 初始昵称 || 草稿简介 !== 初始简介`（按原始字符串比较，不 trim；保存时沿用现有逻辑：昵称 `trim()` 后校验 1–30，简介 `trim()` 后为空则发 `null`、否则发原始值，≤200）。
- 未改动：保存置灰不可点（`accessibilityState.disabled` + 样式）；`dirty` 才亮起。保存中：显示「保存中…」并禁用，防连点。

### 3.3 取消 / 关闭

- 无改动：直接退出编辑态回只读页，不发请求。
- 有改动：先弹确认（复用现有 `confirmDialog`，新增 kind `discard_profile`）：标题「放弃修改？」，正文「你修改的昵称或简介还没有保存。」，主按钮「放弃修改」（危险描边样式，与 leave/cancel/remove/signout 一致），次按钮「继续编辑」。确认后丢弃草稿退出；点「继续编辑」留在编辑态。
- 宽窗：点 X、点遮罩、按 Esc 触发 `onOpenChange(false)` 时同样走 dirty 判断。

### 3.4 保存与反馈

- 请求：`patchMe({ nickname, bio })`——**不再发送 `gender`**（见 §8）。
- 成功：`applyMe(updated)` 刷新 `me` 与 `session` 昵称 → 关闭编辑态回到只读页 → 底部短暂 toast「资料已保存」（`testID="profile-notice"`，深色胶囊 `#2B241A` 底 + 奶油字 + 琥珀对勾，位于底部导航上方，2.5 秒后自动消失；不要旧的常驻绿色块）。
- 失败：留在编辑态、保留已输入草稿、在表单卡内显示错误（`testID="profile-error"`，砖红 `text-destructive`）。校验与文案沿用：昵称不能为空 / 昵称不能超过 30 字 / 简介不能超过 200 字；后端错误码走现有 `errorMessage(code)`；网络异常「网络异常，请稍后重试」；401 走现有登出分支。

## 4. 账号卡与邮箱验证

账号卡：`bg-card border border-border rounded-(--radius-card) shadow-card`，内部分隔线 `border-(--line-2)`；各行为 14px × 16px 内边距、最小高 52px。

### 4.1 邮箱块

- 顶行：左列小标签「邮箱」（12px muted）+ 邮箱地址（15px，`testID="me-email"`，允许换行）；右侧状态胶囊（`testID="me-email-status"`，12px / 600 / 行高 20px / `rounded-(--radius-chip)`）：
  - 未验证：`bg-(--amber-soft) text-(--amber-ink) border border-(--amber-border)`，文字「未验证」。
  - 已验证：`bg-(--green-soft) text-(--green)`，文字「已验证」；不显示说明与按钮。
- 未验证时说明（13px muted，`testID="me-email-note"`）：「验证邮箱后，活动成行或取消的通知邮件才能送达。」
- 行内链接按钮（`testID="me-send-verification"`，`min-h-11`，文字下划线 `text-(--amber-ink)` 14px / 600，不用琥珀底色作小字）：
  - 首次（本页尚未成功发送过）：「发送验证邮件」；成功发送过一次后：「重新发送验证邮件」。
  - 接现有 `POST /v1/auth/send-verification-email`，body `{ email }`（`api.ts` 新增 `sendVerificationEmail(email)`；5 次/分钟限流）。
  - 发送中：链接置灰不可点（防连点）；成功后进入 60 秒冷却：链接禁用，文案「N 秒后可重新发送」（N 从 60 递减到 1；冷却只在当前页面会话内有效，重进页面可重置，不做持久化）。
  - 成功：说明文案（`me-email-note`）换成「已发送，请查收邮箱；没收到可以看看垃圾邮件」。
  - 429（`ApiError.code === "rate_limited"`）：`me-email-note` 显示「发送太频繁，请稍后再试」，链接仍可再点（冷却未启动）。
  - 其他失败（网络/其它）：`me-email-note` 显示「没发出去，请检查网络后重试」。
- 未验证状态与按钮始终只在 `profile.email_verified === false` 时出现；`meLoading` / `meError` 状态沿用现有加载与重试块。

## 5. 设置行

- **当前城市**（`testID="me-city-row"`）：左「当前城市」，右值 `城市名 ▾`（`testID="me-city-value"`），点击 `openCityDialog()` 打开现有城市弹层。
  - 现状：`/me` 上 `currentCityId()` 只返回 `cities()[0]`，且 `applyCity()` 在非 discover/places 路由会跳去发现。
  - 本次补充设备本地的城市偏好：新增 `cityPreference` 信号（启动时从 `localStorage` 键 `gm:city-id` 读取，`try/catch` 保护，原生/无存储环境退化为内存信号）；`currentCityId()` 顺序：游客 `/discover` → `guestCityFromRoute()`；`discover`/`places` 路由 `cityId` → 偏好 → `cities()[0]`。`applyCity()` 总是记住所选城市；在 discover/places 保持现有跳转，在 `/me`（及其它页）只关闭弹层、留在原地，行值随之更新。登出不清除偏好（与「所选城市仍保存在本设备」一致）；游客路径不受影响。
- **设置**（`testID="me-settings-row"`）：账号卡提供「设置」入口，右侧显示 `›`，点击 `navigate({ name: "appearance" })` 进入现有外观设置页。该行沿用账号卡的可点击行高度、分隔线与焦点/按下反馈。
- 屏蔽与举报 UI 已于 2026-12-20 按产品决定下线。接口仍保留，已有屏蔽关系在私聊里显示「无法发送消息」并保留「解除屏蔽」入口，旧 `/messages/blocks` 深链落到消息列表。
- **退出登录**（`testID="sign-out"`，沿用）：红字行 `text-destructive` 15px / 600 + `›`，点击弹出既有确认弹层（`confirm-dialog`）。确认弹层正文 `signOutBody` 改为「退出后需重新登录才能查看行程与消息。所选城市仍保存在本设备。」；页面底部旧脚注 `signOutNote` 删除。

## 6. 文案表（`packages/app/src/core/messages.ts` → `ME_COPY`）

| key | 旧值 | 新值 / 处理 |
|---|---|---|
| `eyebrow` | 我的 / 个人中心 | 删除 |
| `title` | 我的 | 保留（宽窗顶栏 `pageTitle()` 用） |
| `editTitle` | 个人资料 | 删除（不再有卡内小标题） |
| `editEntry` | — | 新增「编辑资料」 |
| `editPageTitle` | — | 新增「编辑资料」 |
| `nicknameLabel` | 昵称 | 保留 |
| `nicknamePlaceholder` | 1–30 字 | 保留 |
| `bioLabel` | 简介 | 保留 |
| `bioPlaceholder` | 介绍一下自己（200 字以内） | 改为「比如：周末爱逛老城区，喜欢拍照和速写」 |
| `bioEmptyHint` | — | 新增「写一句简介，让同行的人更快认识你」 |
| `formNote` | — | 新增「昵称会显示在你的行程和消息里；简介会显示在这个页面。」 |
| `cancel` | — | 新增「取消」 |
| `save` | 保存资料 | 「保存」 |
| `saving` | 保存中… | 保留 |
| `saved` | 资料已保存 | 保留（改为短暂 toast） |
| `discardTitle` / `discardBody` / `discardConfirm` / `discardCancel` | — | 新增「放弃修改？」/「你修改的昵称或简介还没有保存。」/「放弃修改」/「继续编辑」 |
| `genderLabel` / `genderNone` / `genderMale` / `genderFemale` / `genderOther` | … | 删除（界面撤掉；后端字段保留） |
| `emailLabel` | — | 新增「邮箱」 |
| `unverified` / `verified` | — | 新增「未验证」/「已验证」 |
| `unverifiedTitle` / `unverifiedBody` | 邮箱还没验证 / 验证后才能收到成行与取消邮件 | 删除；改由 `unverifiedNote` 承担 |
| `unverifiedNote` | — | 新增「验证邮箱后，活动成行或取消的通知邮件才能送达。」 |
| `sendVerification` / `resendVerification` | — | 新增「发送验证邮件」/「重新发送验证邮件」 |
| `verificationSent` | — | 新增「已发送，请查收邮箱；没收到可以看看垃圾邮件」 |
| `verificationCooldown` | — | 新增模板「{seconds} 秒后可重新发送」 |
| `verificationRateLimited` | — | 新增「发送太频繁，请稍后再试」 |
| `verificationFailed` | — | 新增「没发出去，请检查网络后重试」 |
| `cityLabel` | — | 新增「当前城市」 |
| `signOut` | 退出登录 | 保留（红字行） |
| `signOutNote` | 退出后需重新登录才能查看行程与消息 | 删除 |
| `signOutBody` | 停止接收当前账号的私有消息和通知。所选城市仍保存在本设备。 | 「退出后需重新登录才能查看行程与消息。所选城市仍保存在本设备。」 |
| `signOutTitle` / `signOutConfirm` / `signOutCancel` / `signOutFailed` | 不变 | 保留 |
| `PHASE2_COPY.verifyExpiredBody` | 请回到 GoMate 重新发送验证邮件。 | 「请回到 GoMate，在「我的」里重新发送验证邮件。」（`verify-reobtain` 按钮行为不变） |

校验/错误文案沿用现有硬编码与 `errorMessage(code)`。

## 7. 视觉 token

沿用 `docs/design/warm-theme.md` 与 `packages/app/theme.json`：卡片 `bg-card border border-border rounded-(--radius-card) shadow-card`；次按钮胶囊 `border-[1.5px] border-border bg-card text-(--ink-2)`；主按钮琥珀胶囊 `bg-primary text-primary-foreground shadow-amber`；分隔线 `border-(--line-2)`；未验证胶囊 `amber-soft / amber-ink / amber-border`；已验证与成功 `green-soft / green`；危险文字 `text-destructive`；链接与强调小字 `text-(--amber-ink)`（**不用** `text-primary` 作小字）；toast 底色 `#2B241A` + 奶油字。所有可点元素 ≥44px 触达与按下反馈；焦点可见。

## 8. 不改动与接口确认

- `me.patch`：后端 `apps/api/src/modules/identity.ts` 对 `gender === undefined` 保留原值；前端不再发送 `gender`，已有性别数据不会被清空。业务协议为 tRPC；OpenAPI 仅保留 HTTP 认证/媒体端点，DB 不改。
- `POST /v1/auth/send-verification-email`：body `{ email }`，200 `{ status: true }`；5 次/分钟 D1 限流，超限 429 + `code: "rate_limited"`；已注册未验证用户收到 `verify_email` 邮件（链接 `/verify-email?token=…`，1 小时过期）。签名/注册流程不改（`sendOnSignUp: false` 保持）。
- URL 路由：不新增、不改；编辑态与城市偏好都是 App 内状态。旧 `/messages/blocks` 深链按现行路由回到消息列表。
- 宽窗侧栏账户区（`account-profile`、`account-nickname`、`account-status`）、窄窗顶栏与底部导航、其它页面的 `ME_COPY.title` 引用不变。

## 9. 测试与验收

**自动化（`apps/web` 为主）**

- 只读页：无「我的 / 个人中心」、无 `me-status`；身份头显示昵称（H1）、简介/空简介邀请文案、「编辑资料」按钮；已验证时不显示说明与发送按钮。
- 编辑态（窄窗 390 / 宽窗 1280 各覆盖）：进入后保存禁用（`accessibilityState.disabled`）；修改昵称/简介后计数与「保存」可用性更新；保存成功回只读 + `profile-notice`「资料已保存」，并断言 `me.patch` 请求体只含 `{ nickname, bio }`（不含 `gender`）；保存失败留在编辑态且保留输入；取消无改动直接退；有改动取消/关弹层先弹「放弃修改？」（放弃 / 继续编辑）；空昵称、超长昵称、超长简介校验；保存中防连点。
- 账号卡：未验证胶囊 + 说明 +「发送验证邮件」；发送成功 → `verificationSent` +「重新发送验证邮件」+ 60 秒冷却（不可点、倒计时）；发送中不可重复点；429 与网络失败文案；再次进入页面冷却重置；已验证胶囊无按钮。
- 设置行：`me-city-row` 打开 `city-dialog`，在 `/me` 选另一城市确认后留在 `/me` 且 `me-city-value` 更新，随后去 `/discover` 默认使用该城市（mock 两个城市）；`me-settings-row` 打开外观设置并能切换当前主题/明暗偏好；`sign-out` 弹确认层含新正文，确认后登出；页面不含旧 `signOutNote`。旧屏蔽/举报 UI 不存在，`/messages/blocks` 深链回到消息列表。
- `/verify-email` 过期页显示新文案。
- 其余既有测试保持通过：`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm fmt:check`、`pnpm knip`。

**视觉验收（Bob 回传截图，Steve 在 preview 复核）**

- 390×844 真机高度：只读（未验证）、只读（已验证）、编辑页刚进入（保存置灰）、改动后（保存亮起、计数变化）、保存后 toast、放弃确认弹层、邮箱发送成功 + 冷却、发送失败或 429；无横向滚动、无元素遮挡。
- 390×660 首屏：只读页与编辑页，确认顶栏「保存」与关键操作可见。
- 1280×900：只读两栏、编辑弹层（含未改动置灰与改动后两态至少其一）、已验证态。
- 真实 preview 用真实账号：发送验证邮件 → 收到邮件 → 点击链接 → 已验证胶囊；`pnpm run build`、`nsh check` 通过；合并后 Bob 重部署 preview Web，Steve 复核 bundle 与关键页面后再请 Victor 体验。

## 10. 范围外（本期不做）

改邮箱/密码、注销账号、隐私条款、性别字段的任何后端改动、验证邮件冷却的跨页面持久化。头像上传/更换已在后续版本实现，详见 `docs/design/default-avatar.md` 与当前 `MeScreen`。深色模式已由外观偏好支持。系统浏览器返回键在编辑态的拦截（Web 端依赖宿主 history，不在本期）仍列为后续增强；当前编辑态用页内「取消」/关闭退出。
