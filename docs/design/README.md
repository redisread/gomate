# 设计规范

这里保存 GoMate 仍在生效的页面、主题和交互设计约定。实现或修改相关功能前，先阅读对应文档，并在行为或视觉约定变化时同步更新文档与测试。

- [关于我们页](about.md) — `/about` 的入口、布局、文案和无障碍要求
- [默认头像](default-avatar.md) — 默认头像 API、前端回退和缓存契约
- [游客首页](guest-home.md) — 未登录发现页与宽屏游客首页
- [宽屏地点布局](places-desktop.md) — Web 宽屏 `/places` 的主从布局和选中同步
- [我的资料页](profile.md) — 只读资料页、编辑态和账号设置
- [分享海报](share-poster.md) — 海报渲染器冻结约定和 golden 防回归规则
- [暖色主题](warm-theme.md) — 全产品颜色、形状、组件和无障碍 token
- [Liquid Glass](liquid-glass.md) — Mobile 原生玻璃材质的范围、tint、边缘、性能与可访问性规范

`packages/app/theme.json` 是主题颜色与圆角 token 的唯一实现来源。设计文档描述产品约定，代码和测试是行为细节的最终验证来源。
