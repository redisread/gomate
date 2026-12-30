# @gomate/api

GoMate 后端：TypeScript + Hono Worker + D1（权威存储），配合 R2（公开媒体）、KV（可陈旧公开配置）、Cron 与可替换发信 adapter。

- 入口：公开入口（原生端，只认 bearer）、内部 Web 入口（Service Binding，仅处理浏览器 Cookie）与 `scheduled` 定时任务。
- 目录：`src/http/`（路由与验证 schema）、`src/modules/`（identity / places / tags / activities / messaging / notices）、`src/cloudflare/`、`migrations/`、`tests/`。
- 契约：路由 schema 导出 `packages/api-client/contract/openapi.json`。
- 生产配置指向 Cloudflare 生产资源；本地与预览验证使用 preview/本地配置和 `--local`。

## 本地验证

- `pnpm --filter @gomate/api test`：Vitest + `@cloudflare/vitest-plugin` 在 workerd 里跑 D1 迁移、入口隔离、Better Auth / OAuth 流程与并发原子性测试（每次测试自动应用 `migrations/` 并清库）。
- `pnpm --filter @gomate/api run openapi:export` 重新导出 OpenAPI 3.1 快照；`openapi:check` 校验漂移（CI 必跑）。
- `pnpm --filter @gomate/api run build`：wrangler dry-run 打包。

## 预览部署（仅 preview 绑定，不碰生产）

预览通过独立的 `Deploy Preview` workflow 按需触发。给同仓 PR 添加 `preview` label，或手动运行 workflow 并指定 ref，获 `preview` 环境审批后串行部署预览 API 和 Web，核对提交号并在 PR 记录共享地址。新预览会覆盖共享环境中的旧预览。fork PR 只运行主 CI 校验。D1 迁移须另行授权和执行。

CI 不可用时的手动命令（回退，以及迁移/secret 维护）：

```bash
pnpm --filter @gomate/api exec wrangler d1 migrations apply gomate-v2-db-preview --remote --env preview --config wrangler.jsonc
pnpm --filter @gomate/api exec wrangler deploy --env preview --config wrangler.jsonc
pnpm --filter @gomate/api exec wrangler secret put BETTER_AUTH_SECRET --env preview --config wrangler.jsonc
```

`main` 合入后运行全量 CI，按变更范围先发布 API 再发布 Web。各自从 `0.1.0` 起自动递增 patch。手动升版、旧 tag 回退、加密备份和兼容性要求见[发布和回滚](../../docs/release.md)。

Cloudflare 凭据仅在各自的 GitHub Environment 配置。生产环境仅允许 `main`，预览需审查后放行。不要使用仓库级部署密钥。

`env.preview` 的 `APP_URL` 指向 `https://web-preview.gomate.live`（Web 预览自定义域）；preview API 自身的自定义域为 `api-preview.gomate.live`（`env.preview.routes`，原生/桌面端直连），旧 `workers.dev` 域保留回退但写操作/登录会因 Origin 校验失效。正式域 `https://gomate.live`（Web，`APP_URL`）/ `https://api.gomate.live`（API）只写在 default 配置里，由 `deploy-prod` 部署生产。Web Worker 通过 Service Binding `entrypoint: "WebEntry"` 接入，并需 `redirect: "manual"` 原样转发 `Set-Cookie`。

preview D1 主库自 2026-12-22 起使用 `gomate-v2-db-preview`（APAC 区域，`env.preview.d1_databases[0]`，database_id `0b4108b5-8dd8-4eae-8404-8a3710c45c77`）；旧 preview 数据库（database_id `da30241e-ef81-463d-9264-46847c04dc8a`）保留只读作回滚，不再由 `env.preview` 绑定。

## 响应缓存与可观测性

- `wrangler.jsonc` 顶层与 `env.preview` 均显式开启 `observability`（`enabled: true`）。Workers Cache 只开在专用入口 `PublicCache`（`exports.PublicCache.cache.enabled: true`）；混合入口 `default` 与 `WebEntry` 的 `cache.enabled: false` 作为纯网关，不承担缓存查找。
- `default` 与 `WebEntry` 只把 4 条公开只读 `GET`（下列路径，任意入口）经 loopback `ctx.exports.PublicCache.fetch(request, { cf: { cacheKey } })` 转交给 `PublicCache`；其余请求直接走原有 Hono app。
- 仅以下 `GET` 且返回 `200`、无 `Set-Cookie` 的响应下发边缘专用缓存头 `Cloudflare-CDN-Cache-Control`（只作用于 Cloudflare 边缘、不回传客户端）与服务端 `Cache-Tag`，同时给浏览器 `Cache-Control: no-store`（写完读取不到旧列表）：

| 路径 | `Cloudflare-CDN-Cache-Control` | `Cache-Tag` |
|---|---|---|
| `/v1/cities` | `public, max-age=300, stale-while-revalidate=300` | `cities` |
| `/v1/tags` | `public, max-age=300, stale-while-revalidate=300` | `tags` |
| `/v1/locations`（列表） | `public, max-age=60, stale-while-revalidate=60` | `locations` |
| `/v1/activities`（列表） | `public, max-age=30, stale-while-revalidate=30` | `activities` |

- 其余 `/v1` 响应（含 `/v1/locations/{id}`、`/v1/activities/{id}` 详情、`/v1/me*`、`/v1/auth/*`、消息会话与所有 4xx/5xx）保持 `Cache-Control: no-store`，不会进入 Workers Cache；带 `Set-Cookie` 的响应即使路径命中也会走 `no-store`。缓存键由 `PublicCache` 入口、Worker 版本、路径与查询串组成，并显式包含请求 origin（`cf.cacheKey = origin + pathname + search`）：公开列表会按请求 origin 展开媒体 URL（`avatar_url` 等），不同入口域名的响应并非逐字节相同，因此按 origin 分区缓存。需要按数据变更主动失效时可用 `Cache-Tag` 配合缓存清除，目前未启用 `cross_version_cache`，每次部署会清空旧缓存。

## 种子数据与管理员初始化

- `migrations/0002_seed_shenzhen.sql`：深圳种子（`中国 → 广东省 → 深圳市`，深圳市开放、时区 `Asia/Shanghai`、中心点 `22.5431, 114.0579`；4 个已发布地点：南头古城、深圳湾公园、大鹏所城、中心书城旧书摊（仅文字地址，无坐标）；3 个公共标签：看日落、适合初次参加、老城漫步，含 `location_tag`）。固定 ID + `INSERT OR IGNORE`，可重复执行。本地：`pnpm --filter @gomate/api exec wrangler d1 migrations apply DB --local --config wrangler.jsonc`；preview：把 `DB --local` 换成 `gomate-v2-db-preview --remote --env preview`。
- 管理员不写入迁移、不在仓库保存任何密码：先通过 Web 入口 `/v1/auth/sign-up/email` 注册账号，再晋升：

```bash
# 本地 D1
pnpm --filter @gomate/api run admin:bootstrap -- --email admin@example.com --local
# preview D1（仅 preview 绑定；生产需显式 --env production --yes-production）
pnpm --filter @gomate/api run admin:bootstrap -- --email admin@example.com --remote --env preview
```

脚本校验账号存在且 `status=active`，把 `users.role` 置为 `admin` 并回查确认；已是 admin 时幂等退出 0。若本机设置了 `CLOUDFLARE_API_TOKEN` 但权限不足，执行时加 `env -u CLOUDFLARE_API_TOKEN` 改用本机 wrangler OAuth 登录。

- 原生 OAuth 客户端 `gomate-native`（桌面/移动共用，`name`=「GoMate 客户端」、`application_type=native`、`token_endpoint_auth_method=none`、`redirect_uris=["gomate-auth://auth/callback"]`、scope `profile email offline_access`、`require_pkce=1`）由 `src/scripts/seed-oauth-client.ts` 幂等种入（`INSERT OR IGNORE`，写入后回读校验；已有不一致行时报错不覆盖）：

```bash
# 本地 D1（脚本自带测试：apps/api/tests/seed-oauth-client.test.ts）
pnpm --filter @gomate/api run oauth:seed-client -- --local
# preview D1（仅 preview 绑定；生产被脚本拒绝，需随生产上线另行确认）
pnpm --filter @gomate/api run oauth:seed-client -- --remote --env preview
```

## 认证节流（跨 isolate）

- `migrations/0003_request_throttle.sql`：D1 计数表 `request_throttle`（`bucket` 为 `action/scope/identifier` 的 SHA-256，不存原始 IP/邮箱/用户 id）。
- `src/throttle.ts`：`consumeThrottle()` 在单个 D1 batch 里原子计数并返回 `Retry-After`；策略集中在 `THROTTLE_POLICIES`：登录 5/分、注册 3/分、发送验证邮件 5/分、请求重置密码 3/分（IP + 邮箱双维度），以及 Phase 1 `ask-host` 按发送者 5/10 分钟。
- Web 入口 `/v1/auth/*` 在 `auth.handler` 之前执行节流；Better Auth 内存限流对这些路由关闭，其余路由保留全局内存兜底。部署新代码前需先对目标 D1 应用 0003 迁移。

## 会话增量同步

- `migrations/0004_conversation_updated_at.sql`：为 `conversation` 增加 `updated_at` 并回填 `MAX(created_at, 最新消息 created_at)`，建立 `(updated_at, id)` 索引；`message` 插入通过触发器推进 `updated_at`，活动成员变动与创建会话时显式推进。隐藏消息不改变 `updated_at`（保留插入时间）。
- `GET /v1/conversations` 支持 `updated_since`（ISO 8601，返回 `updated_at >= updated_since` 的会话）与响应 `synced_at`（同一分页序列各页一致）；会话 DTO 返回 `updated_at`。部署新代码前需先对目标 D1 应用 0004 迁移（不触碰生产）。
