## 变更说明

<!-- 简述本次改动的目的与关键变更 -->

## 本地验证（必选）

- [ ] 已运行 `./scripts/verify.sh` 并全部通过（涉及原生/Rust/移动端时已加 `--native`）
- [ ] 已将关键验证结果摘要写入本 PR 描述

## UI 视觉门禁（改动 UI/样式/布局/动效时必选）

<!-- 受控路径：packages/app/src/{screens,motion,guest-home,appearance,poster} -->

- [ ] 无 UI/样式/布局/动效改动（若无，可跳过下方两项）
- [ ] 已拍摄真实 Chrome **浅色 + 深色**截图（含受影响的手机/桌面视口；修改既有界面时已附改前/改后对比）
- [ ] 已通过 `gh pr edit <N> --attach`（或 Attach files）将截图内联进 PR 描述，确认存在 `https://github.com/user-attachments/assets/...` 链接，并按 Markdown 左右对比表格排版

## 截图

<!-- 在此使用 Markdown 左右对比表格内联 GitHub 原生附件截图；缺图将被审查方直接退回 -->

| 场景 | 改前（Before） | 改后（After） |
| --- | --- | --- |
| 手机 `390×844` 浅色 | <!-- ![Before](https://github.com/user-attachments/assets/...) --> | <!-- ![After](https://github.com/user-attachments/assets/...) --> |
| 手机 `390×844` 深色 | <!-- ![Before](https://github.com/user-attachments/assets/...) --> | <!-- ![After](https://github.com/user-attachments/assets/...) --> |
| 桌面 `1280×800` 浅色 | <!-- ![Before](https://github.com/user-attachments/assets/...) --> | <!-- ![After](https://github.com/user-attachments/assets/...) --> |
| 桌面 `1280×800` 深色 | <!-- ![Before](https://github.com/user-attachments/assets/...) --> | <!-- ![After](https://github.com/user-attachments/assets/...) --> |
