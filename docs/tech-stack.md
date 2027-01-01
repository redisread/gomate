# GoMate 技术栈

> 本文只描述当前仓库源码与配置中能确认的技术选型、职责和定位入口。版本号不在本文维护；新增或升级依赖时，以对应 `package.json`、`nsh.json`、`wrangler.jsonc`、`Cargo.toml` 和锁文件为准。

GoMate 由 NSH 驱动共享 TSX 客户端：`packages/app` 承载界面与用户流程，Web 和移动端提供宿主适配；`apps/api` 是运行在 Cloudflare Workers 上的 Hono API。客户端通过共享的 tRPC 契约和类型化客户端访问后端，Web 与移动端分别使用同源 Cookie 和原生 Bearer/refresh-token 鉴权。

## 1. 前端 / 客户端技术栈

| 区域 | 当前实现 | 关键作用 | 配置来源 |
| --- | --- | --- | --- |
| Web 宿主 | `apps/web`；NSH Web runner、Workers Static Assets、同源 `/v1` Service Binding、地图 `/map` 入口 | 把共享 TSX 应用装进浏览器/PWA；同源代理让 Cookie、CSRF 和 API 响应头保持浏览器安全边界；地图请求走同一 Worker，避免客户端暴露额外跨域入口 | `.nsh_version`、`apps/web/package.json`、`apps/web/nsh.json`、`apps/web/wrangler.jsonc` |
| iOS / Android 宿主 | `apps/mobile`；原生能力由 `ext/gomate-native` 提供 | 提供原生启动、网络桥接、Keychain/Keystore 和系统能力；共享业务界面不复制后端逻辑，移动端只通过公开 API 契约访问服务 | `.nsh_version`、`apps/mobile/nsh.json`、`ext/gomate-native/Cargo.toml` |
| 共享 UI 与流程 | `packages/app` | 集中维护五 Tab、发现、地点、活动、消息、通知、认证回跳和主题，确保 Web/iOS/Android 的产品规则一致；平台差异收敛为接口和适配层 | `packages/app/package.json`、`packages/app/src/` |
| API 契约包 | `@gomate/api-contract` | 用 tRPC router、输入/输出 schema 和 DTO 把客户端请求边界固定下来；后端输出与客户端校验共享同一份事实，减少字段漂移 | `packages/api-contract/package.json`、`packages/api-contract/src/` |
| API 客户端 | `@gomate/api-client` | 提供 tRPC 调用、Web 同源 HTTP transport、原生 Bearer transport、401 刷新和契约快照；把认证与传输细节隔离在共享业务界面之外 | `packages/api-client/package.json`、`packages/api-client/src/`、`packages/api-client/contract/` |
| Web 本地状态 / 存储 | `local-store` + NSH Web host `idb.*` | 把草稿、缓存和本地流程状态放入浏览器 IndexedDB，避免把临时状态塞进 URL 或远端数据库；统一 `open/get/put/delete/scan/batch/clear/destroy` 能力 | `packages/app/src/local-store/idb-store.ts`、`apps/web/nsh.json` |
| 原生本地状态 / 存储 | `local-store` + 原生 `LocalDb` | 为移动端提供每用户隔离的 SQLite 本地文件，支持离线缓存和稳定的本地读写；共享 store 不感知具体宿主 | `packages/app/src/local-store/native-store.ts`、`ext/gomate-native/Cargo.toml` |
| 原生安全存储 | iOS Keychain、Android Keystore-backed store | 保存 access/refresh token 等敏感凭据，避免把会话秘密放进普通 SQLite 或客户端可见文件 | `ext/gomate-native/Cargo.toml`、`ext/gomate-native/src/lib.rs` |
| 地图 | Web MapLibre GL + Worker 同源 `/map/*` 代理 | 在地点发现和活动选择中提供地图；Worker 代理瓦片、字体和资源，让浏览器只访问允许的同源入口并便于缓存/审计 | `apps/web/package.json`、`apps/web/wrangler.jsonc`、`apps/web/src/` |
| 样式 / 主题 | NSH utility class、共享 `theme.json`、宿主 `nsh.json` | 统一 GoMate 的暖纸墨视觉、品牌色、卡片阴影和原生控件主题；把视觉 token 放在共享配置，避免三端颜色漂移 | `packages/app/theme.json`、`apps/web/nsh.json`、`apps/mobile/nsh.json` |

## 2. 后端与基础设施技术栈

| 区域 | 当前实现 | 关键作用 | 配置来源 |
| --- | --- | --- | --- |
| Cloudflare Workers | Web Worker + API Worker | 将静态资源、公开 Web 入口、API、认证和定时任务分开部署；共享 Cloudflare 边缘运行时，降低部署复杂度并让 API/资源具备同一域名治理能力 | `apps/web/wrangler.jsonc`、`apps/api/wrangler.jsonc` |
| Web Worker | 静态资源、`WebEntry`、同源 `/v1` 代理和 `/map` worker-first 路由 | 处理浏览器入口、保留 Cookie/响应头、转发 API，并承接地图资源代理；浏览器不接触 API Worker 的内部对象 | `apps/web/wrangler.jsonc`、`apps/web/src/` |
| API Worker | Hono 应用、Better Auth、tRPC adapter、`scheduled` handler | 统一 Request ID、Origin/CSRF、认证、缓存、媒体 URL 和错误语义；让公开 API、WebEntry 和定时任务共享服务端领域边界 | `apps/api/src/http/app.ts`、`apps/api/src/trpc/adapter.ts`、`apps/api/src/worker.ts` |
| Worker 间调用 | HTTP Service Binding → API Worker `WebEntry` | 保留同源 Cookie、重定向和响应头，同时不把 Workers RPC 当成公开客户端协议；Web 代理与移动端公开 API 保持清晰边界 | `apps/web/wrangler.jsonc`、`apps/api/src/http/` |
| HTTP / API 框架 | Hono + tRPC fetch adapter | Hono 承接统一中间件和特殊 HTTP 路由，tRPC 承接业务 procedure 的输入/输出契约；两者组合兼顾 HTTP 兼容性与类型安全 | `apps/api/src/http/app.ts`、`apps/api/src/trpc/adapter.ts`、对应 workspace `package.json` |
| 校验与 HTTP schema | Zod + Hono Zod OpenAPI | tRPC 入口用运行时 schema 校验业务输入输出，认证和特殊 HTTP 路由保留 OpenAPI 描述；拒绝不可信客户端计算结果进入领域层 | `packages/api-contract/`、`apps/api/src/http/`、对应 `package.json` |
| 权威数据 | Cloudflare D1 + Drizzle | D1 作为用户、地点、活动、报名、消息、通知和 Better Auth 的唯一事实源；Drizzle 负责类型化查询、迁移与数据库边界 | `apps/api/wrangler.jsonc`、`apps/api/migrations/`、`apps/api/src/` |
| 对象存储 | Cloudflare R2 `MEDIA` | 保存头像和公开媒体的二进制内容，D1 只保存路径与元数据；长缓存响应降低重复下载并保护 API Worker | `apps/api/wrangler.jsonc`、`apps/api/src/modules/avatar-media.ts` |
| 响应缓存 | Workers Cache `PublicCache` entrypoint | 缓存匿名公开读，减少地点/标签/活动列表的重复数据库查询；默认入口和 WebEntry 明确关闭缓存，避免会话数据串缓存 | `apps/api/wrangler.jsonc`、`apps/api/src/worker.ts`、`apps/api/README.md` |
| KV | 当前部署没有 KV namespace/binding | 避免把旧文档中的 KV 当成现行架构；公开读缓存由 Workers Cache 负责，权威状态仍留在 D1 | `apps/api/wrangler.jsonc`、`apps/api/src/env.ts` |
| Web 鉴权 | Better Auth + D1 + 同源 HttpOnly Cookie | 浏览器登录态由服务端 Cookie 管理，Web Service Binding 代理保留 `Set-Cookie`；写请求配合 Origin 校验，降低跨站状态修改风险 | `apps/api/src/auth.ts`、`apps/api/README.md`、对应 `package.json` |
| 原生鉴权 | OAuth authorization-code / refresh-token + PKCE + opaque Bearer token | 移动端不依赖浏览器 Cookie；access token 用于 API 请求，refresh token 负责续期，PKCE 保护授权码流程，token 事实存于 D1 | `apps/api/src/auth.ts`、`apps/api/src/modules/native-auth.ts`、`apps/api/src/scripts/seed-oauth-client.ts` |
| 邮件 | Resend HTTP API adapter + 可替换 fake adapter | 把验证、重置和通知邮件从业务流程中隔离；生产使用 secret，测试可替换 fake，避免测试依赖外部邮件服务 | `apps/api/src/mail.ts`、`apps/api/src/env.ts` |
| 定时任务 | API Worker `scheduled` handler | 执行通知、清理或其他后台工作，不依赖常驻进程；任务与 API 共享同一权限和 D1 边界 | `apps/api/wrangler.jsonc`、`apps/api/src/worker.ts` |
| 预览 / 生产发布 | GitHub Actions + Wrangler + Worker smoke/rollback | 预览先 API 后 Web，生产按计划、验证、备份、部署、smoke 和恢复顺序执行；将部署风险控制在可回滚步骤内 | `.github/workflows/deploy-preview.yml`、`.github/workflows/release.yml`、`.github/workflows/deploy-worker.yml` |

## 3. 仓库工具链清单

| 类别 | 工具 | 关键作用 | 配置来源 |
| --- | --- | --- | --- |
| JavaScript runtime | Node.js | 统一脚本、构建、测试和工具链的运行环境；engine 约束防止本地与 CI 产生不可复现差异 | 根 `package.json` `engines` |
| 包管理 | pnpm | 管理 monorepo workspace、锁定依赖、按包执行脚本；避免各宿主重复维护安装流程 | 根 `package.json`、`pnpm-workspace.yaml`、lockfile |
| Monorepo 调度 | Turborepo | 按依赖图只运行受影响的 typecheck/lint/test/build/openapi/knip 任务，并复用缓存，缩短 PR 反馈时间 | 根 `package.json`、`turbo.json` |
| TypeScript | TypeScript + strict 配置 | 为共享 TSX、API schema、Worker 和原生适配提供跨包类型边界；尽早发现 DTO、平台接口和权限字段错配 | `tsconfig*.json`、各 workspace 配置 |
| JavaScript lint | ESLint | 对 API/Web/App 等 workspace 做规则检查，防止复杂共享界面和边界适配积累隐蔽错误 | 根与各 workspace `package.json`、ESLint 配置 |
| 未使用代码检查 | Knip | 清理未使用导出、文件、依赖和脚本，避免共享客户端与 API 契约长期堆积死代码 | 根 `package.json`、`knip.json`、`turbo.json` |
| 格式化 | dprint + Biome/JSON plugins | 固定代码、JSON 和配置的格式，减少跨 Agent PR 噪音，让审查集中在业务行为 | `dprint.json`、根 `package.json` |
| Git hooks | lefthook | 在提交前只格式化 staged files 并重新暂存，防止格式检查在 CI 才失败 | `lefthook.yml`、根 `package.json` |
| API 测试 | Vitest + Cloudflare Vitest plugin | 在接近 Worker/D1 的环境覆盖权限、认证、缓存、领域规则和回滚；比单纯 mock 更能发现边界问题 | `apps/api/package.json`、`apps/api/vitest.config.*` |
| 客户端 / 契约测试 | Node test runner + tsx | 直接验证 API client、契约映射、认证刷新和原生 transport，快速覆盖跨平台共享逻辑 | `packages/api-client/package.json`、`packages/api-client/` |
| Web / Mobile NSH 测试 | `nsh check`、`nsh test`、截图测试脚本 | `nsh check` 验证平台能力和 TSX 类型，`nsh test` 验证真实 NSH 组件树；截图脚本补真实宿主视觉证据 | `.nsh_version`、`apps/web/package.json`、`apps/mobile/package.json`、`.github/workflows/ci.yml` |
| Rust / 原生模块 | Cargo workspace + `huacnlee/cargo` 约定 | 编译共享原生桥接、SQLite、本地安全存储和系统能力；huacnlee/cargo 缓解多 worktree 共享构建缓存冲突 | `ext/gomate-native/Cargo.toml`、`AGENTS.md`、`.github/actions/setup-native-rust/` |
| iOS / Android 打包 | NSH package + native CI/nightly | 由宿主工具链生成 iOS/Android 产物；生产签名与真机安装不写入仓库凭据，CI 负责可复现的打包检查 | `.github/workflows/release-app.yml`、`.github/workflows/native-nightly.yml` |
| Web 构建 | NSH Web bundle + esbuild + Wrangler | 将共享界面编译为 Workers Static Assets，并生成 Worker 部署所需的静态资源清单 | `apps/web/package.json`、`.github/actions/setup-workspace/`、`apps/web/wrangler.jsonc` |
| 部署 | Wrangler + Preview/Release workflows | 读取 Worker bindings、D1/R2/Service Binding/Cron 配置并执行 dry-run、预览或生产发布 | `.github/workflows/`、`apps/*/wrangler.jsonc` |
| CI / 发布协作 | GitHub Actions + Stamp | Actions 做受影响范围检查、workspace/native 分层和发布门禁；Stamp 统一 Agent push、PR、独立审查与合并 | `.github/workflows/ci.yml`、其他 workflow、`AGENTS.md` |

## 4. 关键配置文件速查

| 文件 | 定义内容与关键作用 |
| --- | --- |
| `package.json` | Node/pnpm 入口、根脚本和 monorepo 工具；依赖升级从这里开始并同步 lockfile |
| `pnpm-workspace.yaml` | 声明 apps/packages workspace，使共享包能被客户端和 API 以 workspace 依赖消费 |
| `turbo.json` | 定义任务图、输入与缓存输出，避免只改一个包却漏跑依赖方 |
| `.nsh_version` | NSH 运行时的统一来源，确保 Web/Mobile 宿主使用同一能力基线 |
| `apps/web/package.json` / `apps/mobile/package.json` | 两个宿主的脚本、依赖和 NSH 检查/测试入口 |
| `apps/web/nsh.json` / `apps/mobile/nsh.json` | NSH app id、网络/宿主能力、本地存储能力、原生依赖、主题和阴影配置 |
| `apps/web/wrangler.jsonc` | Web Worker、静态资源目录、Service Binding、路由和地图 worker-first 规则 |
| `apps/api/wrangler.jsonc` | API Worker、D1、R2、Cron、Service Worker exports、环境和 Workers Cache |
| `packages/api-contract/package.json` | 共享 tRPC router/schema 和 Zod DTO 的依赖入口 |
| `packages/api-client/package.json` | 客户端 transport、契约快照、OpenAPI 漂移检查和客户端测试入口 |
| `ext/gomate-native/Cargo.toml` | Rust 原生桥接、SQLite、本地安全存储和 NSH core 的编译边界 |
| `dprint.json` | 统一代码格式规则和排除目录 |
| `lefthook.yml` | 提交前格式化 hook，减少 CI 格式失败 |
| `.github/workflows/ci.yml` | PR/main CI、受影响范围判断、workspace/native 分层和契约检查 |
| `.github/workflows/deploy-preview.yml` | Preview API → Web 部署、版本 smoke 和共享预览链接 |
| `.github/workflows/release.yml` / `deploy-worker.yml` | 生产发布顺序、备份、smoke、失败恢复和 Worker 部署 |
| `.github/workflows/release-app.yml` / `native-nightly.yml` | iOS/Android app 打包、native smoke、NSH/Cargo 缓存和漂移检查 |

## 5. 维护约定

- 增删或升级直接依赖时，先修改对应 workspace 的 `package.json` 并同步 lockfile；本文只描述职责和配置定位，不替代依赖清单。
- 变更 Worker 绑定、Cron、缓存入口或 NSH capability 时，以对应 `wrangler.jsonc` / `nsh.json` 为准，并同步更新本文的配置来源列。
- 业务事实、权限、名额、状态和错误语义以后端 schema/domain 为准；客户端文档不应自行推导服务端规则。
- 纯文档变更也应检查相对链接；业务代码、测试、部署配置和密钥不属于本文的替代品。
