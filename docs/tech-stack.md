# GoMate 技术栈

> **数据基线**：本文基于 `main@78793d17` 编写。版本与绑定均从仓库当前配置读取；未在配置中固定的工具不擅自推测版本。

GoMate 是一套由 NSH 驱动的共享 TSX 客户端：`packages/app` 承载共享界面与流程，Web 和移动端分别提供宿主适配；后端是 Cloudflare Workers 上的 Hono API。公开 API 以 tRPC 路由/输入输出为运行时契约，OpenAPI 快照继续用于 HTTP 文档、认证路由和漂移检查。

## 1. 前端 / 客户端技术栈

| 区域 | 当前实现 | 版本 / 关键依赖 | 配置来源 |
| --- | --- | --- | --- |
| Web 宿主 | `apps/web`；NSH Web runner、Workers Static Assets、同源 `/v1` Service Binding 代理、地图 `/map` 入口 | NSH `0.12.0`；`maplibre-gl` `6.23.1`；`esbuild` `0.28.2`；`wrangler` `4.176.0` | `.nsh_version`、`apps/web/package.json`、`apps/web/nsh.json`、`apps/web/wrangler.jsonc` |
| iOS / Android 宿主 | `apps/mobile`；原生宿主能力由 `ext/gomate-native` 提供 | NSH `0.12.0`；`nsh-extra` `0.12.0`（`share` feature）；原生模块 `gomate-native` `0.1.0` | `.nsh_version`、`apps/mobile/nsh.json`、`ext/gomate-native/Cargo.toml` |
| 共享 UI 与流程 | `packages/app`：共享 TSX 界面、导航、主题、业务流程、平台接口 | 依赖 `@gomate/api-client`；`qrcode-generator` `2.0.4` | `packages/app/package.json` |
| API 契约包 | `@gomate/api-contract`：tRPC router、输入/输出 schema、共享 DTO | `@trpc/server` `11.37.2`；`zod` `4.6.7` | `packages/api-contract/package.json` |
| API 客户端 | `@gomate/api-client`：tRPC 客户端与同源 HTTP transport；仍维护 OpenAPI 生成类型/漂移检查 | `@trpc/client` `11.37.2`；开发依赖 `openapi-typescript` `7.13.0`、`tsx` `4.23.15` | `packages/api-client/package.json` |
| Web 本地状态 / 存储 | 共享 `local-store` 通过 NSH Web host 的 `idb.*` 能力使用浏览器 IndexedDB | `idb.open/get/put/delete/scan/batch/clear/destroy` 由 `apps/web/nsh.json` 声明 | `packages/app/src/local-store/idb-store.ts`、`apps/web/nsh.json` |
| 原生本地状态 / 存储 | 共享 `local-store` 使用原生 `LocalDb`；每个用户一个 SQLite 文件 | `rusqlite` `0.44`，`bundled` feature | `packages/app/src/local-store/native-store.ts`、`ext/gomate-native/Cargo.toml` |
| 原生安全存储 | iOS Keychain；Android Keystore-backed store，用于凭据/会话等敏感数据 | iOS `security-framework` `3.7`；Android `keyring-core` `1`、`android-native-keyring-store` `2` | `ext/gomate-native/Cargo.toml`、`ext/gomate-native/src/lib.rs` |
| 地图 | Web 使用 MapLibre GL；地图瓦片、字体与资源由 Web Worker 同源 `/map/*` 代理 | `maplibre-gl` `6.23.1`；Cloudflare Web Worker `run_worker_first` 覆盖 `/map`、`/map/*` | `apps/web/package.json`、`apps/web/wrangler.jsonc` |
| 样式 / 主题 | NSH utility class / Tailwind 配置与共享主题 JSON；没有独立 `tailwindcss` 直接依赖 | `apps/*/nsh.json` 引用 `packages/app/theme.json`，并定义卡片/面板/品牌阴影 | `apps/web/nsh.json`、`apps/mobile/nsh.json`、`packages/app/theme.json` |

## 2. 后端与基础设施技术栈

| 区域 | 当前实现 | 版本 / 关键配置 | 配置来源 |
| --- | --- | --- | --- |
| Cloudflare Workers | 两个 Worker：`gomate-v2-web`（静态资源与 WebEntry）和 `gomate-v2-api`（API、认证、定时任务） | Wrangler `4.176.0`；`@cloudflare/workers-types` `5.20261217.1`；compatibility date `2026-12-19`；API 开启 `nodejs_compat` | `apps/web/package.json`、`apps/api/package.json`、两个 `wrangler.jsonc` |
| Worker 间调用 | Web Worker 通过 Service Binding 调 API Worker 的 `WebEntry` entrypoint；移动端直连 API Worker | Web binding `API` → `gomate-v2-api` / `WebEntry`；预览绑定 `gomate-v2-api-preview` | `apps/web/wrangler.jsonc` |
| HTTP / API 框架 | Hono Worker；公开入口、内部 WebEntry、`scheduled` handler；tRPC fetch adapter 挂载 `/v1/trpc/*` | `hono` `5.0.3`；`@trpc/server` `11.37.2` | `apps/api/package.json`、`apps/api/src/http/app.ts`、`apps/api/src/trpc/adapter.ts` |
| 校验与 HTTP schema | tRPC 输入输出用 Zod；认证/特殊 HTTP 路由使用 Hono Zod OpenAPI | `zod` `4.6.7`；`@hono/zod-openapi` `1.6.3` | `apps/api/package.json`、`packages/api-contract/package.json` |
| 权威数据 | Cloudflare D1（SQLite）；领域数据、Better Auth、OAuth token、节流计数和迁移均在 D1 | `drizzle-orm` `0.45.4`；生产库 `gomate-v2-db`，预览库 `gomate-v2-db-preview` | `apps/api/package.json`、`apps/api/wrangler.jsonc`、`apps/api/migrations/` |
| 对象存储 | Cloudflare R2 `MEDIA`，用于头像/公开媒体；D1 存储媒体路径与元数据 | 绑定名 `MEDIA`；缓存响应使用 `public, max-age=31536000, immutable` | `apps/api/wrangler.jsonc`、`apps/api/src/modules/avatar-media.ts` |
| 响应缓存 | 专用 `PublicCache` Worker entrypoint 通过 Workers Cache 缓存匿名公开读；`default` 与 `WebEntry` 明确关闭缓存 | `PublicCache` 开启 `cache`；公开 procedure TTL：城市/标签 300s、地点 60s、活动 30s | `apps/api/wrangler.jsonc`、`apps/api/README.md`、`apps/api/src/worker.ts` |
| KV | 当前 `apps/api/wrangler.jsonc` 没有 KV namespace/binding；不要把旧文档中的 KV 描述当作现行部署配置 | 公开缓存是 Workers Cache，不是 KV | `apps/api/wrangler.jsonc` 与 `apps/api/src/env.ts` |
| Web 鉴权 | Better Auth 基于 D1；Web 入口使用同源 Cookie session，并在 Service Binding 代理中保留 `Set-Cookie` | `better-auth` `1.7.31`；`@better-auth/oauth-provider` `1.7.31` | `apps/api/package.json`、`apps/api/src/auth.ts`、`apps/api/README.md` |
| 原生鉴权 | OAuth 2.1 authorization-code / refresh-token 流程；原生客户端使用 opaque access token、refresh token、PKCE，不依赖浏览器 Cookie | 共享客户端 `gomate-native`；`require_pkce=1`；token 表与 OAuth provider 表在 D1 | `apps/api/src/auth.ts`、`apps/api/src/modules/native-auth.ts`、`apps/api/src/scripts/seed-oauth-client.ts` |
| 邮件 | 生产通过 Resend HTTP API 发信；本地/测试可替换为 fake adapter；`RESEND_API_KEY` 为 Worker secret | Resend API adapter 在源码中实现，仓库未锁定独立 Resend SDK 版本 | `apps/api/src/mail.ts`、`apps/api/src/env.ts` |
| 定时任务 | API Worker 的 `scheduled` handler 执行定时工作 | Cron：`*/5 * * * *` | `apps/api/wrangler.jsonc` |
| 预览 / 生产 | Preview workflow 先部署 API 再部署 Web，并执行 smoke；生产 Release workflow 计划版本、CI、API/Web 顺序部署与失败恢复 | GitHub Actions；Cloudflare environment secrets；Worker version smoke / rollback | `.github/workflows/deploy-preview.yml`、`.github/workflows/release.yml`、`.github/workflows/deploy-worker.yml` |

## 3. 仓库工具链清单

| 类别 | 工具 | 版本 / 行为 | 配置来源 |
| --- | --- | --- | --- |
| JavaScript runtime | Node.js | `>=22` | 根 `package.json` `engines` |
| 包管理 | pnpm | `11.22.0` | 根 `package.json` `packageManager` |
| Monorepo 调度 | Turborepo | `2.11.17`；根命令通过 `turbo run` 调度 workspace 任务 | 根 `package.json`、`turbo.json` |
| TypeScript | TypeScript | API workspace `6.0.3`；根工具链含 `typescript-eslint` `8.48.0` | `apps/api/package.json`、根 `package.json` |
| JavaScript lint | ESLint | `9.39.1`；API/web/app 等 workspace 使用 `eslint .` | 根 `package.json`、各 workspace `package.json` |
| 未使用代码检查 | Knip | `5.88.1`；CI 以 `knip --no-config-hints` 扫描 workspace | 根 `package.json`、`turbo.json` |
| 格式化 | dprint + Biome/JSON plugins | dprint `0.60.1`；`@dprint/biome` `0.16.2`；`@dprint/json` `0.28.3`；100 列、2 空格、LF | 根 `package.json`、`dprint.json` |
| Git hooks | lefthook | `2.3.3`；pre-commit 只对 staged files 运行 dprint 并重新暂存 | 根 `package.json`、`lefthook.yml` |
| API 测试 | Vitest + Cloudflare Vitest plugin | Vitest `5.0.5`；`@cloudflare/vitest-plugin` `1.13.0`；API 测试运行于 workerd / D1 测试环境 | `apps/api/package.json`、`apps/api/vitest.config.*` |
| 客户端 / 契约测试 | Node test runner + tsx；API client tRPC 测试 | `tsx` `4.23.15`；`node --import tsx --test` | `packages/api-client/package.json` |
| Web / Mobile NSH 测试 | `nsh check`、`nsh test`，另有 Web 与 Mobile screenshot test scripts | NSH `0.12.0`；移动端宿主任务在 CI native job 执行 | `.nsh_version`、`apps/web/package.json`、`apps/mobile/package.json`、`.github/workflows/ci.yml` |
| Rust / 原生模块 | Cargo workspace + `huacnlee/cargo` 工作约定；NSH native host | Rust edition `2024`、rust-version `1.97`；`nsh-core` `0.12.0` | `ext/gomate-native/Cargo.toml`、`AGENTS.md`、`.github/actions/setup-native-rust/` |
| iOS / Android 打包 | NSH package；iOS 使用 macOS-15 runner（Xcode 由 runner 提供，仓库不单独锁定版本）；Android 使用 Java 17 与 runner 上可用 SDK/NDK（workflow 不写死 SDK 版本） | iOS target `ios`；Android target `android`；生产 Release app 明确为 unsigned iOS / debug-key Android | `.github/workflows/release-app.yml`、`.github/workflows/native-nightly.yml` |
| Web 构建 | NSH Web bundle + esbuild + Wrangler | `esbuild` `0.28.2`；`wrangler` `4.176.0` | `apps/web/package.json`、`.github/actions/setup-workspace/` |
| 部署 | Wrangler；Preview workflow 与 Release workflow | Preview：`deploy-preview.yml`；Production：`release.yml` + reusable `deploy-worker.yml` | `.github/workflows/`、`apps/*/wrangler.jsonc` |
| CI / 发布 | GitHub Actions；Stamp 负责 Agent push、PR 与审批流 | Actions 使用固定 commit SHA；CI 拆分 changes/workspace/native；Stamp 是仓库协作入口 | `.github/workflows/ci.yml`、其他 workflow、`AGENTS.md` |

## 4. 关键配置文件速查

| 文件 | 定义内容 |
| --- | --- |
| `package.json` | Node/pnpm 入口、根脚本、根级 dprint/ESLint/Turbo/lefthook/knip 版本 |
| `pnpm-workspace.yaml` | `apps/*`、`packages/*` workspace 与 pnpm 安装策略 |
| `turbo.json` | typecheck/lint/test/build/openapi/knip 的任务图、输入与缓存输出 |
| `.nsh_version` | 仓库锁定的 NSH 版本 `0.12.0` |
| `apps/web/package.json` / `apps/mobile/package.json` | 两个宿主的脚本、依赖和 NSH 检查/测试入口 |
| `apps/web/nsh.json` / `apps/mobile/nsh.json` | NSH app id、网络/宿主能力、Web IndexedDB 能力、原生依赖与主题/阴影配置 |
| `apps/web/wrangler.jsonc` | Web Worker、静态资源目录、Service Binding、路由与 `/map` worker-first 规则 |
| `apps/api/wrangler.jsonc` | API Worker、D1、R2、Cron、Service Worker exports、生产/预览环境与 Workers Cache |
| `packages/api-contract/package.json` | `@trpc/server` 与 Zod 共享契约依赖 |
| `packages/api-client/package.json` | `@trpc/client`、OpenAPI 类型生成和客户端测试入口 |
| `ext/gomate-native/Cargo.toml` | Rust edition/toolchain、NSH core、SQLite、iOS Keychain 和 Android Keystore 依赖 |
| `dprint.json` | 格式规则、插件版本和排除目录 |
| `lefthook.yml` | pre-commit hook 行为 |
| `.github/workflows/ci.yml` | PR/main CI、受影响范围判断、workspace/native 分层及格式/OpenAPI 检查 |
| `.github/workflows/deploy-preview.yml` | Preview API → Web 部署、版本 smoke 与共享预览链接 |
| `.github/workflows/release.yml` / `deploy-worker.yml` | 生产版本规划、验证、API/Web 发布顺序、备份、smoke 与恢复 |
| `.github/workflows/release-app.yml` / `native-nightly.yml` | Android/iOS app 发布包、原生 nightly smoke、NSH/Cargo 缓存与漂移检查 |

## 5. 维护约定

- 增删或升级直接依赖时，先修改对应 workspace 的 `package.json`，再同步 lockfile；不要只改本文。
- 变更 Worker 绑定、Cron、缓存入口或 NSH capability 时，必须以对应 `wrangler.jsonc` / `nsh.json` 为准，并同步更新本文的配置来源列。
- 纯文档变更也应检查相对链接；业务代码、测试、部署配置和密钥不属于本文的替代品。
