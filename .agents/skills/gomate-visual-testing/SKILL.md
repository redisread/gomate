---
name: gomate-visual-testing
description: GoMate 跨端视觉测试闭环：从设计范围、headless 结构断言、真实 Web/NSH 模拟器截图、像素/布局审查到可复现证据与回归矩阵。适用于 Web 或原生宿主的视觉/交互改动；不替代业务、认证、API、离线和无障碍测试。
---

# GoMate 视觉测试闭环

把一次视觉改动当成可审查的证据链，而不是“截一张图看起来没问题”：

```text
设计范围 → 可测试验收项 → headless 行为门 → 真实宿主截图
→ 对比/人工审查 → 可访问性与性能 → 证据归档 → 回归矩阵
```

本 Skill 只新增流程和命令模板，不改变应用代码、测试、CI、主题 token 或部署配置。先确认当前 checkout 的宿主目录与工具版本；不要从历史文档推断当前实现。

## 提 PR 硬门禁（Hard Gate — UI PR 不可合并）

- **受控 UI 路径**：凡改动 `packages/app/src/{screens,motion,guest-home,appearance,poster}` 或其他 Web/原生 UI、样式、布局、动效、主题、Safe Area、TabBar、Sheet、交互状态文件的 PR，均触发本硬门禁。
- **必需截图证据**：提审前必须完成真实 Chrome **浅色 + 深色**截图（受影响时包含手机视口；涉及既有界面改动时附**改前/改后对比图**），并内联可直接渲染的 GitHub 原生附件图片：`![...](https://github.com/user-attachments/assets/...)`。
- **禁止行为**：只写 `/tmp/...`、本机路径、文件名或“已截图”文字均无效；**未挂图禁止分配审查，审查方发现缺图直接退回，禁止批准/合并**。不得把临时 PNG 提交到仓库，不得使用浏览器自动化上传，不得使用 Gist 或其他第三方图床。
- **上传方式与对比排版**：人类可在 GitHub PR 编辑框使用 **Attach files**；Agent/CLI 创建 PR 仍走 Stamp，随后要求 `gh >= 2.99.0`，先用 `gh pr edit <N> -R redisread/gomate --body-file <body.md> --attach '/tmp/gomate-visual-shots/before.png#Before' --attach '/tmp/gomate-visual-shots/after.png#After'`（或 `gh pr comment <N> -R redisread/gomate --attach ...`）上传附件并核对生成 `https://github.com/user-attachments/assets/...` URL，再将改前/改后截图整理为 **Markdown 左右对比表格**（便于人工直接并排审阅）：

```markdown
| 场景 | 改前（Before） | 改后（After） |
| --- | --- | --- |
| 手机 `390×844` 浅色 | ![Before](https://github.com/user-attachments/assets/...) | ![After](https://github.com/user-attachments/assets/...) |
| 手机 `390×844` 深色 | ![Before](https://github.com/user-attachments/assets/...) | ![After](https://github.com/user-attachments/assets/...) |
| 桌面 `1280×800` 浅色 | ![Before](https://github.com/user-attachments/assets/...) | ![After](https://github.com/user-attachments/assets/...) |
| 桌面 `1280×800` 深色 | ![Before](https://github.com/user-attachments/assets/...) | ![After](https://github.com/user-attachments/assets/...) |
```
- 若缺少模拟器、设备或其他环境，只能在“尚未验证”中明确说明；已执行的截图仍必须上传并内联，不能用本地路径替代。

## 1. 先判定测试层

| 问题 | headless / Web 结构测试 | 真实 Web 浏览器/NSH 模拟器 |
|---|---|---|
| 文案、testID、路由、业务状态、错误态 | 必须覆盖 | 可选截图证据 |
| CSS/布局 token、响应式断点、文本换行 | 结构断言 + Web 截图 | 必须覆盖受影响尺寸 |
| Safe Area、系统字体、软键盘、原生 TabBar、系统 Sheet | 不足 | 必须覆盖真实原生宿主 |
| 深色/浅色、Reduce Motion/Transparency | 语义/状态断言 | 必须覆盖宿主绘制变化 |
| API、认证、401 refresh、离线/outbox | 专用单元/集成测试 | 不用截图代替 |
| 真实账号、preview/production D1、邮件、推送 | 发布前人工验收 | 不进默认视觉闭环 |

原则：不要为了截图复制一套业务逻辑；同一 fixture/状态尽量同时服务 headless 断言与真实截图。

## 2. 建立验收矩阵

每个改动先写一张小矩阵，保存到任务/PR 描述（不要默认提交成批 PNG）：

| surface | 状态 | 视口/设备 | 必须看什么 | 证据 |
|---|---|---|---|---|
| 页面/组件 | loading/empty/error/success | 390、1280 或受影响断点 | 层级、间距、换行、按钮可见 | headless + 截图 |
| 主题 | light/dark | 同上 | token、对比度、无脏色/闪烁 | 截图 + 对比度 |
| 交互 | idle/pressed/disabled/focus | 真实输入设备 | 44px/44pt 操作区、焦点、键盘 | 结构 + 录屏/截图 |
| 原生 | safe area/sheet/keyboard | iOS/Android 目标设备 | 系统绘制、边界、返回 | 模拟器证据 |
| 性能 | list scroll/open/transition | 目标刷新率 | 是否有明显掉帧、合成过重 | 录屏/测量 |

把每项标为 `P0`（不可读/不可操作/阻断流程）、`P1`（明显视觉或交互回归）或 `P2`（可调的光泽/间距建议）。

## 3. Headless 门：先测事实

先执行仓库现有的 check/typecheck 和受影响测试。优先使用当前 package scripts，不猜命令：

```sh
pnpm fmt:check
pnpm typecheck
pnpm lint
pnpm test
```

若当前 main 有 Web/NHS 分包脚本，按 `package.json` 的实际名称运行对应检查；如果宿主已从仓库删除，不要继续引用旧宿主路径。

Headless 必须断言：

- 关键文本、role、testID、按钮 disabled/focus、错误与空态；
- 路由/深链/back stack 和返回来源；
- 主题状态切换的语义 token/类名；
- loading 到 success/error 的状态转换；
- API/认证/离线语义由专用测试负责，视觉测试只验证呈现结果。

不要用 snapshot 数量代替断言质量；不要删弱已有断言来让视觉测试通过。

## 4. Web 真实截图

### 4.1 准备

- 使用隔离的本地 Worker/D1/R2 与合成账号；禁止真实生产数据和令牌进入截图。
- 固定 viewport、device scale factor、语言、时区、系统外观和 reduced-motion 设置。
- 等待页面 ready、图片 `naturalWidth`、字体/动画稳定；不要用任意长 sleep 掩盖 race。
- 截图只放任务附件或 PR evidence；仓库只保留少量必要 golden，并写清保留理由。
- 已执行的截图必须上传为 GitHub 原生附件，并以内联 `![...](https://github.com/user-attachments/assets/...)` 形式出现在 PR 描述/评论；仅记录本地路径视为无证据。

### 4.2 截图序列

每个场景按固定命名：

```text
01-light-idle.png
02-light-open.png
03-light-error.png
04-dark-idle.png
05-narrow-keyboard.png
```

每个截图都要能回答：

1. 改动前后哪个视觉事实改变了？
2. 这是否符合设计矩阵？
3. 文字是否换行/截断，控件是否仍可点？
4. 是否有控制台错误、网络失败或未等待资源？

### 4.3 对比

优先使用仓库已有 screenshot test/工具。若无专用 diff 工具：

- 同 viewport、同 DPR、同状态截图；
- 先看 overlay/闪烁对比，再看差异区域；
- 允许文字抗锯齿、时间/随机 ID 等已声明噪声；
- 不允许忽略布局、颜色、可读性或遮挡差异；
- 将差异归类为 `expected`、`regression`、`environmental`，不能用阈值吞掉未知差异。

## 5. 原生/NSH 模拟器截图

仅当改动涉及系统绘制时使用真实目标；先检查当前 NSH 版本（例如 `.nsh_version`、宿主 lock 或实际 `nsh --version`），不要硬编码旧版本。

### 5.1 共享机器安全

```sh
mkdir /tmp/gomate-mac.lock && printf 'Jef visual skill\n' > /tmp/gomate-mac.lock/owner
# 完成后无论成功失败都 rm -rf /tmp/gomate-mac.lock
```

拿不到锁就等待或看 CI，不删除别人的锁，不同时占同一模拟器/构建缓存。原生编译遵守仓库 AGENTS 的 cargo/Nsh 规则。

### 5.2 双模式测试

同一个测试同时支持 headless 和真实 target：

- headless：结构/行为断言照跑，截图调用可短路；
- 模拟器：真实宿主、真实 safe area/键盘/系统 sheet，保存 PNG；
- fixture 使用固定数据，不连 preview/production、不写 D1、不依赖真实账号；
- 不把 `modules`、`url`、`host.handlers` 等真实 target 不支持的 headless 注入项带到模拟器；以当前 NSH 文档和既有 GoMate simulator Skill 为准；
- `app.screenshot()` 是否包含状态栏/键盘由宿主决定；若不包含，另用平台截图命令记录全屏证据，并在报告中区分两者。

建议截图场景：访客/登录、主导航、目标页面、打开的 Sheet/Dialog、键盘输入、深色模式、错误/空态。每张图对应一个矩阵条目。

### 5.3 真实平台不做什么

不在自动视觉闭环中：真实 preview/production 账号、生产 D1/R2 写入、真实邮件/推送、商店包签名、真机相机权限。它们属于发布前人工验收，另建证据链。

## 6. Liquid Glass / 材质类改动

如果改动涉及玻璃/材质，额外检查：

- 颜色进入 tint，而不是用半透明 background 压平材质；
- `regular` 或平台 fallback 在 Reduce Transparency/Increase Contrast 下可读；
- 每个表面只有一条 hairline 与一层软阴影；深色模式防止亮边 smear；
- 不给整个窗口或每个列表 cell 加材质；
- interactive surface 附着于 pressable，disabled 回普通材质；
- Sheet 半高/全高、键盘、滚动和深色模式分别留证；
- 性能用目标设备/刷新率/场景记录，不把另一应用的 fps 当 GoMate 硬阈值。

详见 GoMate 的 Liquid Glass 设计规范与验收矩阵（若当前 main 已包含）。

## 7. 可访问性与性能门

每个视觉 PR 复核：

- 正文/辅助文字对比度与非文字边界；
- 颜色不是唯一状态提示；
- 键盘焦点、VoiceOver/TalkBack label、触控区域 ≥44px/44pt；
- Reduce Motion、Reduce Transparency、系统字体放大；
- 长列表滚动、打开/关闭动画、键盘出现/消失无明显掉帧或遮挡；
- 图片加载失败有可读 fallback，不能因截图 fixture 省略失败态。

## 8. Evidence 报告模板

在任务/PR 中报告：

```markdown
### Visual loop
- Scope: <页面/组件/状态/平台>
- Code commit: <sha>
- Design matrix: <链接或小表格>
- Headless: <命令> — <结果>
- Web screenshots: <viewport/DPR/主题/路径> — `![...](https://github.com/user-attachments/assets/...)` 或未执行原因
- Native screenshots: <target/device/OS> — `![...](https://github.com/user-attachments/assets/...)` 或未执行原因
- Accessibility: <contrast/focus/reduced-motion/labels>
- Performance: <scroll/transition evidence; measurement or limitation>
- Diff verdict: expected / regression / environmental
- Known limits: <真实设备、网络、字体、截图边界>
```

最后自检：截图是否来自当前 commit；是否混入密钥/邮箱/真实消息；是否把 headless 通过误写成真实平台通过；是否保留了足够证据让 reviewer 在没有本机环境时复核结论。
