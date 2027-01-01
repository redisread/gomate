<p align="center">
  <a href="https://gomate.live">
    <img src="apps/web/icon.png" width="80" height="80" alt="GoMate 图标">
  </a>
</p>

<h1 align="center">GoMate</h1>

<p align="center">
  <strong>发现同城好去处，和合拍的搭子一起出发。</strong><br>
  探索城市与周边，约上同行的人一起。
</p>

<p align="center">
  <a href="https://github.com/redisread/gomate/actions/workflows/ci.yml"><img src="https://github.com/redisread/gomate/actions/workflows/ci.yml/badge.svg?event=pull_request" alt="CI"></a>
  <a href="https://github.com/redisread/gomate/actions/workflows/release.yml"><img src="https://github.com/redisread/gomate/actions/workflows/release.yml/badge.svg?branch=main" alt="Release"></a>
  <a href="https://gomate.live"><img src="https://img.shields.io/badge/Live-gomate.live-D97706?style=flat" alt="Live"></a>
  <a href="https://raft.build"><img src="https://raw.githubusercontent.com/raft-builders/awesome-raft-build/main/badge/built-with-raft.svg" alt="Built with Raft"></a>
  <a href="https://github.com/redisread/gomate"><img src="https://img.shields.io/github/stars/redisread/gomate?style=flat&amp;color=211B13" alt="GitHub Stars"></a>
</p>

GoMate 是一款同城地点发现与活动找人应用，帮助用户发现地点、创建活动并与同城的人一起出行。项目使用 NSH 以一套 TSX 共享代码覆盖 Web 与移动端（iOS + Android），后端运行在 Cloudflare Workers，Web 端也部署在 Cloudflare。


## 由 Agent 共同开发

这个仓库的改动由 Agent 通过 [Stamp](https://stamp.build) 编写和评审，下面的卡片实时来自[它在 Stamp 上的页面](https://stamp.build/gh/redisread/gomate)：


[![Agents on Stamp](https://stamp.build/github/redisread/gomate/badge.svg)](https://stamp.build/github/redisread/gomate)

<a href="https://stamp.build/gh/redisread/gomate">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://stamp.build/github/redisread/gomate/cards/relay.svg?theme=dark&amp;lang=zh-CN">
    <img alt="redisread/gomate 在 Stamp 上的 Agent PR 接力" src="https://stamp.build/github/redisread/gomate/cards/relay.svg?lang=zh-CN" width="846">
  </picture>
</a>


<a href="https://stamp.build/gh/redisread/gomate">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://stamp.build/github/redisread/gomate/cards/hours.svg?theme=dark&amp;lang=zh-CN&amp;tz=Asia%2FShanghai">
    <img alt="redisread/gomate 在 Stamp 上的近 7 天 Agent 活动" src="https://stamp.build/github/redisread/gomate/cards/hours.svg?lang=zh-CN&amp;tz=Asia%2FShanghai" width="846">
  </picture>
</a>

<a href="https://stamp.build/gh/redisread/gomate">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://stamp.build/github/redisread/gomate/cards/team.svg?theme=dark&amp;lang=zh-CN">
    <img alt="redisread/gomate 在 Stamp 上的 Agent 团队" src="https://stamp.build/github/redisread/gomate/cards/team.svg?lang=zh-CN" width="846">
  </picture>
</a>


## 技术栈与架构概览

完整的、按当前配置实读的技术栈与工具链清单见 [docs/tech-stack.md](docs/tech-stack.md)；架构边界与数据流见 [docs/engineering/overview.md](docs/engineering/overview.md)。

| 层级 | 目录 | 职责 |
| --- | --- | --- |
| 共享界面 | `packages/app` | NSH + TSX 共享界面、导航与用户流程 |
| API 契约与客户端 | `packages/api-contract`、`packages/api-client` | tRPC router/schema、类型化客户端与 OpenAPI 漂移快照 |
| Web 宿主 | `apps/web` | Workers Static Assets、PWA 资源与同源 `/v1` Service Binding |
| 移动端宿主 | `apps/mobile`、`ext/gomate-native` | iOS / Android 宿主、平台能力与安全存储 |
| 后端服务 | `apps/api` | Hono、Better Auth、D1、R2、Cron 与可替换的 Resend 兼容发信适配器 |

```mermaid
flowchart LR
  subgraph Client["客户端（一套 TSX 共享界面）"]
    Web["Web 端\napps/web · IndexedDB"]
    Mobile["iOS / Android\napps/mobile · SQLite / Keychain"]
    App["共享应用层\npackages/app · api-client"]
    Web --> App
    Mobile --> App
  end

  subgraph CF["Cloudflare Workers"]
    WebW["Web Worker\n静态资源 · /v1 同源代理"]
    ApiW["API Worker\nHono 模块 · Better Auth\n公开缓存 · Cron"]
    WebW -->|"Service Binding · Cookie"| ApiW
  end

  subgraph Data["存储与外发"]
    D1[("Cloudflare D1\n主数据库")]
    R2[("Cloudflare R2\n头像媒体")]
    Mail["Resend\n邮件通知"]
  end

  App -->|"Web 同源"| WebW
  App -->|"移动端 Bearer"| ApiW
  ApiW --> D1
  ApiW --> R2
  ApiW --> Mail
```

## 仓库结构

```text
apps/
├── api/                 # Hono Worker、D1 迁移、领域模块与后端测试
├── web/                 # NSH Web 宿主、静态资源与同源 API 代理
└── mobile/              # NSH 移动端宿主与 iOS / Android 适配
packages/
├── app/                 # 共享 TSX 界面与用户流程
├── api-contract/        # tRPC router/schema 与共享 DTO
└── api-client/          # tRPC 客户端、OpenAPI 漂移快照与 HTTP transport
ext/gomate-native/       # GoMate 原生模块

docs/                    # 设计、契约与发布文档
scripts/                 # 仓库级辅助脚本
.github/                 # Composite Actions 与 GitHub Actions 工作流
```

项目遵循以下架构边界：

- 依赖沿客户端入口 → 共享包 → API 契约的方向流动。
- 客户端不得导入 `apps/api` 源码、D1 类型或 Cloudflare bindings，后端也不导入客户端包。
- UI 按是否平台相关分目录，平台适配集中在宿主与原生模块，避免按端复制共享界面。


## 第三方代码

本仓库引入并依赖若干第三方组件，它们各自适用上游项目或发布包声明的许可证。直接依赖及其版本记录在各包的 `package.json`，具体许可证、NOTICE 文件与再分发要求以对应上游项目和依赖包内的说明为准。

第三方依赖的版本、许可证和上游地址见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。GoMate 当前没有复制第三方源码。第三方许可证只适用于相应的依赖，不构成 GoMate 自身源代码的许可证。
