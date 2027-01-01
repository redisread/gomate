# gomate-api：Cloudflare 后端

[工程总览](overview.md) · [客户端](gomate-client.md) · [API 契约](../../apps/api/README.md)

`apps/api` 是一个 Workers + Hono Worker。HTTP 路由、领域模块、D1 访问、定时任务和内部 Web 入口在同一部署中协作，模块是代码边界，不是独立服务。

## 绑定与职责

| 组件 | 职责 |
| --- | --- |
| Workers + Hono | `fetch` 入口、路由、schema 校验、Problem Details 和 `scheduled` 入口 |
| Better Auth | Web 会话、账号、验证和原生 token 兼容体系 |
| D1 | 用户、城市、地点、活动、报名、消息、通知和 token 的权威存储 |
| R2 | 用户头像等媒体对象，D1 保存有序引用 |
| Resend 兼容发信 adapter | 事务邮件抽象，失败不回滚业务事实 |
| Cron Triggers | 到期活动、待发通知和租约回收的重复安全扫描 |
| Cache API | 只缓存明确允许的公开读响应 |

## 目录

```text
apps/api/src/
├── worker.ts
├── http/          # app、路由、schema、Problem Details、认证错误
├── modules/       # activities、catalog、identity、locations、messaging、notices、avatars 等
├── db/            # Better Auth schema
├── auth.ts        # 会话与认证装配
├── cron.ts        # 定时扫描
├── mail.ts        # 发信适配器
├── throttle.ts    # 发送节流
└── scripts/       # OpenAPI、坐标、初始化与维护脚本
```

`packages/api-client/contract/openapi.json` 从后端 schema 导出。客户端只依赖这个契约，不导入后端实现。写入必须在同一裁决中检查资格、容量和版本，邮件和 Cron 只处理已提交事实。
