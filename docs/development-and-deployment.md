# 开发与部署

[返回项目介绍](../README.zh-CN.md)

## 快速开始

使用 [.node-version](../.node-version) 固定的推荐 Node.js 版本和 [package.json](../package.json) `packageManager` 固定的 pnpm 版本。

**1 · 获取代码并安装依赖。**

```bash
git clone https://github.com/redisread/gomate.git
cd gomate
pnpm install
```

**2 · 初始化本地环境。**

```bash
cp .dev.vars.example .dev.vars
pnpm init:worktree
```

初始化脚本会使用 `.dev.vars`，生成多语言数据，并向本地 D1 应用待执行的 migration。示例认证密钥仅供本地开发；发送邮件需要配置 `RESEND_API_KEY`，测试 Google 登录需要配置 `GOOGLE_CLIENT_ID` 和 `GOOGLE_CLIENT_SECRET`，这些集成本地均可选。凭据不要提交到 Git。

**3 · 检查环境并启动。**

```bash
pnpm env:check
pnpm dev
```

打开启动命令输出的地址。页面、认证与 `/api/*` 共用一个 Worker 和同一个 origin。

多个 checkout 并行开发或端口被占用时，使用 `pnpm dev:wt` 自动选择空闲端口。不同 worktree 默认共享本地 D1/R2 状态；需要隔离时，将 `GOMATE_LOCAL_STATE` 设置为独立的绝对路径。初始化方式和 OAuth 端口要求见[本地开发文档](local-dev-worktrees.md)。

## 本地开发

常用命令以 [package.json](../package.json) 为准。

**测试职责与精简原则。** 单元/组件测试验证用户可见行为和项目自己的合同，不重复穷举第三方库行为，也不把 CSS 类名当作实际布局证明。浏览器测试负责尺寸、溢出、键盘焦点、触屏和返回恢复；权限、人数并发、失败恢复和真实迁移约束保留在 HTTP/D1/Worker 边界。

翻译合同测试直接读取已发布 JSON，按共享枚举逐语言核对，缺少英文时不能被中文回退掩盖；一般 key 一致性和空值由 `i18n:validate` 负责。精简测试需说明删掉的是冗余断言还是不再承诺的行为，不能靠降低断言或增加重试次数处理失败。

方法参考：[Testing Library 指导原则](https://testing-library.com/docs/guiding-principles/)、[Playwright 自动重试断言](https://playwright.dev/docs/test-assertions/)；核对日期 2026-10-17。

**浏览器测试。** 首次安装 Chromium，准备本地数据后运行：

```bash
pnpm exec playwright install chromium
pnpm db:reset
pnpm test:e2e
```

`pnpm db:reset` 会删除并重建目标本地 D1 数据库，再加载参考与 seed 数据；执行前先停止所有共享该数据库的开发进程。用户由测试独立注册。浏览器测试使用本地资源，CI 使用隔离的 D1 数据库。

CI 模式使用 `pnpm test:e2e:ci`；交互式调试使用 `pnpm exec playwright test --ui --project=chromium`。

### PR CI 执行方式

以 [PR 工作流](../.github/workflows/ci.yml)及[分类与聚合回归](../scripts/ci-workflow-policy.test.mjs)为准。纯文档分类必须核对触发事件固定的 base/head 差异及 CI 实际检出的合并树，检查重命名前路径和文件列表完整性。无法完整证明仅涉及文档时执行全量验证，API 失败时阻止通过。每个以 `main` 为目标的 PR 都应产生必需的 `validate` 结论，失败、取消、缺失结果和意外跳过均阻止通过。

纯文档路径包括两份 README 及工作流明确列出的非产品文档。轻量任务使用 Node 检查 Git 已跟踪的 Markdown 中的相对链接与章节锚点，扫描未改动的文档以发现删除或改名后遗留的引用。`validate` 要求该任务成功且应用任务按规则跳过。产品内容、应用、依赖和 CI 改动仍执行全量门禁，由已有的 `checks` 任务执行同一链接检查。本地可运行 `node scripts/check-doc-links.mjs`。

全量任务在检出后调用[共享工具链 Action](../.github/actions/setup-toolchain/action.yml)。各任务仍分别安装锁定依赖，E2E 分片在各自的容器和 D1 中运行。

比较 CI 优化同时记录从运行创建到 `validate` 完成的 PR 等待时间、job 排队与执行、总 runner-minutes、首次通过率和缓存命中。重跑使用对应 attempt，依赖就绪前的等待单列。不同版本样本与同版本对照分别统计，保留失败及取消样本。

<details>
<summary>本地管理员与故障排查</summary>

本地注册账号后，可提升为管理员以访问地点与 Region 管理功能：

```bash
pnpm db:promote-admin --email admin@test.com
```

脚本仅修改本地 D1，传入 `--env` 或 `--yes` 会被拒绝。生产权限变更必须使用受保护环境并经过显式审批。

启动或测试异常时，先运行 `pnpm env:check`：

| 问题                    | 处理方式                                                      |
| ----------------------- | ------------------------------------------------------------- |
| 5432 端口被占用         | 停止占用进程，或使用 `pnpm dev:wt`                            |
| 缺少 `.dev.vars`        | 复制 `.dev.vars.example` 并配置本地值                         |
| 本地 D1 未初始化        | 运行 `pnpm init:worktree`；仅在需要重置时使用 `pnpm db:reset` |
| 缺少 Chromium           | 运行 `pnpm exec playwright install chromium`                  |
| Cloudflare 命令要求认证 | 运行 `pnpm exec wrangler login`                               |

如果问题仍然存在，请[提交 Issue](https://github.com/redisread/gomate/issues)，附上复现步骤与脱敏后的诊断输出。

</details>

## 部署

已审核 PR 合并到受保护的 `main` 后，由 Cloudflare Workers Builds 发布。配置、权限、手动核对步骤及回滚见[生产变更规约](prod-change-policy.md)。

## 依赖兼容边界

- 工具链以 [.node-version](../.node-version)、[package.json](../package.json) 与[精确锁定版本](../pnpm-lock.yaml)为准。生产工具链优先 Node LTS。仓库固定版本的变更不能证明 Workers Builds 环境已同步，核对受保护构建日志。
- TypeScript 升级同时核对 Astro check 与 typescript-eslint 的 peer 范围，不能强制安装绕过。Astro 模板验证需要 `pnpm check`，不能由 tsc 代替。
- 对已知漏洞使用 [pnpm overrides](../pnpm-workspace.yaml) 的最小兼容覆盖。上游锁到安全版本后可移除，调整须通过生产依赖审计及应用/Worker 回归。
- React Compiler 或其额外规则须单独评审。采用前验证 SSR 初始化、外部状态同步和 ref 生命周期。

## 性能与异步方案选型

这些方案按瓶颈与一致性需求选择，不要求默认引入。当前能力以[Worker 配置](../wrangler.jsonc) 为准。

| 候选方案          | 适用条件                                       | 设计与验收要点                                                                                                                                                                 |
| ----------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| KV 路由元数据副本 | 读多写少、非敏感、允许延迟生效且可重建的数据   | 定义权威来源、键与版本、更新失效、陈旧窗口及缺失/损坏时的有界回源。即时授权和会话撤销不能依赖最终一致副本；用命中率、D1 回源率及尾延迟证明收益。静态代码路由无需额外远程查询。 |
| 数据库聚合预计算  | 查询计划与扫描行数证明聚合昂贵，且业务允许延迟 | 定义统计口径、水位、刷新频率、索引和过期展示；采用幂等分批更新，覆盖任务重叠、漏跑、删除与修正，提供重算、对账和失败告警。                                                     |
| 队列与最终一致性  | 可延迟的通知或派生处理，需要削峰或故障隔离     | 定义用户可见的处理中状态；按投递保证设计去重、版本检查、重试预算、死信和重放。数据库提交与投递需要可靠衔接时，评估同事务 outbox；补齐生产/Preview 隔离、写保护及保留策略。     |

负载测试记录数据规模与分布、读写比例、热点、并发、突发和冷/热缓存；测试前确定吞吐、p95/p99、错误率和资源预算，按场景采集 D1 扫描行数、Worker CPU、缓存命中率或队列延迟。保留版本、环境和数据规模，用同一负载对比优化前后结果。默认使用隔离环境，生产压测必须按生产规约明确授权范围、限流、停止阈值和恢复方案。

采用具体平台能力前，重新核对官方的 [KV 一致性与缓存](https://developers.cloudflare.com/kv/concepts/how-kv-works/)、[Queues 投递保证](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)及[队列顺序](https://developers.cloudflare.com/queues/reference/how-queues-works/)，并验证项目场景。
