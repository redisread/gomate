# GoMate API 契约 · Phase 1 最小集（v1 draft）

状态：历史语义审查稿（2026-12-19，@Steve）。本文中的旧 `/v1/<domain>` HTTP 路径仅作为历史语义标记；自 Phase 4 起，业务 JSON 的唯一传输协议是 `/v1/trpc/*`，procedure 名称与输入/输出以 `packages/api-contract/src/router.ts` 为准。仍保留标准 HTTP 的 `/v1/auth/*`、头像上传/媒体、静态头像和 `/healthz`，旧业务 REST 路径不再注册。OpenAPI 快照只描述仍保留的标准 HTTP 端点。

依据：`architecture/*.md`、`database/gomate-database-model.md`、`engineering/gomate-api.md`、`engineering/overview.md`、`product-ui/README.md`。

---

## 0. 总则

### 0.1 入口与认证

| 入口 | 谁用 | 认证 | 说明 |
|---|---|---|---|
| 公网 API 域 `/v1/*` | iOS / Android（原生） | `Authorization: Bearer <token>`；公开读匿名 | 不解释浏览器 Cookie。 |
| Web 入口（仅 Service Binding 可达） | `gomate-v2-web` 同源代理 | `HttpOnly; Secure; SameSite=Lax` Cookie；公开读匿名 | 只有这个入口设置/清除 Cookie；**依赖 Cookie 的浏览器写请求**（含登录/注册/同意等 `/v1/auth/*` 与业务写）校验 `Origin` 属于应用域，缺失或不符 → 403 `origin_not_allowed`。**豁免**：`POST /v1/auth/oauth2/token`、`POST /v1/auth/oauth2/revoke` 不使用 Cookie，由 PKCE / refresh token / `client_id` 认证（原生公共客户端），不校验 `Origin`。 |
| `/.well-known/*` | 两端 | 无 | 进 Worker 后分流：授权发现路径（`/.well-known/oauth-authorization-server`、`/.well-known/oauth-authorization-server/v1/auth`）转发到 API；域关联文件（`apple-app-site-association`、`assetlinks.json`）由 Worker 从静态资产按精确 URL 直接返回（不重定向）。 |

- 私有数据一律从 D1 当前会话/账号重查；JWT 不本地验签放行。
- 会话失效：401 `unauthenticated`。账号停用：401/403 `account_inactive`。客户端收到 401 清私有缓存、去登录、保留原目标。
- 所有 `/v1` 响应 `Cache-Control: no-store`。响应头带回 `X-Request-Id`（客户端没传则服务端生成）。

### 0.2 数据格式

- JSON UTF-8。ID 一律不透明字符串（UUID、消息序号也序列化为字符串）；客户端不得解析或构造顺序。
- 时间为 RFC 3339 UTC 毫秒，如 `2026-12-26T08:30:00.000Z`。活动同时带 IANA `timezone`，客户端按活动时区展示，设备时钟不参与裁决。
- 布尔为 JSON boolean（库里 0/1 在 DTO 层转换）。可空字段始终出现，值为 `null`。
- 客户端必须容忍未知字段、未知枚举值、未知错误码；遇到未知 `lifecycle` 等状态不开放写操作。

### 0.3 错误：`application/problem+json`（RFC 9457）

```json
{
  "type": "urn:gomate:problem:activity_full",
  "title": "Activity is full",
  "status": 409,
  "code": "activity_full",
  "request_id": "req_01J...",
  "errors": [{ "path": "body.capacity", "code": "too_small" }]
}
```

- `code` 稳定、机器可读、英文 snake_case；展示文案由客户端按 `code` 决定，不直接展示 `title`/`detail`。
- `errors` 只在 400 `validation_failed` 出现。
- 并发/状态冲突可附结构化上下文，客户端仅用于提示与重取，不作凭证：`plan_changed` 附 `current_plan_revision`；`activity_full` 附 `capacity`、`going_count`；`stale_membership` 附 `current_join_no`。

**错误码词表（Phase 1）**

| 类别 | code | HTTP | 何时 |
|---|---|---|---|
| 通用 | `validation_failed` | 400 | 字段校验失败（含未知字段、类型错、超长） |
| 通用 | `unauthenticated` | 401 | 未登录/会话过期/令牌无效 |
| 通用 | `account_inactive` | 403 | 账号非 active |
| 通用 | `forbidden` | 403 | 已登录但无此资源操作权（如非发起人确认） |
| 通用 | `origin_not_allowed` | 403 | 依赖 Cookie 的 Web 写请求 Origin 缺失或不符（OAuth token/revoke 豁免） |
| 通用 | `not_found` | 404 | 资源不存在，或私有资源对当前用户不可见（不泄露存在性） |
| 通用 | `payload_too_large` | 413 | 请求体超限：`POST /v1/me/avatar` 上传文件超过 2 MiB（含 multipart 包装超限的提前判定） |
| 通用 | `rate_limited` | 429 | 触发节流（带 `Retry-After` 秒）。登录/注册/发送验证邮件/请求重置密码由 D1 计数表 `request_throttle` 跨 isolate 计数：登录 5/分、注册 3/分（均为 IP + 邮箱双维度），发送验证邮件 5/分、请求重置密码 3/分（IP + 邮箱）；首问（`ask-host`）按发送者 5 条/10 分钟复用同一 helper（Phase 1 路由接入）；头像上传 `POST /v1/me/avatar` 按用户 10 次/小时（所有 POST 尝试均计数，含校验失败）；随机头像保存 `POST /v1/me/avatar/generated` 按用户 60 次/小时（请求体校验通过后的保存尝试计数，预览种子不调用接口）；`DELETE /v1/me/avatar` 不计数；其余路由保留 Better Auth 内存限流兜底 |
| 通用 | `internal_error` | 500 | 未预期错误 |
| 地点 | `city_not_open` | 404 | `city_id` 未知、非市级或未开放 |
| 认证 | `invalid_credentials` | 400 | 邮箱或密码不正确（登录失败合并为一句，不区分邮箱错还是密码错） |
| 认证 | `email_taken` | 409 | 注册邮箱已存在（#6 实测定稿） |
| 发布 | `request_key_conflict` | 409 | 同发起人同 `request_key`，内容摘要不同 |
| 发布 | `location_not_available` | 409 | 主地点未发布、已下架或城市未开放 |
| 发布 | `invalid_schedule` | 400 | `ends_at <= starts_at` 或 `starts_at` 已过去 |
| 发布 | `unknown_tag` | 400 | `tag_ids` 含不存在的标签 |
| 活动 | `plan_changed` | 409 | 提交的 `plan_revision` 与当前不符 |
| 活动 | `activity_full` | 409 | 无空位 |
| 活动 | `recruitment_closed` | 409 | 招募已关闭（已确认或已取消） |
| 活动 | `activity_started` | 409 | 加入/确认时活动已到开始时刻（`unformed`/`in_progress`/`ended`） |
| 活动 | `activity_cancelled` | 409 | 活动已取消 |
| 活动 | `activity_terminal` | 409 | 已进入终态（`cancelled`/`unformed`/`ended`）的活动写操作（编辑/退出/取消/移除）；取消时已取消返回 200 幂等，不适用本码。终态群内的消息/公告写操作返回 `group_read_only`（见 §4） |
| 活动 | `activity_locked` | 409 | 编辑：已确认/进行中不可直接编辑；或待确认但已有普通成员记录（含已退出）时改关键安排 |
| 活动 | `capacity_below_going` | 409 | 容量小于当前参加人数 |
| 活动 | `host_cannot_join` | 409 | 发起人不能加入自己的活动 |
| 活动 | `removed_cannot_rejoin` | 403 | 被移除者不可自行重入 |
| 活动 | `member_not_active` | 409 | 移除对象不是当前有效成员 |
| 活动 | `activity_not_leaveable` | 409 | `in_progress` 时退出（终态退出返回 `activity_terminal`） |
| 活动 | `location_not_published` | 409 | 维护：仅已发布地点可下架 |
| 通信 | `dm_request_required` | 409 | 私聊首条消息未走 `ask-host`，不能由普通发消息发起首问 |
| 通信 | `group_read_only` | 409 | 终态群只读，拒绝发言/改公告 |
| 通信 | `blocked` | 403 | 任一方向屏蔽，拒绝新增私聊 |
| 通信 | `awaiting_reply` | 409 | 首问发出后收件人未回复，请求方不能继续发送 |
| 通信 | `cannot_ask_self` | 409 | 向自己发起首问 |
| 通信 | `op_key_conflict` | 409 | 同会话同 `op_key` 内容不同 |
| 通信 | `stale_membership` | 409 | 群读位 `join_no` 与当前代次不符（离开后旧请求） |
| 通信 | `message_not_readable` | 404 | 举报目标不存在或当前不可读/是自己发的 |
| 通信 | `already_reported` | 409 | 同人对同条重复举报（可返回已有记录 200，见接口） |
| 通知 | `not_notice_recipient` | 404 | 非收件人访问通知 |
| 维护 | `location_referenced` | 409 | 地点被活动引用后改地址/坐标/归属城市 |
| 维护 | `tag_referenced` | 409 | 被引用标签禁止硬删 |
| 维护 | `tag_exists` | 409 | 标签名（NOCASE）已存在 |
| 维护 | `region_not_ready` | 409 | 开放城市缺时区/中心或层级不符 |
| 维护 | `location_not_draft` | 409 | 仅从未发布且无引用的草稿可删（已发布、已下架或仍被引用均拒绝） |

### 0.4 分页

- 游标分页：`limit`（整数 1–50，默认 20）+ `cursor`（不透明，原样回传）。响应：
  ```json
  { "items": [], "next_cursor": "eyJ..." }
  ```
  `next_cursor` 为 `null` 表示没有下一页。不要用偏移量。
- 消息列表例外：见 §4.3，用 `before` / `after` 消息 ID 作为游标。

### 0.5 幂等与去重

| 操作 | 机制 | 重放行为 |
|---|---|---|
| 发布活动 | 请求体 `request_key`（客户端生成 UUID/ULID，1–64 字符），服务端按 `(host_user_id, request_key)` 记录规范化摘要 | 同键同摘要 → 200 返回原活动（即使后来被编辑）；同键异摘要 → 409 `request_key_conflict` |
| 发送消息 / 问发起人 | 请求体 `op_key`（客户端生成，同设备同操作复用） | 同会话同键同内容 → 200 返回原消息；异内容 → 409 `op_key_conflict` |
| 加入 | 自然幂等：已是有效成员 → 200 当前详情，不新增占位 | — |
| 退出 | 自然幂等：非成员退出 → 200 当前详情 | — |
| 确认 / 取消 | 自然幂等：已确认/已取消 → 200 当前详情，不产生新事件 | — |
| 已读 | 单调前移：提交值不大于当前值 → 200 当前值 | — |

超时不确定时：客户端先 GET 当前事实（详情/消息），再决定是否重试；不推断成功/失败。

### 0.6 并发与 `plan_revision`

- 加入、确认、编辑必须携带客户端所见的 `plan_revision`；不等 → 409 `plan_changed`（附 `current_plan_revision`），客户端刷新后由用户重选/重试。
- 编辑关键安排（`starts_at`、`ends_at`、`timezone` 由主地点决定、`primary_location_id`）同事务 `plan_revision + 1`。改其他字段不递增。
- `plan_revision` 不替代名额/招募检查：即使版本一致，满员仍 `activity_full`，停招仍 `recruitment_closed`。

### 0.7 Phase 1 范围边界

- 不做：地图/坐标选点/附近/距离/热度、地点检索、手机推送、群消息邮件、入站邮件、SSR、评分/相册。
- 原生 OAuth2 端点与 opaque bearer 校验见 §8（已定稿口径，以 #6 实测 Better Auth 1.7.31 行为为准）。

---

## 1. 身份与账号

Better Auth 挂在 `/v1/auth/*`（由 Better Auth handler 处理，路由与字段遵循其 v1 约定；OpenAPI 快照中按实际 path 登记，`/v1/auth/*`、`/v1/auth/oauth2/*` 与发现文档以静态 path entries 合入快照并由 CI `openapi:check` 校验；错误经适配层归一为 §0.3 格式）。

| 方法 路径 | 说明 |
|---|---|
| `POST /v1/auth/sign-up/email` | 注册即登录（成功后建会话，Web 入口下发 Cookie；原生返回会话令牌，由客户端放入 keychain） |
| `POST /v1/auth/sign-in/email` | 邮箱密码登录 |
| `POST /v1/auth/sign-out` | 退出，清会话与 Cookie |
| `GET /v1/auth/get-session` | 当前会话；未登录返回 `null` |
| `POST /v1/auth/send-verification-email` | 发送验证邮件（链接落地 Web `/verify-email`） |
| `GET /v1/auth/verify-email` | 验证邮箱（邮件链接令牌） |
| `POST /v1/auth/request-password-reset` | 无论邮箱是否存在都返回同一成功提示 |
| `POST /v1/auth/reset-password` | 用重置令牌设新密码（≥8 位） |

会话有效期/续期按 Better Auth 配置；停用账号立即撤会话（每次请求以 D1 当前状态为准）。

### DTO：`Me`

```json
{
  "user_id": "uuid",
  "name": "认证账号姓名",
  "nickname": "林默",
  "email": "linmo@example.com",
  "email_verified": true,
  "avatar_url": null,
  "bio": null,
  "gender": null,
  "role": "user",
  "status": "active",
  "created_at": "2026-12-19T08:00:00.000Z"
}
```

### 接口

| 方法 路径 | 认证 | 说明 |
|---|---|---|
| `GET /v1/me` | 需要 | 返回 `Me` |
| `PATCH /v1/me` | 需要 | 可改 `nickname`（1–30 字，去首尾空白）、`bio`（≤200 字，可空）、`gender`（`male/female/other/null`）。返回 `Me`。头像走独立接口 `POST/DELETE /v1/me/avatar` 与 `POST /v1/me/avatar/generated`（见下）。 |
| `POST /v1/me/avatar` | 需要 | 上传/更换头像：`multipart/form-data`，字段 `file`（JPEG/PNG/WebP，≤2 MiB，以文件头嗅探为准，声明类型须与内容一致）。服务端剥离元数据（JPEG 去掉 APP1/APP2/APP13/COM，PNG 去掉 `eXIf`/`tEXt`/`zTXt`/`iTXt`/`tIME`，WebP 去掉 `EXIF `/`XMP ` 块并清 VP8X 对应标志）后存入 R2 `avatars/{user_id}/{sha256前16位}.{jpg|png|webp}`，`users.image` 存相对路径 `/v1/media/avatars/...`（响应边界按请求 origin 展开为绝对 URL）。同内容同 URL 幂等；换图后尽力删除旧对象（仅当旧值为 `/v1/media/avatars/...` R2 对象时；旧值为随机头像路径时不触碰 R2）；成功返回 `200` `Me`（`avatar_url` 为绝对 URL）。错误：`validation_failed` 400（`errors: [{ path: "body.file", code: "required" | "unsupported_type" | "invalid_image" }]`）、`payload_too_large` 413、`rate_limited` 429（按用户 10 次/小时 + `Retry-After`）、`account_inactive` 403。 |
| `POST /v1/me/avatar/generated` | 需要 | 随机生成头像（winkfold Doodles）：JSON `{ "seed" }`，`seed` 与 `GET /v1/avatars/{seed}.svg` 同一规则（32 位字母数字或 UUID；客户端生成 32 位小写字母数字，预览「换一个」只在本地换 seed 不调接口）。`users.image` 存相对路径 `/v1/avatars/{seed}.svg`（响应边界按请求 origin 展开为绝对 URL），不写 R2；旧值为上传对象时尽力删除旧 R2 对象，旧值为生成路径时不触碰 R2；同 seed 幂等；成功返回 `200` `Me`（`avatar_url` 为绝对 URL）。错误：`validation_failed` 400（`errors: [{ path: "seed", code }]`，未知字段同样拒绝）、`rate_limited` 429（按用户 60 次/小时 + `Retry-After`，仅请求体校验通过后的保存尝试计数）、`account_inactive` 403。 |
| `DELETE /v1/me/avatar` | 需要 | 恢复默认头像：`users.image` 置空并尽力删除旧 R2 对象（仅当旧值为 `/v1/media/avatars/...`；随机头像路径直接清空）；幂等，成功返回 `200` `Me`（`avatar_url: null`，客户端回落到 `GET /v1/avatars/{seed}.svg`，`seed` = `user_id`）。不计入上传或随机生成节流。 |
| `GET /v1/media/avatars/{user_id}/{file}` | 无 | 公开读取头像对象（`file` 形如 `<16位小写hex>.<jpg|png|webp>`）。响应 `Content-Type` 按扩展名、`Cache-Control: public, max-age=31536000, immutable`、`X-Content-Type-Options: nosniff`；路径非法 → 400 `validation_failed` + `no-store`；对象不存在 → 404 `not_found` + `no-store`。 |

头像说明（#51 / #54）：

- **元数据剥离端到端**：Web 端客户端选图后用 canvas 重编码为 PNG ≤512px（NSH 0.12.0 的 `OffscreenCanvas.convertToBlob` 只支持编码 PNG，其他 MIME 也会回落到 PNG；PNG 无损且保留透明，代价是同尺寸体积通常大于 JPEG，仍受 2 MiB 上限约束），正常路径上传的是无元数据的新图；NSH 原生宿主（iOS/Android）的 canvas `drawImage` 异步加载图片，紧随其后的 `convertToBlob` 会产出全透明的空画布，因此原生端不走 canvas，直接上传 `Picker.pickImages` 的输出（原生 picker 已按 `maxDimension: 512, quality: 0.85, format: "compatible"` 缩放转码），无头测试环境的 canvas 不可用也同样回退原字节；这两条路径由服务端剥离上述元数据块兜底。服务端嗅探与剥离为纯 JS 实现（无新依赖），剥离失败（截断/畸形文件）返回 400 `invalid_image`。
- **头像 URL 展开范围（#54）**：`expandMediaUrl` 展开两类本服务相对路径：合法的 `/v1/media/<key>`（拒绝 `..`、空段、查询/片段）与严格匹配 `/v1/avatars/<seed>.svg`（与 `GET /v1/avatars/{seed}.svg` 同一 seed 规则，拒绝 `..`、空段、查询/片段、非法 seed 与大小写外字符）。`expandMediaJson` 对 `avatar_url`/`image`/`picture` 字段递归展开，覆盖 `/v1/me`、`get-session`、OAuth userinfo `picture`、活动 host/members、消息 sender/peer、通知、屏蔽列表等全部 DTO；外链 `avatar_url`、`data:`、协议相对 URL、非法路径与 `null` 均原样返回。`GET /v1/avatars/...` 未改动。
- **随机生成头像（#54）**：编辑资料页「随机生成头像」/「换一个」在客户端生成 32 位小写字母数字 seed 并直接预览 `GET /v1/avatars/<seed>.svg`（不调接口、不计节流）；保存时 `POST /v1/me/avatar/generated`，成功后 `avatar_url` 为绝对 URL。头像草稿互斥：照片草稿、随机 seed 草稿、恢复默认草稿；保存优先级 照片 > 随机 > 恢复默认。「恢复默认头像」在已保存头像非默认（含上传头像与随机头像）或存在任意头像草稿时可见；若已保存头像本身是默认（`avatar_url: null`），清空草稿后保存只提交其他资料改动，不发送 `DELETE`。
- **OAuth/登录不覆盖头像**：本服务未配置第三方 social provider，`accountLinking.updateUserInfoOnLink` 未开启；邮箱密码 sign-up/sign-in 与 OAuth 2.1 authorize/consent/token 流程均不写 `users.image`，已设自定义头像在再次登录后保持（有测试覆盖）。`GET /v1/auth/oauth2/userinfo` 的 `picture` 字段若返回相对路径，由 Web 入口同一响应包装按 origin 展开（与 `image`/`avatar_url` 一致）；当前阶段客户端不请求 `openid` scope，该端点仍返回 400 `invalid_scope`（§8）。
- **已知权衡**：头像对象 URL 带不可变缓存（同 URL 同内容）；恢复默认头像后旧对象已从 R2 删除，但已在浏览器/客户端缓存期内的旧 URL 仍可能被本地缓存命中展示。新内容使用新哈希 URL，不会出现同 URL 旧内容。
| `POST /v1/me/blocks` | 需要 | 体 `{ "user_id" }`。屏蔽对方；幂等。不能屏蔽自己（400）。返回 204。 |
| `DELETE /v1/me/blocks/{user_id}` | 需要 | 解除屏蔽；幂等。返回 204。 |
| `GET /v1/me/blocks` | 需要 | 返回 `{ items: [{ user_id, nickname, avatar_url, created_at }] }` |
| `GET /v1/me/unread` | 需要 | 未读合计：`{ "total": 3, "direct": 0, "activity_group": 1, "notices": 2 }`。徽标只挂在「消息」，`total` 为零隐藏。 |
| `POST /v1/me/verification-email` | 需要 | 原生账号动作：给当前用户自己的邮箱发验证邮件，对应 Web `POST /v1/auth/send-verification-email`；忽略请求体里的 `email`；节流 IP 5/分 + 邮箱 5/分（超限 429 `rate_limited` + `Retry-After`）；已验证邮箱 400 `validation_failed`（`EMAIL_ALREADY_VERIFIED`）；成功 204。详见 §8。 |
| `GET /v1/avatars/{seed}.svg` | 无 | 默认/随机头像（winkfold Doodles 静态 SVG，见 `docs/design/default-avatar.md`）。`seed` = `user_id`（默认头像）或客户端生成的 32 位字母数字随机 seed（`POST /v1/me/avatar/generated` 保存）；接受 32 位字母数字或 UUID；响应 `image/svg+xml; charset=utf-8`、`Cache-Control: public, max-age=31536000, immutable`、`X-Content-Type-Options: nosniff`；非法 seed → 400 `validation_failed` + `no-store`；不读 DB。 |

> 屏蔽与举报 UI 已于 2026-12-20 按产品决定下线，接口保留（`POST/DELETE/GET /v1/me/blocks`、`POST /v1/messages/{id}/report` 及 `blocked_by_me/blocked_me` 字段不变）。

---

## 2. 城市、地点与标签（公开读）

### DTO

- `City`: `{ "id", "name" }`（只含 `level='city'` 且 `service_enabled=1`；首版仅深圳）
- `LocationPublic`:
  ```json
  {
    "id": "uuid",
    "region_id": "uuid",
    "name": "南头古城",
    "description": "一句介绍",
    "address": "深圳市南山区……",
    "latitude": 22.5333,
    "longitude": 113.9304,
    "suitable_activity_types": ["citywalk"],
    "images": ["https://app.example/media/locations/...webp"],
    "tags": [{ "id": "uuid", "name": "历史街区" }],
    "open_activity_count": 2
  }
  ```
  `latitude`、`longitude` 可为 `null`，有值时始终成对且为合法 WGS-84 坐标；`suitable_activity_types` 元素限 `travel/citywalk/hiking/food_and_drink`；`images` 为有序公开 URL（首项封面，可为空数组）；`tags` 为地点关联的标签。`open_activity_count` 只计当前可加入的活动（见 §3.2 默认筛选）；地点列表/详情返回；下架地点不在列表出现。
- `Tag`: `{ "id", "name" }`

### 接口

| 方法 路径 | 认证 | 说明 |
|---|---|---|
| `GET /v1/cities` | 无 | `{ items: City[] }`（无分页，数量小） |
| `GET /v1/tags` | 无 | `{ items: Tag[] }`（按 name 排序） |
| `GET /v1/locations?city_id=&tag_ids=&cursor=&limit=` | 无 | **`city_id` 必填**（缺少 → 400 `validation_failed`；未知、非市级或未开放 → 404 `city_not_open`）。该城市已发布地点，按 `id` 稳定排序。`tag_ids` 逗号分隔，须同时含全部。返回分页 `LocationPublic`；`open_activity_count` 计入每个地点。 |
| `GET /v1/locations/{id}` | 无 | 返回 `LocationPublic`（含 `open_activity_count`）。不存在/草稿/对游客隐藏 → 404 `not_found`；已下架地点若仍被活动引用仍可读，但不出现在列表与新发布选择。 |

地点的「这里的活动」用 `GET /v1/activities?city_id=&location_id=`。

---

## 3. 活动

### 3.1 DTO

**`ActivityPublic`**

```json
{
  "id": "uuid",
  "title": "南头古城巷弄散步",
  "description": "……",
  "type": "citywalk",
  "tags": [{ "id": "uuid", "name": "古建" }],
  "primary_location": {
    "id": "uuid",
    "name": "南头古城",
    "address": "深圳市南山区……",
    "cover_image": null
  },
  "is_multi_stop": false,
  "starts_at": "2026-12-26T08:30:00.000Z",
  "ends_at": "2026-12-26T10:00:00.000Z",
  "timezone": "Asia/Shanghai",
  "capacity": 5,
  "going_count": 3,
  "spots_left": 2,
  "recruitment_open": true,
  "lifecycle": "pending_confirmation",
  "plan_revision": 1,
  "confirmed_at": null,
  "cancelled_at": null,
  "host": { "nickname": "阿晴", "avatar_url": null },
  "created_at": "2026-12-19T08:00:00.000Z",
  "updated_at": "2026-12-19T08:00:00.000Z"
}
```

- `lifecycle`（服务端按当前时刻计算，不存列）：`pending_confirmation`（待确认）｜`confirmed`（已成行）｜`in_progress`（进行中）｜`ended`（已结束）｜`cancelled`（已取消）｜`unformed`（未成行）。取消优先；未确认时开始前 `pending_confirmation`、到开始 `unformed`；已确认时开始前 `confirmed`、进行中 `in_progress`、到结束 `ended`。
- `going_count = 1 + 有效普通成员数`；`spots_left = capacity - going_count`（不小于 0；取消/未成行时仍按事实计算，客户端以 `lifecycle`/`recruitment_open` 决定能否加入）。
- 公开响应不含普通成员身份、成员数以外的名单、任何私聊/群信息。`host` 只有昵称与头像。
- `primary_location` 读取地点当前记录（不另存快照）；`cover_image` 为 `images[0]` 或 `null`。

**`ActivityViewer`**（登录后随详情返回；匿名 `null`）

```json
{
  "role": "host",
  "joined": true,
  "membership": { "joined_at": "...", "join_no": 2 },
  "conversation_id": "uuid",
  "left_reason": null,
  "can_join": false,
  "can_leave": false,
  "can_confirm": true,
  "can_edit": true,
  "can_cancel": true,
  "can_remove_members": true,
  "can_read_group": true,
  "can_ask_host": false,
  "can_view_members": true
}
```

- `role`: `host`｜`member`｜`none`（登录但非成员）｜`former_member`（曾退出/被移除；`left_reason` 给出 `withdrawn`/`removed`）。
- `joined`: 当前是否有效成员（发起人为 `true`，`role=host`）。
- 以上 `can_*` 由服务端按当前事实计算（含时间、`recruitment_open`、`spots_left`），客户端只渲染不推断；它们不是凭证，写入仍重验。客户端不满足 `can_join` 时展示原因：`spots_left=0` →「这场已满，未能加入」；`recruitment_closed` → 招募已关；其他按 `lifecycle` 文案。
- `conversation_id`：发起人/有效成员/终态仍保留资格者可得群的会话 ID；否则 `null`。私聊不在此暴露。

**`ActivityDetail`** = `ActivityPublic` + `"viewer": ActivityViewer | null`。

**`ActivityMember`**（仅发起人/有效成员可读）

```json
{ "user_id": "uuid", "nickname": "林默", "avatar_url": null, "role": "member", "joined_at": "...", "left_at": null, "left_reason": null }
```

名单默认只列有效成员；发起人单列 `role: "host"` 一行（`joined_at` 为发布时间）。已退出/被移除记录不返回（`get /members` 只返回当前有效成员；移除事件另有通知）。

### 3.2 发布与编辑

**`POST /v1/activities`**（需要）

```json
{
  "request_key": "018f...",
  "title": "南头古城巷弄散步",
  "description": "……",
  "primary_location_id": "uuid",
  "type": "citywalk",
  "tag_ids": ["uuid"],
  "starts_at": "2026-12-26T08:30:00.000Z",
  "ends_at": "2026-12-26T10:00:00.000Z",
  "capacity": 5,
  "is_multi_stop": false
}
```

- 校验：`title` 1–60 字（去空白）；`description` ≤2000 字可空；`capacity` 整数 2–100（总名额含发起人，1 人活动无意义；若产品定为 1 下限由本文修订）；`type ∈ travel/citywalk/hiking/food_and_drink/other`；`tag_ids` 可为空、去重、须存在；`starts_at < ends_at` 且 `starts_at` 晚于服务端当前时刻 → 否则 `invalid_schedule`；主地点须 `published` 且城市 `service_enabled=1` → 否则 `location_not_available`。`timezone` 由主地点城市确定，客户端不传。
- 事务：同批建活动、`activity_tag`、活动群 `conversation(kind=activity_group)`、`activity_publish_request`；任一失败整批回滚。
- 响应：首次 201 `ActivityDetail`（`viewer.role=host`）；同键同摘要 200 同一活动；同键异摘要 409 `request_key_conflict`。
- 摘要规范化：`title` 去空白 NFC、`description` 原文去尾空白、`primary_location_id`、`type`、`starts_at`/`ends_at` 毫秒、`capacity`、`is_multi_stop`、`tag_ids` 排序去重。

**`PATCH /v1/activities/{id}`**（需要，仅发起人）

```json
{ "plan_revision": 1, "title": "新标题", "description": "……", "type": "citywalk", "tag_ids": [], "capacity": 6, "is_multi_stop": false, "starts_at": "...", "ends_at": "...", "primary_location_id": "uuid" }
```

- 语义：出现哪些字段就尝试改哪些（`tag_ids` 出现即整体替换，空数组合法）。未出现的字段不变。
- 前置：活动存在且为发起人（否则 403/404）；`plan_revision` 必须等于当前值 → 否则 409 `plan_changed`。
- 状态（按优先级）：`cancelled`/`unformed`/`ended` → 409 `activity_terminal`；`confirmed`/`in_progress` → 409 `activity_locked`（已确认不提供直接编辑，关键变更走取消另发）；`pending_confirmation` 才可编辑，但若存在任何普通成员记录（含已退出），`starts_at`/`ends_at`/`primary_location_id` 不可改 → 含此类字段且值不同 → 整次拒绝 409 `activity_locked`（不保存其他字段）；发起人无成员记录时可改关键安排。
- `capacity` 不得小于当前 `going_count` → 409 `capacity_below_going`。
- 关键字段（起止、主地点）实际变化 → 同事务 `plan_revision + 1`。改主地点须满足发布可用规则；新主地点城市决定 `timezone`（活动时区随主地点变更，之后不随地区设置变化），活动时区与旧时区不同也算关键变更（同一 `plan_revision` 递增一次）。
- 不产生 `activity_updated` 通知/邮件；不保证发编辑邮件（产品规则）。
- 响应 200 最新 `ActivityDetail`。

### 3.2.1 生命周期 × 操作 → 错误码优先级（统一裁决）

先看 404/403（存在性与身份：非发起人 `forbidden`；私有资源不可见 `not_found`），再 400 校验，再 409 `plan_changed`（若该操作要求 `plan_revision`），再按下表的状态码裁决，最后才是资格/名额（如 `activity_full`、`member_not_active`）。

| 操作 \ 状态 | `pending_confirmation` | `confirmed` | `in_progress` | `ended` | `cancelled` | `unformed` |
|---|---|---|---|---|---|---|
| `join` | 可（再判 full/removed） | `recruitment_closed` | `activity_started` | `activity_started` | `activity_cancelled` | `activity_started` |
| `confirm`（仅发起人） | 可 | 200 幂等 | 200 幂等（已确认事实不变） | 200 幂等 | `activity_cancelled` | `activity_started` |
| `cancel`（仅发起人） | 可 | 可 | 可 | `activity_terminal` | 200 幂等 | `activity_terminal` |
| `leave`（有效普通成员） | 可 | 可（不重开招募） | `activity_not_leaveable` | `activity_terminal` | `activity_terminal` | `activity_terminal` |
| `remove`（仅发起人） | 可（非有效成员 `member_not_active`） | 可 | 可 | `activity_terminal` | `activity_terminal` | `activity_terminal` |
| `PATCH`（仅发起人） | 可（关键字段受成员记录锁定 `activity_locked`） | `activity_locked` | `activity_locked` | `activity_terminal` | `activity_terminal` | `activity_terminal` |
| 群消息 / 公告 | 可（按资格） | 可（按资格） | 可（按资格） | `group_read_only` | `group_read_only` | `group_read_only` |

说明：`confirm` 在 `confirmed` 后（含 `in_progress`/`ended`）按幂等 200 返回当前详情，不产生新事件；已取消永远先判 `activity_cancelled`。`leave`/`remove` 对非有效成员按幂等/`member_not_active` 处理，先于状态码。

### 3.3 报名与确认

**`POST /v1/activities/{id}/join`**（需要）

```json
{ "plan_revision": 1 }
```

- 资格一次裁决（SQL 条件 + D1 `batch`）：活跃账号、非发起人（`host_cannot_join`）、`plan_revision` 相符、未开始且待确认且 `recruitment_open=1`、主地点已发布且城市开放、有效成员数 < `capacity - 1`、非被移除者（`removed_cannot_rejoin`）。
- 已是有效成员 → 200 当前 `ActivityDetail`（不重复占位，不新增群权/代次）。
- 成功：插入/更新 `activity_member`（重入 `join_no + 1`、`left_at/left_reason` 清空），`group_after_message_id` 取同事务内本群当前最大消息 ID（空群 0）；返回 201 `ActivityDetail`（`viewer.role=member`，`viewer.membership.join_no` 为新代次，`viewer.conversation_id` 为群）。
- 失败：`plan_changed`（409，附 `current_plan_revision`）、`activity_full`（409，附 `capacity`、`going_count`）、`recruitment_closed`（409）、`activity_cancelled`（409）、`activity_started`（409，含未成行后）、`location_not_available`（409）、`removed_cannot_rejoin`（403）。
- 退出后重入：若已确认（`recruitment_open=0`）→ `recruitment_closed`；不重开招募。

**`POST /v1/activities/{id}/leave`**（需要）

- 无请求体（或空对象）。仅当前有效普通成员可退出；发起人不能退出（403 `forbidden`）。非成员（已退出/被移除/none）→ 200 当前 `ActivityDetail`（幂等）。
- 状态：`pending_confirmation`/`confirmed` 可退出；`in_progress` → 409 `activity_not_leaveable`；`cancelled`/`unformed`/`ended` → 409 `activity_terminal`。已成行退出只释放名额，不重开招募。
- 成功：`left_at=now`、`left_reason='withdrawn'`；清除本人该群已读位；立即失去群资格（旧链接/旧请求 404）。返回 200 `ActivityDetail`（`viewer.role=former_member`、`joined=false`、`can_join` 按当前事实）。
- 不产生正式通知（`member_removed` 只针对被移除）。

**`POST /v1/activities/{id}/confirm`**（需要，仅发起人）

```json
{ "plan_revision": 1 }
```

- `plan_revision` 不符 → 409 `plan_changed`。未取消、未确认、当前时刻早于 `starts_at`。已确认 → 200 当前 `ActivityDetail`（不产生新事件、不再发通知）。已取消 → 409 `activity_cancelled`；已到/过开始仍未确认 → 409 `activity_started`；非发起人 → 403 `forbidden`。
- 成功（同一 `batch`）：`confirmed_at=now`、`recruitment_open=0`；写群事件 `message(kind=activity_confirmed)`（`op_key` 用稳定事件键，避免重复）；写 `activity_notice_event(kind=confirmed, occurrence_key='confirmed')` + 每位当时在队的发起人与有效普通成员的 `activity_notice` + 适用 `activity_notice_email`（`pending`，仅已验证邮箱收件人；未验证也写站内通知）。不要求满员。邮件失败不回滚。
- 响应 200 `ActivityDetail`（`lifecycle=confirmed`、`viewer.can_confirm=false`）。

**`POST /v1/activities/{id}/cancel`**（需要，仅发起人）

- 无请求体或空对象。仅发起人（非发起人 403 `forbidden`）。已取消 → 200 幂等（不产生新事件）；`unformed`/`ended` → 409 `activity_terminal`；`pending_confirmation`/`confirmed`/`in_progress` 可取消。
- 成功（同一 `batch`）：`cancelled_at=now`、`recruitment_open=0`；写 `activity_notice_event(kind=cancelled, occurrence_key='cancelled')` + 当刻在队的发起人与有效普通成员（含已退出？不：仅当刻有效参与人；发起人是否收自己的取消通知：收件人为在队发起人与有效成员，发起人可包含，客户端可按角色展示）的 `activity_notice`/待发邮件；群内写系统事件？取消不写群事件（DB 事件种类只列 `announcement_changed/announcement_withdrawn/activity_confirmed`；确认才写群事件）。群保留资格者只读。
- 响应 200 `ActivityDetail`（`lifecycle=cancelled`、`recruitment_open=false`）。

**`POST /v1/activities/{id}/members/{user_id}/remove`**（需要，仅发起人）

- 只能移除当前有效普通成员（非发起人、非已退出/被移除）→ 否则 409 `member_not_active`。`cancelled`/`unformed`/`ended` → 409 `activity_terminal`；`pending_confirmation`/`confirmed`/`in_progress` 可移除。
- 成功（同一 `batch`）：`left_at=now`、`left_reason='removed'`；清除其群读位；写 `activity_notice_event(kind=member_removed, occurrence_key='removed:{user_id}:{join_no}')` + 被移除者 `activity_notice` + 待发邮件（若适用）；不附群内容。被移除者不可自行重入（join 返回 `removed_cannot_rejoin`）。
- 响应 200 `{ "removed": true, "user_id": "uuid" }`。

### 3.4 读取与行程

| 方法 路径 | 认证 | 说明 |
|---|---|---|
| `GET /v1/activities?city_id=&location_id=&type=&tag_ids=&cursor=&limit=` | 无（公开读，不解析会话） | 发现/地点详情「这里的活动」。**城市**：`city_id` 与 `location_id` 至少给一个；给 `location_id` 时以其所在城市为准（`city_id` 可省，若同时给须一致）；都缺 → 400 `validation_failed`；同时给且不一致 → 400 `validation_failed`；`location_id` 不存在 → 404 `not_found`；所在城市未知或未开放 → 404 `city_not_open`；已下架/草稿地点不单独报错，按过滤正常返回（通常为空列表）。**默认范围**：该城市、未取消、未结束、招募开放、`starts_at > now`、有空位。排序 `starts_at ASC, id ASC`。`location_id`、`type`、`tag_ids`（逗号分隔，全含）过滤；非法 `cursor` → 400 `validation_failed`。返回 `{ items: ActivityPublic[], next_cursor }`（列表项不带 `viewer`；本人关系见详情与 `/v1/me/activities`）。 |
| `GET /v1/activities/{id}` | 可选 | 返回 `ActivityDetail`；匿名 `viewer=null`。已取消/终态仍可读公开字段供回看。不存在 → 404 `not_found`。 |
| `GET /v1/activities/{id}/members` | 需要 | 仅当前发起人或有效成员（终态保留资格者也可读）→ 否则 404 `not_found`（former/none 同）。返回 `{ items: ActivityMember[] }`（发起人在首位，随后按 `joined_at ASC, user_id ASC`）。 |
| `GET /v1/me/activities?role=&when=&cursor=&limit=` | 需要 | 我的行程。`role=joined`（有效成员，不含发起；含已退出？不：`joined` 仅当前有效普通成员）｜`role=hosted`（我发起的）｜省略表示两者都含（发起的活动 + 加入的活动，按 `starts_at` 排序）。`when=upcoming`（未进入计时终态且未取消：`pending_confirmation`/`confirmed`/`in_progress`）｜`when=past`（`ended`/`cancelled`/`unformed`）｜省略=全部。每项为 `ActivityDetail`（含我的 `viewer`）。已退出/被移除的活动不出现在「已加入」；发起人的取消活动仍在「我发起的」。排序 `starts_at DESC, id DESC`。 |

---

## 4. 站内通信

### 4.1 DTO

**`Conversation`**

```json
{
  "id": "uuid",
  "kind": "activity_group",
  "activity_id": "uuid",
  "activity": { "id": "uuid", "title": "南头古城巷弄散步", "lifecycle": "pending_confirmation", "starts_at": "...", "timezone": "Asia/Shanghai" },
  "peer": null,
  "announcement": { "body": "集合点在南门牌坊", "revision": 2, "updated_at": "..." },
  "membership": { "join_no": 2, "after_message_id": "120", "role": "member" },
  "last_read_message_id": "121",
  "first_unread_message_id": "124",
  "unread_count": 2,
  "last_message": { "id": "126", "kind": "text", "preview": "我到南门了", "sender_nickname": "阿晴", "created_at": "..." },
  "can_send": true,
  "can_change_announcement": false,
  "read_only": false,
  "blocked_by_me": false,
  "blocked_me": false,
  "created_at": "..."
}
```

- 私聊：`kind="direct"`、`activity_id=null`、`activity=null`、`announcement=null`、`membership=null`；`peer={ user_id, nickname, avatar_url }` 为对方（按当前用户视角）。
- 群：`kind="activity_group"`；`activity` 为摘要；`announcement` 为当前唯一公告（未设/已撤下为 `null`）；`membership` 为当前访问者的 `join_no`、`after_message_id`（下界）、`role`（`host`/`member`）。
- `last_read_message_id`、`first_unread_message_id`、`unread_count` 按当前用户可见范围计算：群未读只计 `id > after_message_id` 且 `id > last_read_message_id` 的非本人消息；公告变更群事件计入；当前公告本身不受下界限制。私聊未读只计对方消息且 `id > last_read_message_id`。`first_unread_message_id` 为 `null` 表示无未读。
- `can_send`：群为有资格且未到终态（`pending_confirmation`/`confirmed`/`in_progress`）；私聊为未屏蔽、非 `awaiting_reply` 的请求方、且对方非停用。`can_change_announcement`：群发起人且未到终态。
- 私聊 `blocked_by_me/blocked_me` 表示任一方向屏蔽（用于界面提示；任一方为真时 `can_send=false`）。
- 已退出/被移除/不再符合资格者：该群不在列表、按 id 取返回 404 `not_found`。

**`Message`**

```json
{
  "id": "126",
  "conversation_id": "uuid",
  "kind": "text",
  "sender": { "user_id": "uuid", "nickname": "林默", "avatar_url": null },
  "body": "我到南门了",
  "context_activity_id": null,
  "hidden": false,
  "created_at": "..."
}
```

- `kind`: `text`（用户文字）｜`dm_request`（私聊首问，`context_activity_id` 必填）｜群系统事件 `announcement_changed`｜`announcement_withdrawn`｜`activity_confirmed`（`sender=null`、`body=null`）。
- 被遮蔽消息保留 `id` 与顺序：`hidden=true`、`body=null`、`sender` 保留（或 `sender=null`，Phase 1 统一 `sender` 保留、`body=null`、`hidden=true`）。
- 群消息可见性：`id > membership.after_message_id`；私聊仅两端。

### 4.2 会话

| 方法 路径 | 认证 | 说明 |
|---|---|---|
| `GET /v1/conversations?cursor=&limit=` | 需要 | 当前用户可见会话：作为任意一端的私聊；作为发起人或有效成员（含终态仍保留资格）的活动群。排序：最近消息时间降序（无消息用会话创建时间），其次 `id`。返回 `{ items: Conversation[], next_cursor }`。每项含 `unread_count`。 |
| `GET /v1/conversations/{id}` | 需要 | 返回 `Conversation`。不可见 → 404 `not_found`。进入群前必调，用于重取资格与 `join_no`。 |
| `PUT /v1/conversations/{id}/announcement` | 需要 | 仅群、仅发起人、未到终态（终态 409 `group_read_only`；非发起人 403 `forbidden`；私聊 404/400 → 404 `not_found`）。体 `{ "body": "新公告" }` 或 `{ "body": null }` 撤下。`body` 非空时去首尾空白、1–500 字；空字符串按 `null` 处理或 400（取 400 `validation_failed`，禁止空串）。同事务：更新 `announcement_body`、`announcement_revision + 1`，写群事件 `message(kind=announcement_changed|announcement_withdrawn, op_key='announcement:{revision}', sender=null)`。不保存旧公告正文。响应 200 最新 `Conversation`。 |
| `POST /v1/conversations/{id}/read` | 需要 | 体 `{ "last_read_message_id": "126", "join_no": 2 }`。群必须带与当前一致的 `join_no`（不符 409 `stale_membership` 附 `current_join_no`）；私聊不带/忽略。单调前移，不后退；返回 `{ last_read_message_id, unread_count }`。不授予访问权。 |

### 4.3 消息

| 方法 路径 | 认证 | 说明 |
|---|---|---|
| `GET /v1/conversations/{id}/messages?limit=&before=&after=` | 需要 | 可见性重验（群按当前资格与 `after_message_id` 下界；私聊两端）。参数：`limit` 1–50 默认 30；`before`（排他，取更旧一页）与 `after`（排他，取更新一页）互斥，同时出现 400 `validation_failed`；均省略取最新一页。`items` 始终按 `id ASC` 返回。响应 `{ "items": Message[], "next_cursor": "<message id>|null" }`：`before`/无参分页时 `next_cursor` 指向下一页更旧的游标（无更多为 `null`）；`after` 分页时 `next_cursor` 指向下一页更新的游标（已追平为 `null`）。`after` 只返回 `id > after` 的可见新消息。群终态保留资格者可读；已退出/被移除者 404 `not_found`。 |
| `POST /v1/conversations/{id}/messages` | 需要 | 体 `{ "op_key": "...", "body": "文本", "context_activity_id": null }`。群：必须当前发起人/有效成员且未到终态（离开/被移除 404 `not_found`；终态 409 `group_read_only`）；`kind` 固定 `text`，`context_activity_id` 必须为空（群消息 `context_activity_id=null`）。私聊：仅两端；任一方向屏蔽 → 403 `blocked`；`kind` 由服务端判定：若该会话尚无 `dm_request`（首问由 `ask-host` 创建），普通 `POST` 不允许发起首问 → 409 `dm_request_required`（新词表：私聊首条必须走 `POST /activities/{id}/ask-host`）；若存在 `dm_request` 且收件人从未回复 → 请求方 409 `awaiting_reply`；收件人回复即普通 `text`；之后双方可发 `text`。`body` 非空文字 1–2000 字（去首尾空白后）。同会话 `op_key` 去重：同键同发送者同规范化内容 → 200 返回原消息；同键异内容 → 409 `op_key_conflict`。响应 201（首次）/200（重放）`Message`。 |
| `POST /v1/activities/{id}/ask-host` | 需要 | 体 `{ "op_key": "...", "body": "……" }`。问发起人：不可对自己（409 `cannot_ask_self`）；活动须未取消（否则 `activity_cancelled`/404）；发起人须活跃。找到或创建两人私聊会话（`dm_low_user_id < dm_high_user_id` 按 BINARY）。若会话已存在：同 `op_key` 重放 → 返回原消息；若已有 `dm_request`（每会话生命周期至多一条）：收件人（发起人）已回复过 → 本次作为普通 `text` 写入（带 `context_activity_id`），201；未回复 → 409 `awaiting_reply`。若不存在 `dm_request`：写入 `message(kind=dm_request, context_activity_id=活动 id)`。屏蔽 → 403 `blocked`。陌生首问按发送者节流（阈值实现可配，Phase 1 建议滑动窗口 ≤5 条/10 分钟 → 429 `rate_limited`）。响应 201/200 `{ "conversation_id": "uuid", "message": Message }`。 |
| `POST /v1/messages/{id}/report` | 需要 | 体 `{ "message_reason": "spam|harassment|unsafe|other", "note": "可选，≤200 字" }`。仅能举报他人发送且本人当前可读的消息（否则 404 `message_not_readable`）。同人对同条不重复：首次 201 `{ "id": "uuid", "status": "open" }`；已存在返回 200 同结构，`status` 为已有记录的实际状态（`open`/`resolved`/`dismissed`）。 |

---

## 5. 正式通知

### DTO：`Notice`

```json
{
  "id": "event-uuid",
  "kind": "confirmed",
  "activity": { "id": "uuid", "title": "南头古城巷弄散步", "starts_at": "...", "ends_at": "...", "timezone": "Asia/Shanghai", "primary_location_name": "南头古城" },
  "occurred_at": "...",
  "created_at": "...",
  "read_at": null,
  "facts": { "plan_revision": 1 }
}
```

- `kind`: `confirmed`｜`cancelled`｜`unformed`｜`host_confirm_reminder`｜`member_removed`。
- `facts` 为发生时事实（只读展示用）：`confirmed`/`cancelled`：`{ plan_revision, starts_at, ends_at, timezone, location_name }`；`unformed`：`{ starts_at, ends_at, timezone, location_name }`；`host_confirm_reminder`：`{ plan_revision, stage }`；`member_removed`：`{ starts_at, timezone, location_name }`。不存邮箱、不存聊天正文。打开通知始终读活动现态（客户端跳 `GET /v1/activities/{activity_id}`，通知不授权）。
- `created_at` 为入库时刻；`unformed` 的 `occurred_at` 取计划开始时刻。

### 接口

| 方法 路径 | 认证 | 说明 |
|---|---|---|
| `GET /v1/notices?cursor=&limit=` | 需要 | 当前用户收件通知，按 `created_at DESC, id DESC`。响应 `{ items: Notice[], next_cursor, unread_count }`（`unread_count` 为当前用户全部未读正式通知数，供角标/页首）。 |
| `GET /v1/notices/{id}` | 需要 | 单条；非收件人 404 `not_found`/`not_notice_recipient`（统一 404 `not_found`）。 |
| `POST /v1/notices/{id}/read` | 需要 | 标记已读；幂等；仅收件人 404。返回 `{ id, read_at }`（若已读保持原 `read_at`）。 |
| `POST /v1/notices/read-all` | 需要 | 将本人全部未读标记已读。返回 `{ updated: 2 }`。 |

---

## 6. 维护后台（`role=admin`，宽屏 Web 内部工作台 Phase 1 最小集）

均需登录且 `role=admin`（否则 403 `forbidden`）；后台角色不成为同行者。

| 方法 路径 | 说明 |
|---|---|
| `GET /v1/admin/regions` | 全部地区（含未开放）；`{ items: Region[] }`，字段 `id, name, parent_id, country_code, level, timezone, center_latitude, center_longitude, service_enabled, is_hot, sort_order`。 |
| `PATCH /v1/admin/regions/{id}` | 可改 `service_enabled`、`is_hot`、`sort_order`、`timezone`、`center_latitude`、`center_longitude`；仅 `level=city` 可开 `service_enabled`，开启须已有 `timezone` 与成对中心坐标（否则 409 `region_not_ready`）→ 返回 `Region`。 |
| `GET /v1/admin/locations?region_id=&status=&cursor=&limit=` | 管理列表，含 draft/published/archived。 |
| `POST /v1/admin/locations` | 体 `{ name, description, address?, region_id, latitude?, longitude?, suitable_activity_types?, images?, tag_ids?, status?: "draft"|"published" }`。`region_id` 须市级；坐标成对、范围合法；`images` 为已上传媒体引用（Phase 1 可空）。默认 `draft`；`published` 同事务写 `first_published_at`。返回 201 `LocationAdmin`。 |
| `PATCH /v1/admin/locations/{id}` | 修正展示文字（`name`、`description`、`images`、`suitable_activity_types`、`tag_ids`）直接生效；改 `address`、`latitude`、`longitude`、`region_id` 时若被任何活动引用（含历史）→ 409 `location_referenced`，整次拒绝。返回 `LocationAdmin`。 |
| `POST /v1/admin/locations/{id}/publish` | draft → published，写 `first_published_at`（若空）。 |
| `POST /v1/admin/locations/{id}/archive` | 置 `archived`：退出发现与新发布选择，不关闭既有招募。已 archive 幂等。`draft` 是否可直接 archive？不允许（409 `location_not_published` 新词表）或允许；取仅 published 可 archive，其余 409 `location_not_published`。 |
| `DELETE /v1/admin/locations/{id}` | 仅从未发布且无引用的草稿 → 204；否则 409 `location_not_draft`。 |
| `GET /v1/admin/tags` | 词表，含引用计数 `location_count`、`activity_count`。 |
| `POST /v1/admin/tags` | 体 `{ name }`（去空白 NFC，1–20 字）；`NOCASE` 重复 → 409 `tag_exists`（新词表）。返回 201 `Tag`。 |
| `PATCH /v1/admin/tags/{id}` | 改名（保留所有关联）；与现有名 NOCASE 冲突 → 409 `tag_exists`。 |
| `DELETE /v1/admin/tags/{id}` | 被任一地点/活动引用 → 409 `tag_referenced`；否则 204。 |

`LocationAdmin` = `LocationPublic` + `status`、`tag_ids`、`created_at`、`updated_at`、`created_by`。坐标已属于公开 `LocationPublic`，不是管理端独有字段。

---

## 7. 共享术语表（中文界面 ↔ 英文标识）

| 中文（界面统一用语） | 标识 | 备注 |
|---|---|---|
| 活动 | `activity` | 不写「场次 / 本场」 |
| 发起人 | `host` | 唯一；计入容量 |
| 同行者 / 成员 | `member` | 公开页不展示普通成员身份 |
| 总名额 | `capacity` | 含发起人 |
| 参加人数 | `going_count` | `1 + 有效普通成员数` |
| 空位 | `spots_left` | 界面写「还空着 N 个位」「3/5 · 还空着 2 个位」；不用「席 / 余位」 |
| 招募开放 / 已停止招募 | `recruitment_open` | 确认或取消同事务关闭，不可重开 |
| 待确认 / 已成行 / 进行中 / 已结束 / 已取消 / 未成行 | `lifecycle`: `pending_confirmation` / `confirmed` / `in_progress` / `ended` / `cancelled` / `unformed` | 服务端时刻计算 |
| 计划版本 | `plan_revision` | 关键安排变化递增 |
| 加入 / 退出 / 移除 / 确认成行 / 取消活动 | `join` / `leave` / `remove` / `confirm` / `cancel` | 加入后提示「已加入，等发起人确认成行」；满员「这场已满，未能加入」 |
| 问发起人 / 首问 | `ask-host` / `dm_request` | 每对用户每会话仅一条首问 |
| 私聊 / 活动群 | `direct` / `activity_group` | 会话 `kind` |
| 当前公告 | `announcement` | 群唯一；变更写群事件 |
| 正式通知 | `notice` | 独立于群未读 |
| 未读 | `unread` | 徽标只挂「消息」 |
| 发现 / 地点 / 行程 / 消息 / 我的 | `discover` / `places` / `trips` / `messages` / `me` | 五项底栏 |
| 玩法 | `type`: `travel` / `citywalk` / `hiking` / `food_and_drink` / `other` | 活动单选；地点推荐玩法不含 `other` |

文案纪律：错误展示文案由客户端按 `code` 给中文；API 的 `title`/`code` 不直接面向用户。日期只出现在具体活动上；不设定位、排序、6 位验证码、手机推送。

---

## 8. 原生登录 OAuth 2.1（token 兼容契约）

**2026-12-20 更新（原生 App 内登录）**：原生端（iOS / Android）的登录/注册改为 App 内邮箱密码直连公开 API：`POST /v1/auth/native/sign-in` 与 `POST /v1/auth/native/sign-up`，校验通过后直接签发与本节同一体系的 opaque access token + refresh token（格式、哈希、`client_id=gomate-native`、TTL 与 refresh 轮换/撤销行为不变，详见「原生账号动作」）。OAuth provider、token、revoke 和发现端点继续作为原生 token 兼容契约，浏览器 `/login?oauth_query` → `/consent` 前端链路已下线。公开 API 仍不暴露其余 `/v1/auth/*`（404）。

依据 #10 调研（2026-12-19，卢曼）与 @Steve 对齐结论：服务端用 Better Auth 1.7 官方 `@better-auth/oauth-provider`（1.7.31），baseURL = 应用域 origin，basePath = `/v1/auth`；**OAuth 端点全在应用域（gomate-v2-web）**，由 Web Worker 原样代理（`redirect: "manual"`，保留 `Set-Cookie`）；**API 域不暴露 `/v1/auth/*`（直接 404）**，只承接业务路由与 Bearer opaque。

| 用途 | 方法与路径（应用域） |
|---|---|
| 授权（系统浏览器打开） | `GET /v1/auth/oauth2/authorize` |
| OAuth 同意提交（历史浏览器兼容端点） | `POST /v1/auth/oauth2/consent` |
| 换 token / 刷新 | `POST /v1/auth/oauth2/token` |
| 撤销 | `POST /v1/auth/oauth2/revoke` |
| 用户信息（可选） | `GET /v1/auth/oauth2/userinfo` |
| 发现文档 | `GET /v1/auth/.well-known/oauth-authorization-server` 与 `GET /.well-known/oauth-authorization-server/v1/auth`（两者都须 `run_worker_first` 且由 Worker 转发到 API，不得被 SPA 回退吞掉；同前缀下的域关联文件 `apple-app-site-association`、`assetlinks.json` 由 Worker 从静态资产按精确 URL 直接返回，不转发给 API） |

- 原生客户端注册：`application_type: "native"`、`token_endpoint_auth_method: "none"`、`redirect_uris: ["gomate-auth://auth/callback"]`（登录专用 scheme，`nsh.json schemes` 为 `["gomate","gomate-auth"]`）、`grant_types: ["authorization_code","refresh_token"]`、scope `profile email offline_access`（不请求 `openid`，不产生 id_token，access token 保持 opaque）。
- PKCE S256 强制；授权码 TTL 600s；access token opaque（32 位随机串，D1 只存 `base64url(SHA-256(token))`），TTL 3600s；refresh token 30 天、轮换即旧值失效（`refreshTokenReuseInterval: 0`）。
- **业务 API 校验 opaque bearer（每个私有请求）**：按同哈希查 `oauthAccessToken`，并校验 `expiresAt`、`revoked`、客户端 `disabled`、`sessionId` 仍有效且未过期、**`user.status = 'active'`（插件本身不查，API 必须查）**，再按领域关系判资格。停用/登出/撤销在下一次请求生效；JWT 不作为放行依据。
- Web 页：当前仅保留普通邮箱登录/注册、`?next=` 回跳、邮箱验证和密码重置。早期浏览器 OAuth 的 `/login?oauth_query` → `/consent` 前端链路已下线。
- OAuth 端点错误体为 RFC 6749 §5.2 `{"error","error_description"}`，**不是** Problem Details，不改写；产品业务路由仍用 §0.3。
- 客户端：access token 只放内存；refresh token 进自建 keychain nshm（`SecureStore.get/set/delete`）；登出先 `/oauth2/revoke` 再删 keychain；浏览器授权兼容页面必须提供 Cancel。
- 增量 schema：插件新增 7 张表（`oauthClient`、`oauthAccessToken`、`oauthRefreshToken`、`oauthConsent`、`oauthResource`、`oauthClientResource`、`oauthClientAssertion`），不改 `users/accounts/sessions/verifications` 四表、不改 `users.id`；账号注销流程须先删 OAuth 相关行（外键 restrict）。
- 部署要点（#6/#7 验收）：`baseURL` 为应用域；Service Binding 原样转发 `Request` 并 `redirect: "manual"`；不跨域 Cookie（host-only，`HttpOnly; Secure; SameSite=Lax`）；`trustedOrigins` 由 baseURL 覆盖，不开 `crossSubDomainCookies`。
- 本节中 Better Auth 插件的行为（opaque token 存储与校验、7 张增量表、refresh 轮换、无 `openid` 时 `userinfo` 行为）以 #6 在 preview 实测为准；实测与本节不符时先改本节再改实现。
- #6 实测确认的行为（2026-12-19，已写入契约）：
  - `GET /v1/auth/oauth2/userinfo` 在未请求 `openid` 时返回 400 `{"error":"invalid_scope"}`；客户端不使用 userinfo，用户资料走业务 `/v1/me`。
  - PKCE 错 `code_verifier` → 400 `invalid_grant` 且不消耗授权码；成功兑换后授权码一次性（重复兑换 → 400 `invalid_grant`）。
  - refresh token 重放 → 400 `invalid_grant`，并撤销整族（含新签发的 access/refresh）。
  - authorize 阶段未知 client 或 `redirect_uri` 不符属浏览器导航错误：302 到 `/v1/auth/error?error=invalid_client|invalid_redirect`（非 RFC JSON）；`token`/`revoke` 错误为 RFC 6749 §5.2。`token` 必须 `application/x-www-form-urlencoded`（非 form 时插件返回 415；Phase 1 可在入口归一为 400 `invalid_request`）。
  - 账号路由（`/v1/auth/*`，非 `oauth2/*`）的 Better Auth 错误由适配层归一为 Problem Details（`email_taken` 409、`invalid_credentials` 400、`account_inactive` 403、`rate_limited` 429 + `Retry-After`、`validation_failed` 400 等）。

### 原生账号动作

原生宿主走公开 API 域 + `Authorization: Bearer <opaque access token>`，公开 API 不挂 `/v1/auth/*`（404，见上）；需要在登录态下执行的账号动作在公开 API 提供 Bearer 等价端点：

- `POST /v1/auth/native/sign-in` / `POST /v1/auth/native/sign-up`（原生 App 内登录/注册，公开 API 入口，不依赖 Cookie、不校验 Origin）。
  - 请求体 JSON `{ "email", "password" }`（未知字段拒绝）；`sign-in` 密码 1–128 字符，`sign-up` 密码 8–128 字符（与 Web 注册规则一致，`name` 取邮箱 @ 前缀）。
  - 校验邮箱密码复用 Better Auth（不另造密码校验、不记录密码）：`sign-in` 走 `signInEmail`，`sign-up` 走 `signUpEmail`；`session.create.before` 钩子拒绝非 active/已删除账号，不创建会话、不签发令牌。
  - 成功后签发与 §8 OAuth 同一体系的令牌并绑定该会话：`client_id=gomate-native`（scopes 取该客户端配置的 `profile email offline_access`），opaque access token（32 位 `[A-Za-z]`，TTL 3600s）与 refresh token（TTL 30 天），D1 只存 `base64url(SHA-256(token))`，写入 `oauth_refresh_token` + `oauth_access_token`（`refresh_id` 关联，字段与插件 `createUserTokens` 一致）。响应 `200` JSON `{ access_token, refresh_token, token_type: "Bearer", expires_in: 3600, scope }`，不下发 Cookie；既有 `POST /v1/auth/oauth2/token` 的 `refresh_token` 轮换/重放检测与 `POST /v1/auth/oauth2/revoke` 不改即可工作。
  - 节流先于校验：`sign-in` 用 `THROTTLE_POLICIES.authSignIn`（IP 5/分 + 邮箱 5/分），`sign-up` 用 `authSignUp`（IP 3/分 + 邮箱 3/分），D1 跨 isolate，超限 429 `rate_limited` + `Retry-After`（秒）。
  - 错误按 §0.3 Problem Details：`invalid_credentials` 400（错误密码/未知邮箱同一句）、`email_taken` 409、`validation_failed` 400（`errors` 给出字段与 Better Auth / zod 错误码）、`account_inactive` 403、`rate_limited` 429。令牌只在响应体出现，D1 不存原文。
  - 公开入口其余 `/v1/auth/*` 仍 404；Web 入口不提供这两个原生路由（仍校验 Origin，落到 404）。OAuth 2.1 token、revoke 和发现端点继续服务原生客户端，浏览器 `/login?oauth_query` 与 `/consent` 前端链路已下线。
- `POST /v1/me/verification-email` ↔ Web `POST /v1/auth/send-verification-email`。
  - 鉴权：`requireAuth` 同其它 `/v1/me*` 路由（Bearer opaque；无/无效/过期/已撤销 token → 401 `unauthenticated`；停用/封禁账号 → 403 `account_inactive`）。
  - 发信对象固定为 bearer 解析出的当前用户，请求体不接受也不读取 `email`（不能给别人发）。复用 Better Auth 的验证 token 与 `verify_email` 邮件（`sendIdentityEmail`）：token 为 HS256 签名 JWT（含 email、userId，1 小时有效，不写 `verifications` 表），链接仍落地 Web 域 `<APP_URL>/verify-email?token=…`，验证走 §9 第 1 条的 `GET /v1/auth/verify-email`。
  - 节流：与 Web 共用 `THROTTLE_POLICIES.authSendVerification`（action `auth.send_verification`，`cf-connecting-ip` 5 次/分 + 该用户邮箱 5 次/分，D1 跨 isolate）；节流先于发信，超限 429 `rate_limited` + `Retry-After`（秒）。
  - 已验证邮箱：与 Web 带会话调用一致，400 `validation_failed`，`errors: [{ "path": "body", "code": "EMAIL_ALREADY_VERIFIED" }]`（即 Better Auth 的 `EMAIL_ALREADY_VERIFIED` 经 Web 入口错误归一后的结果）；未验证邮箱正常发信。
  - 成功响应 `204` 无响应体；未配置 `RESEND_API_KEY` 时与 Web 一样返回成功、不抛错。响应头 `Cache-Control: no-store` 与 `X-Request-Id` 由公共中间件补齐。

## 9. 待定与后续修订

1. **邮箱验证/重置链接落地**（已定稿）：邮件链接统一指向 `<APP_URL>` 下 Web 页。验证：`GET <APP_URL>/verify-email?token=<token>`，页面调用 `GET /v1/auth/verify-email?token=<token>`（不传 `callbackURL`；成功 200 并将 `email_verified` 置 1；同一有效 token 在 1 小时内重复访问仍成功且不改状态；无效/过期 401 `unauthenticated`）。重置：`GET <APP_URL>/reset-password?token=<token>`，页面提交 `POST /v1/auth/reset-password`，体 `{ token, newPassword }`；token 1 小时过期，首次成功即消费，重放/过期 400 `validation_failed`。各环境 `APP_URL` 必须指向对应 Web origin；`requireEmailVerification` 保持 `false`；无发信密钥时接口行为不变、不抛错。
2. **头像上传 / 地点图片上传**：R2 上传与媒体 URL 规则 Phase 1 先留 `avatar_url`、`images` 字段；上传接口 Phase 2。
3. **举报处理后台**：`message_report` 管理接口 Phase 2。
4. **邮件发信 adapter 与 Cron 提醒档**（已定稿，内部实现，不属公开契约）：Resend 免费额度 + 可替换 adapter（`RESEND_API_KEY`；`MAIL_FROM` 默认 `GoMate <no-reply@gomate.live>`）。API Worker Cron `*/5 * * * *` 生成 `unformed` 与 `host_confirm_reminder`，并按租约领取投递（可重试失败退避重试、上限 6 次、提供方幂等键去重；无密钥时不领取、保持 `pending`）。发起人确认提醒默认 24h、2h 两档（窗口 `(2h,24h]` 与 `(0,2h]`），可用环境变量 `CONFIRM_REMINDER_STAGES`（逗号分隔小时，按升序形成窗口）配置。
5. **约束常数**（标题/描述/容量/正文上限、节流阈值）：本文给的数字为 Phase 1 默认值，实现集中在校验 schema，改动同步修订本文。
