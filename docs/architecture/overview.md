# GoMate 架构总览

GoMate 的主线是 Web 与 Mobile（iOS / Android）。共享界面位于 `packages/app`，API 位于 `apps/api`，Web 和 Mobile 是独立宿主。

```text
Web / Mobile → packages/app + packages/api-client → apps/api → D1 / R2
     │                    │
     └── Web Worker 同源 /v1、/map 代理
```

## 模块

| 模块 | 责任 |
| --- | --- |
| [客户端与发现](client-discovery.md) | 五 Tab、游客首页、发现、地点、行程、消息与回跳 |
| [认证与权限](identity-access.md) | Web Cookie、原生 Bearer/Refresh Token、公开与私有权限 |
| [地区与地点](places.md) | 城市、地点列表、地点详情、坐标和地图嵌入 |
| [标签](tags.md) | 活动玩法类型、地点类型和公共标签 |
| [活动与报名](activities.md) | 活动状态、报名、确认、编辑和取消 |
| [站内通信](messaging.md) | 私聊、活动群、公告、已读和访问边界 |
| [正式通知](notices.md) | 站内通知、待发邮件和重复执行安全 |

## 边界

- D1 是身份、活动、报名、消息和通知事实的唯一权威。
- API 领域模块在同一个 Worker 内协作，不按模块拆部署，不把表级 CRUD 暴露给客户端。
- 公开 DTO 不暴露普通成员身份。私有请求每次重新检查会话与领域关系。
- 地点被活动引用后，关键导航字段不能原地迁移。确认活动会停止招募，退出不会自动重开。

工程结构见[工程总览](../engineering/overview.md)，产品体验见[设计总览](../DESIGN.md)，接口字段见[API 契约](../api-contract-phase1.md)。
