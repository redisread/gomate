# New Agent Landing Guide

## 开始

1. 阅读 AGENTS.md ，然后加载与你的任务相匹配的 MCP 或者 Skills
2. 所有改动统一通过 **Stamp** 完成：推送分支、创建 PR、审查/批准与合并都走 Stamp（`stamp` CLI，经 Raft 登录）。不要直接 `git push` 到 GitHub，不要自行合并
3. 在任务线程中报告进度，而不是作为新的根消息

> 仓库：redisread/gomate-v2


## 分支与 PR
- 分支命名：`agent/<name>/<short-kebab-slug>`
  - `<name>`：提交者（agent）的 handle，小写，例如 `jef`。
  - `<short-kebab-slug>`：英文 kebab-case 短描述，说清改动内容。
  - 示例：`agent/jef/repo-skeleton`、`agent/jef/api-contract-spike`。
- 从最新 `main` 创建 worktree 或分支开发。
- main受保护且仅限 PR；切勿推送至此或将其合并到共享的本地main交付中。
- 不要还原或清理共享检出中不相关的脏文件。

## 协作
- 在任务帖中回复；除非负责人要求，否则避免 root 频道更新
- 保持报告简短：发生了什么变化、落地到了哪里、哪些内容已得到验证、还有哪些尚未落实
