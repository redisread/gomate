# iOS 原生认证

公开入口与字段见[生成的 OpenAPI](https://gomate.live/api/docs)、[请求 schema](../src/contracts/native-auth.ts)及[实现](../src/server/routes/auth/native.ts)。权限、同源与写保护要求见 [API 与认证](../CODING_STANDARDS.md#api-与认证)。

## 兼容与恢复

- iOS 会话凭据只存入 Keychain，并按服务端 origin 隔离。
- 系统浏览器中的已存在会话不能直接授权原生会话。Google 原生登录绑定发起登录的客户端，兑换凭据只能使用一次；兑换成功但响应丢失时重新发起登录。
- Apple ID-token 登录路径不会自动保存撤销授权所需的 refresh token。保留 Apple 登录的账号 hook 与加密存储，升级 Better Auth 时核对这些条件。账号删除要在撤销 Apple 授权成功后才推进匿名化。媒体删除与恢复见[生产变更规约](prod-change-policy.md#媒体恢复边界)。
- Better Auth 账户 `issuer` 由服务端补齐。保留该字段是为了兼容现有 schema、注册确认及旧 Worker 回滚，不允许客户端输入。移除字段须按生产 schema contract 阶段单独评审。

## 部署配置

正式 Worker `gomate` 的受保护运行时需提供 `APPLE_CLIENT_ID`、`APPLE_TEAM_ID`、`APPLE_KEY_ID` 和 `APPLE_PRIVATE_KEY`。客户端 ID 使用 iOS Bundle ID，私钥使用 PEM 格式。

公开变量 `IOS_APP_ID` 使用 `TeamID.BundleID`。`/.well-known/apple-app-site-association` 据此为邮箱验证和密码重置页面声明 Universal Links。未配置时返回空关联目录，邮件仍可由 Web 处理。

这些值通过现有受保护环境配置，代码提交本身没有设置远程配置。实际配置与上线状态以受保护发布的验证结果为准。回滚前按目标 Worker 版本核对原生认证入口、既有会话与共享账号数据的兼容性。具体恢复步骤遵循[生产回滚规约](prod-change-policy.md#5-回滚与事故处理)。
