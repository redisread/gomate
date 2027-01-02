# AGENTS.md

如果你是加入 Gomate 工作的新 Agent ，在接触代码之前请先阅读 docs/new-agent-landing.md 。

改动前先读 [README.md](README.md) 与相关设计文档和 [开发指引](docs/development-guide.md).

## MCP 和 Skills 参考

**MCP**：
* cloudflare-api mcp：直接检查和管理 Cloudflare 资源，不需要手动打开 Cloudflare 控制台。
* Cloudflare Documentation MCP： 参考 Cloudflare 相关技术文档获取对应技术栈的最佳实践。
* doop：用来进行 UI 设计

**Skills**：
* better-layout/better-ui: 设计更好的布局和 UI

## 工作区约定

- 包归属：`apps/api`（Hono Worker）、`apps/web` / `apps/mobile`（宿主与平台 adapter）、`packages/app`（共享 NSH TSX 界面与流程）、`packages/api-client`（OpenAPI 快照、生成类型与薄 HTTP 客户端）。
- 依赖方向：`apps/web` 与 `apps/mobile` 两个客户端入口 → `packages/app`、`packages/api-client`；`packages/app` → `packages/api-client`。客户端不得导入 `apps/api` 源码、D1 类型或绑定；后端不导入客户端包。
- 界面按「是否平台相关」分目录，不按端分目录；不要为某一端复制 UI。
- 分享海报渲染器是冻结区（任务 #85）：固定暖色「号外头版」品牌样式，不读运行时主题或深色模式，不在 `poster-layout.ts` / `poster-canvas.ts` / `poster-dialog.tsx` 新增平台或主题分支；新平台只改 `poster-export-*.ts` 适配层；新视觉/布局需求先评审。改动前先读 `docs/design/share-poster.md`，并同步更新 golden 快照。
- 契约先行：接口变更同步更新 `packages/api-client/contract/openapi.json`、客户端与共享夹具；由后端 schema 导出，不手改生成类型、不依赖后端源码。
- 业务事实以后端为准：权限、名额、状态只在后端裁决；客户端不缓存权限/名额，不信任 `viewer` 结果。
- 不提交密钥、`.dev.vars`、令牌或真实用户数据；日志与错误不记录令牌、邮箱或消息正文。
- 本地命令使用预览/本地绑定；`apps/api` 默认 `wrangler.jsonc` 指向生产，本地验证必须显式使用本地或 preview 配置与 `--local`；不要对生产 D1/R2/KV/Worker 执行未经授权的写入或部署。

## 验收截图与报告

- 验收截图与报告默认留在 PR 说明中，不提交进仓库。
- **提 PR 硬门禁（Hard Gate）**：凡改动 `packages/app/src/{screens,motion,guest-home,appearance,poster}` 或其他 UI/样式/布局/动效文件的 PR，提审前**必须**拍摄真实 Chrome **浅色 + 深色**（含受影响的手机/桌面视口；修改既有界面时附**改前/改后对比**）截图，并使用 `gh >= 2.99.0` 的 `gh pr edit <N> -R redisread/gomate --attach <png>`（或人类通过 Attach files）内联生成 GitHub 原生附件 `![...](https://github.com/user-attachments/assets/...)`。
- **对比排版规范**：所有改前/改后对比截图**必须使用 Markdown 左右对比表格排版**（`| 场景 | 改前（Before） | 改后（After） |`），便于人工直接并排审阅。
- **只写本地路径或“已截图”无效；未挂原生附件图禁止分配审查，审查方发现缺图直接退回、不批准不合并。** 禁止浏览器自动化上传、禁止提交临时 PNG 到仓库、禁止第三方图床。

## 构建与任务图（Turborepo）

- 根脚本 `pnpm typecheck / lint / test / build / openapi:check` 都经 `turbo run` 执行，任务图与 `inputs`/`outputs` 声明在根 `turbo.json`。新增任务或包脚本时同步在 `turbo.json` 声明；跨包输入（如 `packages/app/**`、`packages/api-client/**`、契约快照）必须写进相关任务的 `inputs`，文档改动（`**/*.md`）不计入缓存输入。
- `apps/mobile` 只由 `native` job 的 `nsh check` / `nsh test` 覆盖，根脚本用 `--filter` 排除，不进 workspace 的 turbo 任务图。
- CI 的 `workspace` job 在 PR 上用 `turbo run … --filter=...[base]` 只跑受影响包及其依赖方（push 到 main 全量），任务结果从 `.turbo/cache` 恢复（actions/cache）；纯文档改动不运行 workspace 的 typecheck/lint/test/build 任务（OpenAPI 快照检查仍照常执行）。`@gomate/web` 的 nsh 任务需要 `PATH` 里的 `nsh` 与 `HOME` 下的 `~/.nsh`（见 `turbo.json` 的 `globalPassThroughEnv`）。
- 本地缓存默认在仓库根 `.turbo/cache`（已 gitignore）；跨 worktree 共享可设 `TURBO_CACHE_DIR`（例如 `export TURBO_CACHE_DIR="$HOME/.cache/gomate-turbo"`）。

## 未使用代码与依赖检查（knip）

- 根 `knip.json` 适配 NSH 约定（`App.tsx`、`app-test-entry.tsx`、`*.test.tsx` 等作为入口，`ignoreDependencies`/`ignoreBinaries` 只放宽 NSH 虚拟依赖与 `nsh.json` 清单里的原生模块：`nsh`、`cloudflare`、`gomate-native`）。原生模块的 TypeScript 声明由 `nsh check` 生成在各自 `.nsh/` 里，本地跑过 `nsh check` 后能解析、全新 CI checkout 的 `workspace` job 里不能，所以 `knip` 脚本带 `--no-config-hints`，避免配置提示随本机 `.nsh` 是否存在而漂移。新代码不要留下未使用的文件、导出或依赖；本地用 `pnpm knip` 自检。
- CI 的 `workspace` job 通过 turbo 任务 `//#knip` 执行 knip（输入覆盖全仓 tracked 文件，排除 `**/*.md` 与 `docs/**`；PR 上根包始终纳入，所以涉及任意包源码都会真实执行，纯文档改动按缓存命中跳过）；确属 NSH 约定或虚拟依赖的，在 `knip.json` 写明原因后再忽略，不要为过检查改动公共契约行为。

## 原生构建与 Rust 工具链

- 本机编译 Rust / 原生宿主统一使用 [huacnlee/cargo](https://github.com/huacnlee/cargo)（官方 Cargo 的 fork：多个 worktree / agent 共用构建缓存、自动清理、磁盘占用有上限），不再使用官方 rustup 自带的 Cargo。适用于 `ext/gomate-native` 的 `cargo test|build|check|fmt`，以及 `apps/mobile` 的 `nsh check|test|package`（底层调用 cargo）。
- 安装（每台开发机一次，不需要 sudo）：`curl -fsSL https://huacnlee.github.io/cargo/install.sh | sh`，然后确认 `cargo -V` 输出包含 `huacnlee/cargo`。安装器会把 `~/.cargo/bin/cargo` 换成 fork（原 rustup 入口备份为 `cargo.rustup`）、关闭 rustup 自动自更新并安装守护（macOS LaunchAgent `com.github.huacnlee.cargo-guard`）；`cargo +nightly`、`rust-toolchain.toml`、`cargo fmt` 与 rustup 管理的 `rustc` / `rustfmt` 照常可用。卸载：`sh install.sh --uninstall`。
- 升级到最新版：重跑同一条安装命令（`curl -fsSL https://huacnlee.github.io/cargo/install.sh | sh`）即可原子替换为最新 release（`cargo.rustup` 备份不动，守护改为指向新二进制），之后 `cargo -V` 末尾的 `huacnlee/cargo <版本>` 应与 [releases](https://github.com/huacnlee/cargo/releases) 最新 tag 一致。建议本机保持最新（例如 `v0.103.0-4` 修复了多个项目并行编译时共享依赖互斥、严重拖慢编译的问题）；共享构建机上更新前先确认没有正在进行的 cargo 构建（无 `/tmp/gomate-mac.lock`）。
- CI 的 `native-mobile (ubuntu-latest)` job 运行移动宿主 `nsh check/test`，`native-keychain-macos` 运行 macOS Keychain/Rust 单测；iOS 冒烟打包由 `nightly.yml` 覆盖。Rust 编译用 sccache（GitHub Actions 缓存后端）加 `~/.nsh`（`nshms`、`builds`）与 cargo registry 缓存复用，并把 Linux native target 归档为 `nsh-target-mobile-debug-v3`。缓存 key 含 rustc/nsh 版本及全部 Rust 输入，并按同版本前缀回退；精确命中才把输入 mtime 设为旧值，前缀回退保留 checkout mtime，避免 Cargo 漏编译改动 crate。`nsh check` / `nsh test` 若改写了受跟踪文件（如 `apps/*/nsh.lock`），CI 会失败并要求提交解析后的锁文件。
- 已移除非部署的 PR/push CI 触发（`.github/workflows/ci.yml` 仅保留 `workflow_call` 供 `release.yml`、`release-app.yml` 与 `nightly.yml` 复用）。提 PR 前必须在本地跑通 `./scripts/verify.sh`（涉及原生/Rust/移动端时加 `--native`），并将验证结果写入 PR 描述；合并继续走 Stamp PR 独立审查，每日北京时间 02:00（18:00 UTC）由 `.github/workflows/nightly.yml` 全量兜底（含未签名 iOS 冒烟打包与单一故障追踪 Issue）。
- 未签名的 iOS 冒烟打包（`nsh package --target ios`）由 `nightly.yml` 每晚 18:00 UTC 与手动触发执行，打包后同样检查受跟踪文件漂移。
- 共享构建机（Victor 的 Mac）同一时间只允许一个人跑本机测试或原生编译：开始前用 `mkdir /tmp/gomate-mac.lock` 占锁并写入 owner 文件，结束立即 `rm -rf /tmp/gomate-mac.lock`；占不到就等待或直接看 CI 结果；原生编译一律带 `CARGO_BUILD_JOBS=4`。

## 代码风格

- TypeScript strict；遵循根 `tsconfig.base.json`。
- 格式化统一用 dprint（根 `dprint.json`：`@dprint/biome` + `@dprint/json` 插件，版本锁定；`lineWidth: 100`、2 空格缩进、LF、双引号）。pre-commit hook（lefthook，`lefthook.yml`）会自动对暂存文件运行 dprint 并重新加入暂存区（`stage_fixed`）；首次 clone 或新建 worktree 需先在仓库根运行 `pnpm install` 才会安装 hook，手动全量格式化用 `pnpm fmt`。CI 的 `workspace` job 始终运行 `pnpm fmt:check` 兜底（不随受影响过滤跳过）。`docs/**`、`AGENTS.md`、`packages/api-client/contract/openapi.json`、`pnpm-lock.yaml` 与生成目录不参与格式化；不要手改格式或绕过 `fmt:check`。首次全仓格式化的 commit hash 记录在 `.git-blame-ignore-revs`，可用 `git config blame.ignoreRevsFile .git-blame-ignore-revs` 让 `git blame` 跳过它。
- 保持简单、可读、可维护；修改后运行相关检查（`pnpm typecheck`、`pnpm lint`、`pnpm test`）与契约导出比对。
