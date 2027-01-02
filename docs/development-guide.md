# 开发指引

本文档说明 GoMate 的开发环境、首次准备、本地启动和常用检查命令。Agent 开始工作前还需要阅读 [AGENTS.md](../AGENTS.md) 和 [新 Agent 指引](new-agent-landing.md)。

## 环境要求

- Node.js 22 或更高版本
- pnpm 11，版本以根目录 `package.json` 的 `packageManager` 为准
- NSH v0.12.0，并安装 Web 组件
- 编译原生宿主或 `ext/gomate-native` 时，还需要 Rust stable 与 [huacnlee/cargo](https://github.com/huacnlee/cargo)，详见 [AGENTS.md](../AGENTS.md) 的「原生构建与 Rust 工具链」

## 首次准备

在仓库根目录执行：

```bash
pnpm install
nsh component add web
pnpm --filter @gomate/api exec wrangler d1 migrations apply DB --local --config wrangler.jsonc
pnpm --filter @gomate/web build
```

这里会安装依赖、添加 Web 组件、初始化本地 D1，并确认 Web 可以构建。

## 本地启动

在两个终端分别启动 API 和 Web：

```bash
# 终端一
pnpm --filter @gomate/api dev
```

```bash
# 终端二
pnpm --filter @gomate/web dev
```

API 的本地绑定与预览部署见 [API 说明](../apps/api/README.md)。Web 宿主与静态资源说明见 [Web 说明](../apps/web/README.md)。移动端宿主与原生能力说明见 [Mobile 说明](../apps/mobile/README.md)。

本地命令必须使用本地或预览绑定。不要对生产 D1、R2、KV 或 Worker 执行未经授权的写入或部署。

## 常用检查

已移除非部署的 PR/push CI 触发（`.github/workflows/ci.yml` 仅保留 `workflow_call` 供发布与 `nightly.yml` 复用）。提 PR 前请先在本地运行一键验证脚本并将摘要写入 PR 描述：

```bash
./scripts/verify.sh
# 涉及 Rust / 原生宿主 / apps/mobile 时加 --native
./scripts/verify.sh --native
```

脚本在 macOS 上会自动遵守 `/tmp/gomate-mac.lock` 并发锁约定（调用方已持锁时可加 `--skip-lock`），并依次执行下方根命令。每日全量兜底由 `.github/workflows/nightly.yml`（北京时间 02:00 / 18:00 UTC）执行。

根命令由 Turborepo 调度，默认排除 `apps/mobile`：

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm fmt:check
pnpm knip
pnpm openapi:check
```

需要格式化时运行：

```bash
pnpm fmt
```

移动端检查：

```bash
pnpm --filter @gomate/mobile run check
pnpm --filter @gomate/mobile test
```

Web 与 Mobile 的截图测试：

```bash
pnpm --filter @gomate/web run test:screenshots
pnpm --filter @gomate/mobile run test:screenshots
```

涉及 UI/样式/布局/动效的 PR，截图必须上传为 GitHub 原生附件并以内联 Markdown 出现在 PR 描述中：`![...](https://github.com/user-attachments/assets/...)`。人类使用 PR 编辑框 **Attach files**；Agent/CLI 创建 PR 走 Stamp 后，使用 `gh >= 2.99.0` 的 `gh pr edit <N> -R redisread/gomate --body-file <body.md> --attach '/tmp/gomate-visual-shots/before.png#Before' --attach '/tmp/gomate-visual-shots/after.png#After'` 或 `gh pr comment <N> -R redisread/gomate --attach ...`。只写 `/tmp/...`、附件路径或“已截图”无效；不得提交临时 PNG、使用浏览器自动化或第三方图床。

## 相关文档

| 文档 | 内容 |
| --- | --- |
| [API 说明](../apps/api/README.md) | API 架构、本地验证、预览与后端运维 |
| [Web 说明](../apps/web/README.md) | Web 宿主、PWA、静态资源与同源代理 |
| [Mobile 说明](../apps/mobile/README.md) | iOS / Android 宿主与平台能力 |
| [发布和回滚](release.md) | API、Web 与 Mobile 的发布、回滚和兼容性要求 |
| [技术栈与工具链](tech-stack.md) | 从当前配置实读的前端、后端、基础设施与仓库工具链 |
| [API 契约](../apps/api/README.md) | API 契约与客户端边界 |
| [架构总览](architecture/overview.md) | 领域模块与跨模块架构 |
| [设计总览](DESIGN.md) | 产品体验、导航、主题与游客首页 |

