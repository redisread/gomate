# 单 Worker 的多 worktree 本地开发

## 运行模型

从启动器打印的地址打开应用，页面和 API 使用同一端口。开发服务用本地 D1/R2；根配置中的 Worker 名称用于构建校验，并不表示正在连接生产数据。

## 初始化

每个 worktree 的 ignored secret 文件不会由 Git 复制。首次进入 checkout 时运行：

```bash
pnpm init:worktree --dev-vars-from /absolute/path/to/.dev.vars
pnpm dev:wt
```

没有现成的本地配置时，从 `.dev.vars.example` 创建 `.dev.vars`。初始化会迁移本地数据库；若要与其他工作树隔离，请先设置下节的状态目录。`dev:wt` 是前台进程，用原终端的 Ctrl+C 停止即可。

## 环境变量

初始化参数见[初始化脚本](../scripts/init-worktree.mjs)，启动参数与配置见[启动器](../scripts/start-worktree.mjs)及 [Wrangler 配置](../wrangler.jsonc)。

Astro Cloudflare adapter 与数据库脚本使用同一个 `GOMATE_LOCAL_STATE`，因此所有
worktree 默认共享本地数据。若需要隔离，为该 worktree 指定独立绝对路径。

## 重置数据

```bash
pnpm db:reset
```

该命令通过 `DB` binding 枚举并删除目标 D1 中的全部用户表，不扫描或删除共享
Miniflare 目录里的 SQLite 文件，因此不会碰同一 persist root 下的 KV/R2 或其他
D1 binding。随后重新应用完整 migration 链和 seed。执行前停止所有使用同一 D1 的 dev
进程，避免并发写入。

本地数据库从仓库 v3 baseline 和 seed 重建，不从生产同步数据。

## E2E

Workers 集成测试在 `vitest.worker.config.ts` 中关闭 Vitest 5 文件系统模块缓存。
该插件会把 warm modules 合并进单个 WebSocket 消息，
较大依赖图可能触及 32 MiB 上限。逐模块读取可避免该问题，代价是重新转换模块。
升级测试插件时结合 [上游问题 #16349](https://github.com/cloudflare/workers-sdk/issues/16349)
复核这项设置，验证完整 Workers 套件及 Linux CI。

浏览器项目和默认地址见 [Playwright 配置](../playwright.config.ts)。

本地运行前先执行 `pnpm db:reset`。CI 使用 `GOMATE_LOCAL_STATE` 指向 runner 临时目录，
因此 migration、fixture 与浏览器服务共享同一个隔离 D1，且不会访问远程 Cloudflare 资源。

覆盖其他 worktree 端口时：

```bash
E2E_BASE_URL=http://localhost:<port> \
E2E_API_URL=http://localhost:<port>/api \
E2E_ORIGIN=http://localhost:<port> \
pnpm test:e2e
```

测试真实 Google 登录时，在 ignored `.dev.vars` 中配置 `GOOGLE_CLIENT_ID` 和 `GOOGLE_CLIENT_SECRET`，并使用 Google 客户端中已登记的固定端口 5432。未配置时隐藏 Google 入口，邮箱登录仍可用。真实授权只写本地 D1；不要将 OAuth 凭据提交 Git。
