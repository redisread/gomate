# AGENTS.md

如果你是加入 Gomate 工作的新 Agent ，在接触代码之前请先阅读 docs/new-agent-landing.md 。

Agent 在本仓库工作的约定。改动前先读 [README.md](README.md) 与相关设计文档。


## MCP 和 Skills 参考

**MCP**：
* cloudflare-api mcp：直接检查和管理 Cloudflare 资源，不需要手动打开 Cloudflare 控制台。
* Cloudflare Documentation MCP： 参考 Cloudflare 相关技术文档获取对应技术栈的最佳实践。
* doop：用来进行 UI 设计

**Skills**：
* better-layout/better-ui: 设计更好的布局和 UI

## 工作区约定

- 包归属：`apps/api`（Hono Worker）、`apps/web` / `apps/desktop` / `apps/mobile`（宿主与平台 adapter）、`packages/app`（共享 NSH TSX 界面与流程）、`packages/api-client`（OpenAPI 快照、生成类型与薄 HTTP 客户端）。
- 依赖方向：三个客户端入口 → `packages/app`、`packages/api-client`；`packages/app` → `packages/api-client`。客户端不得导入 `apps/api` 源码、D1 类型或绑定；后端不导入客户端包。
- 界面按「是否平台相关」分目录，不按端分目录；不要为某一端复制 UI。
- 分享海报渲染器是冻结区（任务 #85）：固定暖色「号外头版」品牌样式，不读运行时主题/深色/圣诞换色，不在 `poster-layout.ts` / `poster-canvas.ts` / `poster-dialog.tsx` 新增平台或主题分支；新平台只改 `poster-export-*.ts` 适配层；新视觉/布局需求先评审。改动前先读 `docs/design-share-poster.md`，并同步更新 golden 快照。
- 契约先行：接口变更同步更新 `packages/api-client/contract/openapi.json`、客户端与共享夹具；由后端 schema 导出，不手改生成类型、不依赖后端源码。
- 业务事实以后端为准：权限、名额、状态只在后端裁决；客户端不缓存权限/名额，不信任 `viewer` 结果。
- 不提交密钥、`.dev.vars`、令牌或真实用户数据；日志与错误不记录令牌、邮箱或消息正文。
- 本地命令使用预览/本地绑定；`apps/api` 默认 `wrangler.jsonc` 指向生产，本地验证必须显式使用本地或 preview 配置与 `--local`；不要对生产 D1/R2/KV/Worker 执行未经授权的写入或部署。

## 验收截图与报告

- 验收截图与报告默认留在PR 说明中，不提交进仓库。带上变更前和变更后的 UI效果截图 比对表格.

## 构建与任务图（Turborepo）

- 根脚本 `pnpm typecheck / lint / test / build / openapi:check` 都经 `turbo run` 执行，任务图与 `inputs`/`outputs` 声明在根 `turbo.json`。新增任务或包脚本时同步在 `turbo.json` 声明；跨包输入（如 `packages/app/**`、`packages/api-client/**`、契约快照）必须写进相关任务的 `inputs`，文档改动（`**/*.md`）不计入缓存输入。
- `apps/desktop`、`apps/mobile` 只由 `native` job 的 `nsh check` / `nsh test` 覆盖，根脚本用 `--filter` 排除，不进 workspace 的 turbo 任务图。
- CI 的 `workspace` job 在 PR 上用 `turbo run … --filter=...[base]` 只跑受影响包及其依赖方（push 到 main 全量），任务结果从 `.turbo/cache` 恢复（actions/cache）；纯文档改动不运行 workspace 的 typecheck/lint/test/build 任务（OpenAPI 快照检查仍照常执行）。`@gomate/web` 的 nsh 任务需要 `PATH` 里的 `nsh` 与 `HOME` 下的 `~/.nsh`（见 `turbo.json` 的 `globalPassThroughEnv`）。
- 本地缓存默认在仓库根 `.turbo/cache`（已 gitignore）；跨 worktree 共享可设 `TURBO_CACHE_DIR`（例如 `export TURBO_CACHE_DIR="$HOME/.cache/gomate-turbo"`）。

## 未使用代码与依赖检查（knip）

- 根 `knip.json` 适配 NSH 约定（`App.tsx`、`app-test-entry.tsx`、`*.test.tsx` 等作为入口，`ignoreDependencies`/`ignoreBinaries` 只放宽 NSH 虚拟依赖与 `nsh.json` 清单里的原生模块：`nsh`、`cloudflare`、`gomate-native`）。原生模块的 TypeScript 声明由 `nsh check` 生成在各自 `.nsh/` 里，本地跑过 `nsh check` 后能解析、全新 CI checkout 的 `workspace` job 里不能，所以 `knip` 脚本带 `--no-config-hints`，避免配置提示随本机 `.nsh` 是否存在而漂移。新代码不要留下未使用的文件、导出或依赖；本地用 `pnpm knip` 自检。
- CI 的 `workspace` job 通过 turbo 任务 `//#knip` 执行 knip（输入覆盖全仓 tracked 文件，排除 `**/*.md` 与 `docs/**`；PR 上根包始终纳入，所以涉及任意包源码都会真实执行，纯文档改动按缓存命中跳过）；确属 NSH 约定或虚拟依赖的，在 `knip.json` 写明原因后再忽略，不要为过检查改动公共契约行为。

## 原生构建与 Rust 工具链

- 本机编译 Rust / 原生宿主统一使用 [huacnlee/cargo](https://github.com/huacnlee/cargo)（官方 Cargo 的 fork：多个 worktree / agent 共用构建缓存、自动清理、磁盘占用有上限），不再使用官方 rustup 自带的 Cargo。适用于 `ext/gomate-native` 的 `cargo test|build|check|fmt`，以及 `apps/desktop`、`apps/mobile` 的 `nsh check|test|package`（底层调用 cargo）。
- 安装（每台开发机一次，不需要 sudo）：`curl -fsSL https://huacnlee.github.io/cargo/install.sh | sh`，然后确认 `cargo -V` 输出包含 `huacnlee/cargo`。安装器会把 `~/.cargo/bin/cargo` 换成 fork（原 rustup 入口备份为 `cargo.rustup`）、关闭 rustup 自动自更新并安装守护（macOS LaunchAgent `com.github.huacnlee.cargo-guard`）；`cargo +nightly`、`rust-toolchain.toml`、`cargo fmt` 与 rustup 管理的 `rustc` / `rustfmt` 照常可用。卸载：`sh install.sh --uninstall`。
- 升级到最新版：重跑同一条安装命令（`curl -fsSL https://huacnlee.github.io/cargo/install.sh | sh`）即可原子替换为最新 release（`cargo.rustup` 备份不动，守护改为指向新二进制），之后 `cargo -V` 末尾的 `huacnlee/cargo <版本>` 应与 [releases](https://github.com/huacnlee/cargo/releases) 最新 tag 一致。建议本机保持最新（例如 `v0.103.0-4` 修复了多个项目并行编译时共享依赖互斥、严重拖慢编译的问题）；共享构建机上更新前先确认没有正在进行的 cargo 构建（无 `/tmp/gomate-mac.lock`）。
- CI 的 `native (macos-arm64)` job 是一次性 runner，保持官方 rustup Cargo；Rust 编译用 sccache（GitHub Actions 缓存后端）加 `~/.nsh`（`nshms`、`builds`）与 cargo registry 缓存复用，并把 nsh 的 Cargo 目标目录（`apps/*/.nsh/rust`、`apps/*/target`、`ext/gomate-native/target`）打成单个 `nsh-target-cache.tar.zst` 归档按精确 key 缓存（key 含 rustc/nsh 版本及全部 Rust 输入，Rust 源码或配置变化会 miss 并完整重建；恢复时先 touch 生成的 `.nsh/rust` 再 touch target 文件，让 Cargo 认为产物新于输入）。`nsh check` / `nsh test` 若改写了受跟踪文件（如 `apps/*/nsh.lock`），CI 会失败并要求提交解析后的锁文件。
- CI 的 `changes` job 识别纯文档改动（`*.md`、`docs/**`，含重命名前的路径）：只有文档变化时跳过 `native` job，`workspace` 照常运行；文件列表为空、API 失败或无法比较的 push 会保守地运行 `native`。过滤逻辑与离线测试在 `.github/scripts/native-needed.sh`、`.github/scripts/native-needed.test.sh`，`changes` job 会先跑测试。未签名的 iOS 冒烟打包（`nsh package --target ios`）不在 PR CI 中，改由 `native-nightly.yml` 每晚 18:00 UTC 与手动触发执行，打包后同样检查受跟踪文件漂移。
- 共享构建机（Victor 的 Mac）同一时间只允许一个人跑本机测试或原生编译：开始前用 `mkdir /tmp/gomate-mac.lock` 占锁并写入 owner 文件，结束立即 `rm -rf /tmp/gomate-mac.lock`；占不到就等待或直接看 CI 结果；原生编译一律带 `CARGO_BUILD_JOBS=4`。

## 代码风格

- TypeScript strict；遵循根 `tsconfig.base.json`。
- 格式化统一用 dprint（根 `dprint.json`：`@dprint/biome` + `@dprint/json` 插件，版本锁定；`lineWidth: 100`、2 空格缩进、LF、双引号）。pre-commit hook（lefthook，`lefthook.yml`）会自动对暂存文件运行 dprint 并重新加入暂存区（`stage_fixed`）；首次 clone 或新建 worktree 需先在仓库根运行 `pnpm install` 才会安装 hook，手动全量格式化用 `pnpm fmt`。CI 的 `workspace` job 始终运行 `pnpm fmt:check` 兜底（不随受影响过滤跳过）。`docs/**`、`AGENTS.md`、`packages/api-client/contract/openapi.json`、`pnpm-lock.yaml` 与生成目录不参与格式化；不要手改格式或绕过 `fmt:check`。首次全仓格式化的 commit hash 记录在 `.git-blame-ignore-revs`，可用 `git config blame.ignoreRevsFile .git-blame-ignore-revs` 让 `git blame` 跳过它。
- 保持简单、可读、可维护；修改后运行相关检查（`pnpm typecheck`、`pnpm lint`、`pnpm test`）与契约导出比对。
- 术语：UI 文案以设计稿 product-ui 为准（「活动」不写「场次」，空位写「还空着 N 个位」不用「余位」），DTO 与错误码使用稳定英文 code。



## 环境要求与快速开始

开发环境需要以下工具。

- Node.js 22 或更高版本
- pnpm 11，版本由根目录 `package.json` 的 `packageManager` 固定
- NSH v0.11.0，安装后执行 `nsh component add web`
- 仅在编译原生宿主或 `ext/gomate-native` 时需要 Rust stable 与 [huacnlee/cargo](https://github.com/huacnlee/cargo)，安装和使用方式见 [AGENTS.md](AGENTS.md)

在仓库根目录执行：

```bash
pnpm install
pnpm --filter @gomate/api exec wrangler d1 migrations apply DB --local --config wrangler.jsonc
pnpm --filter @gomate/web build
```

完成本地 D1 初始化和 Web 构建后，在两个终端分别启动 API 与 Web 宿主：

```bash
pnpm --filter @gomate/api dev
pnpm --filter @gomate/web dev
```

完成安装后，可以运行基础检查：

```bash
pnpm typecheck
pnpm lint
pnpm test
```

API 的本地绑定、预览部署与安全注意事项见 [apps/api/README.md](apps/api/README.md)。移动端宿主与原生能力配置见 [apps/mobile/README.md](apps/mobile/README.md)。

## 常用命令

根命令由 [Turborepo](https://turborepo.com) 按 `turbo.json` 的任务图调度并缓存结果。根命令排除 `apps/desktop` 与 `apps/mobile`，移动端检查单独执行。跨 worktree 共享 Turbo 缓存时可以设置 `TURBO_CACHE_DIR`。

```bash
pnpm typecheck       # 类型检查
pnpm lint            # 代码检查
pnpm test            # API、Web 与共享包测试
pnpm build           # API 与 Web 构建
pnpm fmt             # 格式化
pnpm fmt:check       # 检查格式
pnpm knip            # 检查未使用代码与依赖
pnpm openapi:check   # 检查 OpenAPI 契约是否漂移
```

移动端常用检查命令如下：

```bash
pnpm --filter @gomate/mobile run check
pnpm --filter @gomate/mobile test
```

Web 与 Mobile 的截图测试已分流为显式命令，可分别在对应目录运行 `pnpm run test:screenshots`。完整的原生构建、测试与协作规范见 [AGENTS.md](AGENTS.md)。

## 环境、发布与文档导航

| 场景 | 触发方式 | 结果 |
| --- | --- | --- |
| 预览环境 | 同仓 PR 通过检查并获 `preview` 环境审批 | 更新共享的预览 API 与 Web，先 API 后 Web |
| 生产环境 | 合入 `main` 后由发布流水线按变更范围选择组件 | 创建受影响的 `api-v*` 与 `web-v*` 版本并部署生产 Worker |
| 移动端打包 | 在 `main` 历史上手动创建 `app-vX.Y.Z[-rc.N]` tag | 生成 Android APK、未签名 iOS `.app` 归档与 `SHA256SUMS` |

版本选择、环境审批、发布产物、回滚与兼容性要求统一见[发布和回滚](docs/release.md)。

| 文档 | 内容 |
| --- | --- |
| [apps/api/README.md](apps/api/README.md) | API 架构、本地验证、预览与后端运维说明 |
| [apps/web/README.md](apps/web/README.md) | Web 宿主、PWA、静态资源与同源代理说明 |
| [apps/mobile/README.md](apps/mobile/README.md) | iOS / Android 宿主与平台安全能力说明 |
| [docs/release.md](docs/release.md) | API、Web 与 Mobile 的发布和回滚流程 |
| [docs/api-contract-phase1.md](docs/api-contract-phase1.md) | API 契约与客户端边界说明 |
| [docs/DESIGN.md](docs/DESIGN.md) | 产品体验、导航、主题与游客首页设计总览 |
| [docs/architecture/overview.md](docs/architecture/overview.md) | 领域模块与跨模块架构边界 |
| [docs/engineering/overview.md](docs/engineering/overview.md) | 工作区结构、运行职责与工程门禁 |
| [docs/](docs/) | 设计、契约与发布文档 |
| [AGENTS.md](AGENTS.md) | 开发、测试、原生构建及 Stamp 分支与 PR 协作规范 |

所有分支推送、PR 创建、审查、批准与合并均通过 Stamp 完成，具体规则见 [AGENTS.md](AGENTS.md)。
