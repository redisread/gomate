# GoMate 默认头像设计说明（winkfold Doodles）

默认头像契约，供 Web、原生宿主和后续头像上传功能参考。

## 1. 决策

- 选用开源 Winkfold 头像库的 **Doodles** 角色集作为所有用户的默认头像（Victor 2026-12-20 确认）。依赖 `@winkfold/avatars` 锁定精确版本 `2.5.0`（MIT，含角色美术素材，零依赖），只用 `/core` 的纯函数 `renderAvatarSvg`；不引入 React 包装、动效、互动或 hosted API。
- **由 API 现场生成 SVG**（`GET /v1/avatars/{seed}.svg`），不在前端打包：客户端打包 `/core` 约 540 KB / gzip 103 KB，单 pack 也约 317 KB / gzip 71 KB，会拖慢首屏；Worker 侧约 +103–110 KB gzip 可接受。
- 不做数据迁移：seed 取 `user_id`，`avatar_url` 为 `null` 的老用户与种子数据自动获得头像。

## 2. API

公开路由 `GET /v1/avatars/{seed}.svg`（不读 DB、不鉴权）。

| 项 | 约定 |
|---|---|
| seed | `user_id`。同时接受 Better Auth 默认的 32 位 `[A-Za-z0-9]` id 与 UUID；只作哈希输入，统一小写后渲染 |
| 渲染 | `renderAvatarSvg({ name: seed.toLowerCase(), variant: "doodles", shape: "circle", size: 64, motion: "off", interactive: false })`，确定性输出（同 seed 同字节、不同 seed 不同） |
| 200 | `Content-Type: image/svg+xml; charset=utf-8`、`Cache-Control: public, max-age=31536000, immutable`、`X-Content-Type-Options: nosniff` |
| 非法 seed | 400 `application/problem+json` `validation_failed` + `Cache-Control: no-store`（空、长度不符、含 `.`/`_`/`%2E`/`%2F`、后缀不是 `.svg`、截断 UUID 等）；原始 `/` 拆段路径 → 404 `not_found` |

- **为什么接受两种形态**：`apps/api/src/auth.ts` 的 `betterAuth(...)` 没有设置 `advanced.database.generateId`，Better Auth 1.7.31 默认生成 32 位随机 `[A-Za-z0-9]` id，只有显式 `"uuid"` 才用 `crypto.randomUUID()`；测试 fixture 与契约示例是 UUID。不要把 `generateId` 改成 `"uuid"` 来解决（只影响新注册，救不了已有账号）。
- **为什么要放宽**：CR 时发现原实现只接受 UUID，真实注册用户的 id 是 32 位字母数字，请求会 400 并永远回退首字——功能在真实账号上等于没生效。
- **实现**：Hono 不能给路径参数加字面 `.svg` 后缀，所以 OpenAPI 契约路径 `/v1/avatars/{seed}.svg` 用 `openAPIRegistry.registerPath` 手工注册，运行时路由 `/v1/avatars/{seed}` 设 `hide: true`，校验 `{seed}.svg` 并去掉后缀；`packages/api-client/contract/openapi.json` 快照包含公开路径。
- `/v1` 默认 `Cache-Control: no-store` 中间件改为：仅当响应未自带 `Cache-Control` 时写入（目前只有头像路由自带；错误响应仍是 `no-store`）。

## 3. 前端

- `packages/app/src/profile/avatar.ts`：`defaultAvatarUrl(origin, userId)` = `<origin>/v1/avatars/<user_id>.svg`；`avatarSrc(origin, userId, avatarUrl)` 优先级：非空 `avatar_url` → 生成的默认头像 URL → `null`（显示首字）。
- `packages/app/src/appearance/warm-ui.tsx`：`UserAvatar` 基于 NSH `<Avatar>`，以 `avatar_url` 或生成 URL 作为 `src`；`fallback` 保留暖色首字圆圈（按 `docs/design/warm-theme.md` 头像圆规则：普通用户 `bg-muted` + `text-foreground`，本人 `tone="self"` 为 `bg-primary` + `text-primary-foreground`）。图片加载失败或无 `user_id` 时显示首字。
- 替换 4 处现行头像位：活动成员列表（h-8）、私聊会话行（h-10，群聊保留「群」字圆圈）、我的页资料卡（h-10，self）、宽屏侧栏账户区（h-8，self）。屏蔽列表已下线，历史位置不再计入现行 UI。尺寸沿用原样式。
- 我的页 / 侧栏的本人头像：`userId = profile.user_id ?? session.id`，`avatarUrl = profile.avatar_url ?? session.image`。
- Web 上 `apiOrigin()` 取页面源，`/v1` 由 Web Worker 代理到 API。桌面与手机默认使用 `https://api.gomate.live`，两个宿主的 `capabilities.network.hosts` 均允许该域名。

## 4. CSP

- Web 默认头像走同源 `/v1/avatars/`，由 `apps/web/static/_headers` 的 `img-src 'self'` 覆盖。跨域 `avatar_url` 可使用 `https://api.gomate.live`，预览 API 域名和 `workers.dev` 不在跨域图片白名单内。

## 5. 不做（v1）

- 动效、点击互动、用户自选/上传头像、hosted API、DB 写入（`users.image` 保持 `null`）。
- Phase 2 上传头像后写 `users.image`（经 `Me.avatar_url` 暴露）；由于 `avatar_url` 优先，前端无需改动即可切到自定义头像。
- #54 随机生成头像复用同一 `GET /v1/avatars/{seed}.svg` 渲染：保存时 `users.image` 存 `/v1/avatars/<随机 seed>.svg`（响应边界展开为绝对 URL），`avatar_url` 优先展示该随机头像；恢复默认后回到 `avatar_url: null`，客户端按 `user_id` 回落到默认头像。

## 6. 风险与约定

- 该库很新（单人维护）：锁定 2.5.0、只用单个纯函数；升级版本或换 pack 前需接受头像外观变化。
- 缓存 URL 只含 seed、不含渲染器版本，且是 `immutable` 一年：将来若改渲染参数或换 pack，已缓存客户端会继续显示旧图。届时要么接受，要么在路径加版本段（如 `/v1/avatars/v2/...`，同步更新 openapi/测试/CSP）。
- 测试：API `apps/api/tests/avatars.test.ts` 覆盖两种 seed 形态、确定性、大小写不敏感、API 与 Web 两个入口公开可访问、各类非法输入；Web `apps/web/tests/avatars.test.ts(x)` 用 32 位字母数字 fixture，`avatar-test-entry.tsx` 探针配合 `failImages` 精确匹配断言组件请求的确切 URL。NSH headless 不完成图片加载，所以 headless 断言的是 URL 与首字回退；真实加载在 preview 用真实注册账号验收。
- `apps/api/vitest.config.ts` 设置 `fsModuleCache: false`：Vitest 5 缓存命中时会把整张模块图内联进发往 workerd 的单条 WebSocket 消息，引入 winkfold 后超出上限（`WebSocket protocol error 1009: Message is too large`）。仅影响测试配置（每个 worker 启动约 +1s），生产不受影响。
