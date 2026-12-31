# @gomate/app

`@gomate/app` 是 GoMate 的 NSH TSX 共享界面与业务流程包，由 Web 和移动端宿主复用。它只依赖 `@gomate/api-client`，不依赖任何 `apps/*` 源码、D1 类型或 Cloudflare bindings。

## 目录结构

`src/` 按功能域组织，每个域在自身目录内保持聚合入口（`index.ts` 或主模块）：

- `src/App.tsx`：应用根组件，组合生命周期、路由与宿主能力，并重导出常用 UI 原语（`BrandMark`、`PlaceCover`、`UserAvatar`、`warmHoverPrimary`）。
- `src/app/`：应用装配层——API 封装（`api.ts`）、生命周期（`app-lifecycle.ts`）、路由装配（`app-routing.ts`）、视图与控制器（`app-view.tsx`、`app-controller.tsx`）、账号/内容协调器、原生登录（`native-auth.ts`、`native.tsx`）与平台边界（`platform.ts`、`runtime.ts`）。
- `src/core/`：跨域类型、文案、格式化、偏好、活动表单与通用调度（`types.ts`、`messages.ts`、`format.ts`、`preferences.ts`、`activity-form.ts`、`lifecycle-scheduler.ts`）。
- `src/appearance/`：外观主题、节日装饰与共享暖色 UI 原语（`themes.ts`、`appearance.ts`、`appearance-campaigns.ts`、`appearance-snow.ts`、`festive.tsx`、`warm-ui.tsx`、`AppearancePage.tsx`）。
- `src/guest-home/`：游客首页——`GuestHome.tsx` 负责编排与布局，`GuestCards.tsx`（卡片）、`GuestChrome.tsx`（顶栏/加入横幅/页脚）、`GuestDrawPanel.tsx`（抽签面板）、`guest-icons.tsx`（共享矢量图标）与 `guest-home.ts`（色板与纯函数）。
- `src/navigation/`：路由解析（`routes.ts`）、窄屏手势（`narrow-gestures.ts`、`narrow-gesture-controller.ts`）与标签栏数据（`tabs.ts`、`native-tabbar.ts`）。
- `src/places/`：地点发现筛选（`discover-filters.ts`、`place-filters.ts`）、地理工具（`geo.ts`）与地图嵌入（`place-map.ts`）。
- `src/poster/`：分享海报——数据模型（`poster.ts`）、纯文本/排版计算（`poster-layout.ts`）、Canvas 绘制与 PNG 编码（`poster-canvas.ts`）、预览弹层（`poster-dialog.tsx`）、导出适配（`poster-export.ts`、`poster-export-native.ts`）与二维码（`qr.ts`）。
- `src/profile/`：默认头像与个人展示辅助（`avatar.ts`、`avatar-image.ts`、`people.ts`）。
- `src/screens/`：按页面拆分的共享屏幕与 UI 原语（含 `AboutPage.tsx`、`PlacesScreen.tsx` 等）。
- `src/stores/`：各页面与业务域的状态存储（`auth.ts`、`discover.ts`、`places.ts`、`sharing.ts` 等）。
- `src/local/`：本地缓存与本地生命周期协调（`local-cache.ts`、`local-lifecycle.ts`）。
- `src/local-store/`：Web 和移动端共用的本地存储、outbox 与同步抽象及契约测试（协议保护范围，改动需单独评审）。

## 平台边界

Web 和移动端宿主分别提供网络地址、运行时认证、存储和海报导出能力。共享包通过明确的宿主参数和 `@gomate/api-client` 调用业务 API，业务事实由后端裁决。

原生端当前使用应用内邮箱密码接口 `/v1/auth/native/sign-in` 与 `/v1/auth/native/sign-up`。旧的浏览器 OAuth `/login?oauth_query` 与 `/consent` 前端链路已下线，OAuth token 刷新与撤销仍由原生运行时直接调用 API。

## 出口

`package.json` 只暴露宿主与测试需要的稳定功能域入口；域内文件不单独作为子路径导出：

| 子路径 | 入口 | 内容 |
| --- | --- | --- |
| `.` | `src/App.tsx` | 应用根组件与常用 UI 原语 |
| `./native`、`./platform` | `src/app/native.tsx`、`src/app/platform.ts` | 原生应用内认证与宿主平台能力 |
| `./core` | `src/core/index.ts` | 类型、文案、格式化、偏好、活动表单、调度 |
| `./appearance` | `src/appearance/index.ts` | 主题、节日装饰、外观活动 |
| `./guest-home` | `src/guest-home/index.ts` | 游客首页（`guest-home.ts` 的色板与纯函数导出） |
| `./navigation` | `src/navigation/index.ts` | 路由、窄屏手势、标签栏数据 |
| `./places` | `src/places/index.ts` | 地点筛选、地理工具、地图嵌入 |
| `./place-detail` | `src/screens/PlacesScreen.tsx` | 地点详情屏 |
| `./poster` | `src/poster/poster.ts` | 海报模型、布局与渲染公共导出 |
| `./profile` | `src/profile/index.ts` | 头像与个人展示辅助 |
| `./stores` | `src/stores/index.ts` | 状态存储 |
| `./local` | `src/local/index.ts` | 本地缓存与生命周期 |
| `./local-store` | `src/local-store/index.ts` | 本地存储、outbox 与同步 |

改动共享界面时，请同时运行对应的 Web / Mobile 检查和测试，并遵守根目录 [AGENTS.md](../../AGENTS.md) 的依赖方向、契约先行与测试约定。
