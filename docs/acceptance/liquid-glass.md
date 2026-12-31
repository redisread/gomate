# Liquid Glass 验收矩阵

状态：设计验收矩阵（2026-12-31）。矩阵用于 GoMate Mobile 后续实现 PR；本文件本身不代表已有 Liquid Glass 已上线。Web 视觉回归必须确认仍为暖色主题，而不是把 Web 误改成原生玻璃界面。

## 1. 验收等级

- **P0 阻断**：协议/认证/导航不可用，文字不可读，Reduce Transparency/深色模式崩坏，明显滚动掉帧或整屏玻璃。
- **P1 必须修复**：材质、tint、边缘、阴影、Sheet 高度或交互态与规范不符，但不阻断主流程。
- **P2 记录优化**：光泽强度、色温、阴影半径等可调起点，不影响可读性和性能。

## 2. 跨平台矩阵

| 场景 | Web | iOS | Android | 证据 | 等级 |
|---|---|---|---|---|---|
| 登录后五 Tab / 主导航 | 暖色纸面，无全屏玻璃 | 导航 glass surface 可用 | 导航 glass surface 可用 | 390px/1280px 截图 + 真机/模拟器截图 | P0 |
| 发现、地点、活动列表滚动 | 保持现有暖色列表 | 无 cell 级玻璃；滚动不出现 smear | 无 cell 级玻璃；滚动不出现 smear | 录屏或 app.screenshot 序列 + 性能记录 | P0 |
| 城市切换/标签菜单 | 暖色卡片 | 浮层有 tint、hairline、shadow | 浮层有 tint、hairline、shadow | 浅色/深色截图 | P1 |
| 活动详情操作栏 | 暖色按钮 | 交互 glass 在 pressable 本体 | 交互 glass 在 pressable 本体 | 点击前/按下/禁用截图 | P1 |
| 消息输入栏 | 暖色 surface | 静止和输入中 tint 清晰区分 | 静止和输入中 tint 清晰区分 | 键盘打开截图 + 发送回归 | P1 |
| 分享/确认/城市 Sheet | 现有暖色 Dialog | 半高有 wash，全高 wash 消失/不叠脏层 | 同等语义，平台差异记录 | 半高/全高截图 | P1 |
| 深色模式 | 现有暖色深色主题 | 无亮边 smear、无灰 slab | 无亮边 smear、无灰 slab | 深色截图 + 对比度检查 | P0 |
| Reduce Transparency / Increase Contrast | 浏览器主题保持可读 | `regular`/不透明 fallback | `regular`/不透明 fallback | 系统设置截图/录屏 | P0 |
| Reduce Motion | 不改变页面结构 | 去掉连续玻璃动画 | 去掉连续玻璃动画 | 开关前后录屏 | P1 |
| 键盘焦点/辅助技术 | focus ring 可见 | focus ring、VoiceOver label 保留 | focus ring、TalkBack label 保留 | 自动化断言 + 截图 | P0 |
| 44pt/44px 操作区 | 保持现有尺寸 | 触控区域 ≥44pt | 触控区域 ≥44dp | layout/可访问性检查 | P0 |
| 公开 API、认证、离线同步 | 无变化 | 无变化 | 无变化 | API/同步回归全绿 | P0 |

## 3. 材质检查表

每一个新增或改造的 glass surface 都要逐项记录：

- [ ] `backgroundColor` 没有覆盖材质；颜色使用 tint/语义 token。
- [ ] 浅色和深色 tint 分开检查，不用同一个白色透明值硬套。
- [ ] 文本下使用 `regular` 或可访问 fallback，不依赖 `clear`。
- [ ] 有一条 hairline；深色模式必要时为 inset edge。
- [ ] 只有一层 soft shadow，没有重复叠加阴影。
- [ ] glass 只覆盖导航、菜单、工具栏、Sheet 等窄表面。
- [ ] 禁用控件退回普通 regular/不透明 surface；按压态附着在 pressable 本体。
- [ ] 所有颜色和文字仍通过 GoMate 暖色主题语义（primary、muted、destructive、foreground）表达。

## 4. 性能和证据要求

静态截图不能证明材质正确，也不能证明滚动性能。实现 PR 必须附：

1. 设备/OS/屏幕刷新率/构建模式；
2. 目标场景（至少发现列表、消息列表、Sheet）与操作步骤；
3. 浅色、深色、Reduce Transparency、Reduce Motion 结果；
4. 设备录屏或 `app.screenshot` 序列；
5. 性能观察（滚动是否稳定、是否出现大面积合成、是否有明显掉帧），若有测量需给原始工具和数值；
6. Web 与 Mobile 各自的回归命令和结果。

PR 不能以“截图看起来正常”替代可访问性或滚动验收；也不能把 NSH PR #9376 中其他应用的 fps 数值当成 GoMate 硬阈值。若本机无法稳定测量，记录限制并使用可重复的模拟器/设备步骤补证据。

## 5. 交付门槛

- P0 全部通过；P1 无未解释项；P2 记录后可由设计负责人决定是否继续微调。
- Liquid Glass 改造不能改变 API、认证、离线同步、导航深链和图片/海报导出行为。
- Web 继续通过现有 Web 测试；Mobile 通过 `nsh check`、完整 native test，并补充对应 iOS/Android 视觉证据。
