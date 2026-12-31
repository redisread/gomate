# GoMate 工程总览

本文描述当前工作区结构和运行职责。组件职责不依赖某个具体版本号。

## 工作区

```text
gomate/
├── apps/
│   ├── api/       # Workers + Hono API、D1 迁移、领域模块与测试
│   ├── web/       # NSH Web、Workers Static Assets、同源 API 与地图代理
│   ├── mobile/    # NSH iOS / Android 宿主
├── packages/
│   ├── app/       # 共享 TSX 界面与流程
│   └── api-client/# OpenAPI 快照、生成类型与 HTTP transport
└── ext/gomate-native/ # 原生模块
```

`packages/app/src/` 按责任分为 `app/`、`appearance/`、`core/`、`guest-home/`、`local/`、`local-store/`、`navigation/`、`places/`、`poster/`、`profile/`、`screens/` 和 `stores/`。入口宿主不复制领域界面。

## 数据与运行

- Web 使用浏览器 IndexedDB 保存本地缓存和未登录偏好。Mobile 使用 SQLite，并把凭据交给原生安全存储。
- API 以 OpenAPI 快照作为客户端边界。客户端不导入 `apps/api` 源码或 Cloudflare bindings。
- Web 构建生成 Sunny Mates PWA shell，后处理校验 HTML、manifest、favicon、图标和 OG 元数据。
- Web Worker 通过同源 `/v1` 代理 API，通过同源 `/map` 入口和地图资源代理提供地点地图。
- `apps/api`、`apps/web` 和移动宿主分别构建与发布。发布顺序、审批、回滚和数据迁移规则见[发布和回滚](../release.md)。
