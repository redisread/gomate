# gomate-client：共享客户端工程

[工程总览](overview.md) · [产品架构](../architecture/overview.md) · [设计总览](../DESIGN.md)

`packages/app` 提供共享 TSX 界面、导航、状态 stores 和平台能力接口。`apps/web` 与 `apps/mobile` 只负责宿主、构建和平台适配。

## 目录责任

```text
packages/app/src/
├── app/          # 应用装配、生命周期与平台 host
├── appearance/   # 主题、暖色 token、头像与共享视觉组件
├── core/         # 文案、消息、共享类型和工具
├── guest-home/   # GuestHome 编排、游客抽签和桌面游客 Chrome
├── local/        # 本地偏好与本地缓存接口
├── local-store/  # Web IndexedDB / Mobile SQLite 的存储适配
├── navigation/   # 路由和页面跳转
├── places/       # 筛选规则、地理工具与地图辅助
├── poster/       # 分享海报布局与导出
├── profile/      # 资料、账号和外观流程
├── screens/      # 共享页面
└── stores/       # 会话、目录、发现、地点、活动、消息和通知状态
```

## 宿主边界

Web 使用 HTTP transport、IndexedDB 和 Web Worker。同源 `/v1` 代理处理 Cookie，同源 `/map` 资源处理 MapLibre。Mobile 使用 API transport、SQLite 和原生安全存储。平台差异通过 host 或 adapter 传入共享界面，不在页面中复制业务规则。

登录、加入、发送消息和报名状态由 API 裁决。客户端在回跳、前台恢复和操作超时后重新读取事实，不把本地状态当作权限证明。
