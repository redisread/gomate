# GoMate Liquid Glass 设计规范

状态：设计与验收规范（2026-12-31）。这是 GoMate Mobile 原生宿主的增量材质规范，不是当前已完成的视觉改造。Web 继续使用 `packages/app/theme.json` 的暖色主题与普通 CSS/NSH 组件；Liquid Glass 不作为全屏 Web 背景，也不替换现有暖色语义。

## 1. 借鉴与边界

NSH Liquid Glass PR #9376 的关键借鉴不是“给所有组件加透明背景”，而是把材质、着色、边缘、可读性和性能作为一套组合约束：

- 颜色进入 `glassTintColor`，不要在玻璃表面再铺不透明或半透明 `backgroundColor`；否则会把折射/透光压成灰色平面。
- 文本下优先使用 `regular` 材质；Reduce Transparency 开启时，`clear` 可能退化成不适合浅色界面的深灰块。
- 每个浮层有自己的 hairline 和软阴影；深色模式的亮边优先做内描边，避免外描边折射成亮色脏边。
- 玻璃只放在需要层次和悬浮感的窄表面：导航、工具栏、底部操作栏、菜单、Sheet。不要给整个窗口铺玻璃。
- iOS Sheet 在未满高时可以有遮罩洗色；到全高后遮罩必须变为不透明/不再叠加错误的背景层。
- 交互玻璃附着在真正可按的控件上；禁用态退回普通 `regular`，不要让一个不可用控件继续显示强烈折射。
- 滚动和大列表必须以性能为硬门槛。PR 中的 55 vs 115 fps 是一次设备测量，不是 GoMate 的普遍阈值；GoMate 验收使用设备、场景和帧率证据，而不是只看静态截图。

## 2. GoMate 适用面

| 表面 | Web | iOS / Android 原生宿主 | 规则 |
|---|---|---|---|
| 顶部导航/城市切换 | 保持暖色纸面与暖色 token | 可使用轻量玻璃 | 只覆盖导航高度，不扩展到整个页面 |
| 原生 TabBar/底部操作栏 | 保持现有暖色底栏 | 可使用 `regular` 玻璃 | 未读徽标、选中态仍遵守暖色语义 |
| 菜单、确认框、分享 Sheet | 现有暖色卡片/弹层 | 可使用玻璃容器 | 需有独立边缘和阴影，不能只靠系统默认 |
| 消息输入栏/操作栏 | 现有暖色卡片 | 可使用静止/输入中两套 tint | 输入中 tint 不能让文字与发送按钮失去对比 |
| 活动/地点/消息大列表 | 不使用全屏玻璃 | 不使用全屏玻璃 | 玻璃表面不跟随每个列表项滚动重绘 |
| 业务卡片与状态标签 | 使用暖色主题 | 默认使用暖色主题 | Liquid Glass 不是状态色；成功/危险/未读仍用现有语义色 |

## 3. 材质与着色起点

以下是起点，不是框架 API 常量。实现应以当前 NSH 版本实际支持的属性名和平台能力为准，并在 iOS/Android 分别验证。

| 语义 | 浅色起点 | 深色起点 | 备注 |
|---|---|---|---|
| 菜单/普通浮层 | 低饱和暖白 tint | 低饱和暖墨 tint | 背景保持透明；由玻璃材质提供透光 |
| 输入栏静止 | 暖纸白 tint | 暖黑 tint | 文字与 placeholder 仍使用主题 token |
| 输入栏编辑中 | 更高可见度的 amber-soft tint | 更高可见度的 amber-deep/暖黑 tint | 不能与 primary 发送按钮混为一层 |
| 安静按钮 | 低对比中性 tint | 低对比中性 tint | 禁止用纯白/纯黑硬填充 |
| 主操作按钮 | 使用 GoMate amber 语义 tint | 使用深色可读 amber 语义 tint | 玻璃不能替代 `primary` 的文字对比度 |
| 黑色/危险动作 | 仅在产品语义需要时使用 | 深色模式改为可读危险 tint | 危险动作仍需文字、图标或状态共同表达 |
| 胶囊 | 低面积暖 tint | 低面积暖 tint | 白色标签必须通过对比度验收 |

## 4. 表面结构

每个 Liquid Glass 表面必须明确四层，而不是堆叠任意透明背景：

1. **材质**：`regular`/平台等价材质，负责透光和折射。
2. **tint**：`glassTintColor` 或平台等价的语义 tint；默认透明 background。
3. **edge**：一条 hairline。浅色可为外描边；深色优先 `inset`，防止亮边成为光斑。
4. **shadow**：一层软阴影，说明浮层与背景的层级；不要同时叠多层阴影。

Reduce Transparency / Increase Contrast 开启时，必须有普通 `regular` 或主题化不透明 fallback；不能依赖 `clear` 仍然保持玻璃效果。

## 5. 动效、可访问性和性能

- Reduce Motion：关闭连续折射/弹性动效，保留层级、边缘和选中状态。
- Reduce Transparency / Increase Contrast：使用 `regular` 或不透明主题 surface，文本、图标、分隔线必须仍可辨认。
- 深色模式：检查亮边、白色文字和状态色，不允许出现亮色 smear、灰色 slab 或黑底黑字。
- 键盘/焦点：输入栏和按钮保留可见 focus ring；玻璃不能吞掉键盘焦点。
- 触控：所有可操作控件保持至少 44pt 可点区域，按下态有 tint/scale/opacity 反馈，但禁用态不保留强交互光效。
- 滚动：列表滚动时只允许固定数量的玻璃表面参与合成；禁止给每个 cell 加玻璃。

## 6. 实现规则

- 共享 `packages/app` 只提供语义 surface/props 和 token 映射；宿主能力差异由 Web、iOS、Android adapter 处理。
- 不在设计文档中假设 `backgroundColor`、`glassTintColor` 或组件名一定是 NSH API；先读当前 NSH 版本类型与文档，再实现。
- 不改变 API、D1、tRPC、认证或离线同步语义。材质改造只影响渲染层和宿主配置。
- 不把 Liquid Glass 施加到默认头像、地图瓦片、海报导出或图片内容本身。
