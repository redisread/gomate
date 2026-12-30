# tRPC Phase 1 垂直切片

状态：实现稿（2026-12-31）。本阶段建立客户端到 API Worker 的 tRPC 边界，只迁移两个只读 procedure。

## 边界

```text
NSH Web / iOS / Android
  → @gomate/api-client 的 tRPC client
    → /v1/trpc/*
      → API Worker fetch adapter
        → @gomate/api-contract router
          → transport-independent use-case
            → 现有 D1 模块
```

Web Worker 到 API Worker 仍使用 Cloudflare Service Binding。Service Binding 不经过 tRPC，因为它是 Cloudflare 内部 Worker-to-Worker 入口。

## Phase 1 procedures

- `me.get` 需要认证，返回当前用户 DTO。
- `activities.list` 支持 `cityId`、`locationId`、`type`、`tagIds`、`limit` 和不透明 `cursor`，保持活动列表原有游标语义。

共享契约位于 `packages/api-contract`。它只定义 procedure 输入、输出和 context 接口，不依赖 Hono、D1 或 Cloudflare bindings。API Worker 通过 `apps/api/src/use-cases/phase1.ts` 将现有模块接入 context。

## 认证与错误

- Web 请求通过 `WebEntry` 使用同源 HttpOnly Cookie。tRPC 路径位于 `/v1/trpc/*`，所以继续经过 Web Worker 的 `/v1` Service Binding 转发。
- Native 请求直接访问 API Worker 的公网入口，使用 `Authorization: Bearer <token>`。
- 两种入口共用同一个 tRPC router 和 procedure。
- adapter 复用现有 `authenticateRequest`，保留 Web session refresh cookie 和 `account_inactive` 的 403 语义。
- tRPC 错误包含稳定 `code`、HTTP 状态、`requestId` 和字段错误。响应头保留 `X-Request-Id`、`Cache-Control: no-store` 和业务错误附带的响应头，例如 `Retry-After`。非法输入和未知 procedure 分别映射为 400 与 404。

## 客户端边界

`packages/api-client/src/trpc.ts` 提供共享 `createTrpcClient`。它只负责 tRPC transport 和 Bearer header，native 使用动态 token getter，因此 refresh 后的后续请求会读取新 token，Web 不传 token 时继续使用同源 Cookie。页面不创建 client。后续 repository 会持有 client，并继续管理 local cache、`cursor`、`synced_at`、outbox 和 `op_key`。

`@gomate/api-contract` 的 DTO schema 是 tRPC output 的 runtime 校验来源。API 的 OpenAPI schema 从同一组 canonical schema 复用形状，避免 REST 和 tRPC 维护两套字段定义。

本阶段没有修改 `packages/app/src/local-store/sync.ts`、outbox 或离线写入语义。

## 后续迁移顺序

1. 复审并合并 Phase 1，确认 procedure 类型、认证上下文和错误响应边界。
2. 抽取后续活动、地点、通知和消息 use-case，保持权限与幂等规则在 use-case/module 层。
3. 逐域增加 tRPC procedure 和 repository adapter，先接读路径，再接 mutation 与 outbox。
4. 让页面只依赖 repository 或 domain hook，保留本地同步器的水位、游标和重试语义。
5. 对每个资源完成 Web、native、API/contract 测试后，再移除对应 REST handler 和旧的直连 wrapper。
6. 最后删除未被 repository、local sync、测试或外部 OAuth 流程使用的 REST 代码。旧 REST handler 不会在本阶段删除，以便分阶段回滚和比较行为。

## 验证

- `pnpm typecheck`
- `pnpm lint`
- `pnpm fmt:check`
- `pnpm --filter @gomate/api test`
- `pnpm openapi:check`
- `pnpm --filter @gomate/api build`
- `apps/api/tests/trpc.test.ts` 覆盖 native Bearer、Web Cookie、`account_inactive`、非法输入、未知 procedure、统一错误字段和 cursor 分页。
- `packages/api-client/tests/trpc.test.ts` 覆盖 access token 从 A 刷新到 B 后，下一次请求使用 B。
