# 性能验收

目标是让内容尽早出现，并让连续操作、失败和恢复保持清楚、稳定。LCP ≤ 2.5 秒、INP ≤ 200ms、CLS ≤ 0.1 为目标，桌面与移动分别评估。真实用户验收采用第 75 百分位；本地实验不能替代线上数据。[Web Vitals 定义](https://web.dev/articles/vitals)

## 可重复的本地测量

1. 按[本地开发](local-dev-worktrees.md)准备隔离 D1、示例配置与专用端口；使用项目固定的 Node/pnpm。确认 HTML 来自构建产物，不含 `/@vite/client`。
2. 用 `pnpm exec astro build` 构建，再通过 `wrangler dev --config dist/server/wrangler.json --persist-to "$GOMATE_LOCAL_STATE" --port 5439 --var APP_URL:http://127.0.0.1:5439` 启动。不要连接共享生产数据的 Preview 做写入实验。
3. 执行 `PERF_ORIGIN=http://127.0.0.1:5439 node scripts/measure-browser-performance.mjs .lighthouseci/baseline.json`。修改并重建后，以相同数据库、外部资源、端口和负载输出另一个文件。
4. 比较各页面/视口三次样本的中位数，同时检查错误、HTML 内容、JS 传输量和长任务；测量期间不并行运行构建、测试或修改数据。改动后不得只报告改善项目，需说明退化和取舍。

页面范围、设备模拟和网络参数以[测量脚本](../scripts/measure-browser-performance.mjs)为准。它隔离应用开销，不能验证真实图片 CDN、地区网络或 Safari 性能。队伍列表为空时，必须补测有代表性队伍数据的场景。

局部采样的布局偏移总和不等于正式 CLS session-window 算法，脚本也不测 INP。使用真实用户数据或专门的交互观测补齐。实验数据与负载记录在 PR 中。缺少代表性用户数据时也不能把功能精简视为转化率提升证据。

对地图、随机抽样、模糊搜索和总数查询，按实际数据规模记录查询计划、扫描量与尾延迟。依据[性能与异步方案选型](development-and-deployment.md#性能与异步方案选型)验证方案收益及成本。

## 交互与兼容性

- 快速搜索、连续点击、旧请求晚返回、离线、超时、错误重试、前进/后退及刷新；旧内容必须带更新或失败反馈。
- 模态层打开、退出中重开、菜单切到另一个弹窗、取消动画，以及 reduced-motion 运行中切换；焦点、滚动锁和背景交互均恢复。
- 中英文、键盘、深浅主题及 320/390/768/1024/1440px 视口；不得把 viewport 或 WebKit 模拟称作 iPhone/Safari 真机验收。
- 桌面 Chrome/Edge/Safari、iPhone Safari/Android Chrome 为验收矩阵；当前环境不能执行的浏览器单独列明。核心流程不依赖原生 View Transitions，装饰效果可以退化。[跨文档转场](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@view-transition)、[Motion 无障碍](https://motion.dev/docs/react-accessibility)

可用 `pnpm exec playwright test --project=webkit` 运行关键流程的 WebKit 回归，或 `pnpm exec playwright test e2e/performance-experience.spec.ts --project=chrome` 使用已安装的 Google Chrome；先安装对应浏览器，并配置隔离测试服务。 原生触摸滑动注入使用 Chromium CDP，仅在 Chromium/Chrome 执行；WebKit 会明确跳过该项，鼠标拖动与键盘仍在 WebKit 验证，不能据此声称 Safari 触屏滑动已验收。

主要交互回归见 [Playwright 性能体验测试](../e2e/performance-experience.spec.ts)。模拟设备和浏览器引擎结果不能代替真实设备验收。
