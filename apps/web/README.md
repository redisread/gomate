# @gomate/web

`apps/web` 是 GoMate 的 NSH Web 宿主与 Cloudflare Worker（`gomate-v2-web`）。入口 `App.tsx` 只负责 `mount(GoMateApp)`，共享界面在 `packages/app`，HTTP 传输在 `packages/api-client`。

## 路由与缓存规则

| 请求路径 | 处理方式 |
| --- | --- |
| `/v1`、`/v1/*` 与 OAuth 发现路径 | 通过 `API` Service Binding（`WebEntry`）原样透传。使用 `redirect: "manual"`，保留 Cookie、`Set-Cookie`、`Origin`、`Authorization` 与 `X-Request-Id`。 |
| `/map`、`/map/*`、`/map/tiles/*`、`/map/fonts/*` | 独立地图页面与 OpenFreeMap 同源代理。地图页面使用严格 CSP，哈希 bundle 使用长期缓存，瓦片和字体由 Worker 边缘缓存。 |
| `/.well-known/apple-app-site-association`、`assetlinks.json` | 通过 `ASSETS` 精确静态资源直出，使用 `no-cache`。AASA 响应补充 `application/json`。当前内容是占位文件，待签名信息确定后填入。 |
| 其他已生成静态资源 | 由 Workers Static Assets 直接返回。内容哈希的 NSH 与地图 bundle 使用 `immutable`，`/`、`/index.html`、`manifest.webmanifest` 和 `/.well-known/*` 使用 `no-cache`。 |
| 未命中路径 | 仅 `GET` / `HEAD`、末段无 `.` 且 `Accept` 包含 `text/html` 时回退 `/index.html`，其余返回 404 Problem Details。 |

`wrangler.jsonc` 使用 `not_found_handling: "none"` 和 `run_worker_first` 路径数组，让 API、关联文件、地图入口和未命中路径进入 Worker。普通静态资源直接由边缘处理。

`static/_headers` 提供 `nosniff`、`Referrer-Policy` 与安全头。主站 CSP 使用 `connect-src 'self'`，图片来源包括同源资源、`blob:`、`data:`、生产 API、GoMate COS 和 Unsplash。地图页面使用独立 CSP，只允许同源脚本、样式、图片、连接和 Worker。

## PWA 与构建后处理

- `nsh.json` 使用 `icon.png` 作为图标源，源文件为 Sunny Mates 风格的 `icon.svg`。NSH 生成多尺寸 favicon、主屏图标与 manifest 图标。
- `scripts/build.mjs` 校正并校验 `<html lang="zh-CN">`、`color-scheme=light dark`、浅色 `#FBF4E5` 与深色 `#1A1612` 两组 `theme-color`、iOS 主屏 meta、`favicon.ico` / `favicon.svg`、OG/Twitter Card 标签和 512px maskable manifest 图标。
- 构建脚本同时打包并校验 `/map` 的内容哈希 JS、CSS 与 Worker 文件，失败即中断。运行时仍支持外观偏好与深色主题。
- Web 端提供邮箱登录、注册、`?next=` 回跳、邮箱验证和密码重置。原生端在 App 内完成登录与注册。

## 本地命令

需要 NSH v0.11.0，并在仓库根目录安装 Web 组件：

```bash
pnpm install
nsh component add web
cd apps/web
nsh check
pnpm test
pnpm run build
```

本地多 Worker 调试需要同时准备 API Worker。Web 预览配置绑定 `gomate-v2-api-preview` 的 `WebEntry`：

```bash
pnpm exec wrangler dev --env preview -c wrangler.jsonc -c <api-wrangler-config> --port 8799 --ip 127.0.0.1
pnpm run deploy:preview
```

## 环境与部署

| 环境 | Web Worker | 地址 | API Service Binding |
| --- | --- | --- | --- |
| 正式 | `gomate-v2-web` | `https://gomate.live` | `gomate-v2-api#WebEntry` |
| 预览 | `gomate-v2-web-preview` | `https://web-preview.gomate.live` | `gomate-v2-api-preview#WebEntry` |

合入 `main` 后，生产流水线按变更范围发布 API 与 Web。预览通过独立的 `Deploy Preview` workflow 按需触发，给同仓 PR 添加 `preview` label 或手动指定 ref，获得 `preview` 环境审批后按 API → Web 顺序部署。完整的版本选择、环境审批、手动回退和兼容性要求见[发布和回滚](../../docs/release.md)。

预览环境手动回退：

```bash
pnpm --filter @gomate/api exec wrangler deploy --env preview --config wrangler.jsonc
pnpm --filter @gomate/web exec wrangler deploy --env preview --config wrangler.jsonc
```

生产凭据只配置在对应的 GitHub Environment。生产部署仅允许从 `main` 执行，不使用仓库级部署密钥。
