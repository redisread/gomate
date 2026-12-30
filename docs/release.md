# API 与 Web 发布和回滚

## 哪些操作会改变线上环境

| 入口 | 检查与目标 | 版本记录 |
| --- | --- | --- |
| fork PR | 只运行检查 | 无 |
| 同仓 PR | `changes`、`workspace`、按需 `native` 汇总为 `check`。给 PR 添加 `preview` label 或手动触发 `Deploy Preview` 后，再审批 `preview` 环境并更新共享环境，先 API 后 Web | `dev` 和本次预览提交，评论附共享地址 |
| 合入 `main` | `Release` 调用 workspace CI 和发布前检查，跳过依赖公开 macOS runner 的 native job，按改动选择生产 Worker，无第二次人工审批 | 每条线首次为 `0.1.0`，之后默认 patch 加一 |
| 手动 `Release` | 在 `main` 选择 `api`、`web` 或 `both`，指定 patch、minor 或 major，执行 workspace CI 和发布前检查 | 从各自最新的已发布稳定版本递增 |
| 手动 `Release` | 在 `main` 选择组件，可填已发布的 `api-v0.1.0`、`web-v0.1.0` 或按 API 在前填写 `api-v0.1.0,web-v0.1.0` | 填写版本增量时创建新发布，留空时恢复旧版本 |
| `app-vX.Y.Z[-rc.N]` tag | 仅接受 `main` 祖先上的手动 tag，先跑全量 CI，再并行打包 Android/iOS，校验 SHA-256 后创建非 Latest Release | 版本和构建号注入移动端产物，失败不发布正式 Release |

合并前由发布负责人选择版本。无标签默认 patch。`release:minor` 用于新增兼容功能，`release:major` 用于有兼容计划的破坏性变更。标签作用于本次受影响的版本线。流水线只读取合并到 `main` 且合并 SHA 完全匹配的 PR。两个标签同时存在或查询失败会在部署前停止，修正后重新运行。首版固定 `0.1.0`。服务端不自动发布实验版本，`app-vX.Y.Z-rc.N` 由客户端另行管理。

PR 校验仍按改动范围运行 native job 并将其纳入 `check`。`main` 发布与手动 `Release` 通过 `native: false` 跳过这个公开 macOS runner 依赖，native 覆盖由 PR 和 nightly 工作流承担。

`apps/api` 和 `packages/api-client/contract` 影响 API。`apps/web`、`packages/app` 和 `packages/api-client` 影响 Web。根依赖、锁文件、工作区或共享 TypeScript 配置变更会选中两端。桌面端 CI 和 `app-v*` 桌面打包当前暂停，后续单独恢复。推送 tag 不会触发 Worker 部署。

## 客户端打包 Release

推送 `app-vX.Y.Z` 或 `app-vX.Y.Z-rc.N` tag 会启动 `.github/workflows/release-app.yml`。工作流先确认 tag 格式和提交属于 `main` 历史，再调用全量 CI。当前只并行打包 Android 和 iOS，均使用 `nsh package --app-version` 和 `--build` 注入版本信息，不修改源文件中的版本号。

产物为 Android APK 和 iOS unsigned `.app` 归档，并附 `SHA256SUMS`。Android 工具链要求 APK 有签名，使用 NSH 默认 debug key，Release notes 和产物说明均标注未使用生产签名。iOS 不传签名参数。发布只在两个移动端构建和 checksum 校验均成功后执行，先创建 draft，再转为正式 Release。带 prerelease 后缀的 tag 创建 prerelease，所有 app Release 都显式关闭 Latest。构建失败或正式化失败时保留 draft 状态，不会创建生产 Worker 发布。桌面端 CI 和打包恢复后再扩展产物矩阵。

## 权限和发布前检查

- 保护 `main`，要求经 PR、独立批准、对话解决和 `check` 成功。`deploy preview` 是按需验收 workflow，不作为每个 PR 的合并门禁。发布和回滚都从 `main` 启动。允许工作流创建 `api-v*` 和 `web-v*`，限制改写和删除。检查主分支 CI 前不要通过管理员方式跳过保护。
- 在 `preview`、`production` 和 `production-web` 各自配置 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN`，从仓库级移除。两个生产环境只允许 `main`。`preview` 只在手动触发或 PR 带有 `preview` label 时运行，并需要审批。审批前检查本次提交、安装脚本、Worker 和工作流。尽量分别使用最小权限令牌。共享预览可能已被其他 PR 覆盖，验收时核对提交号。
- `production` 另需支持 D1 迁移查询、Time Travel 和导出的 secret `D1_BACKUP_TOKEN`，以及由运维离线保管私钥对应的 age 公钥变量 `D1_BACKUP_RECIPIENT`。调用 reusable workflow 时必须显式使用 `secrets: inherit`，否则下游 `deploy-worker.yml` 读不到环境 secret。CI 校验官方 age 1.4.0 的 SHA-256，支持混合公钥。不要把私钥放入 Actions。
- API 的兼容声明应列明最低可用的 Web 和客户端版本、兼容截止日。Web 应注明兼容 API 范围。仅自动发布向后兼容的变更。必要时在合入前调整发布说明和兼容策略，确保旧客户端和旧 API 仍可使用。

## 部署与恢复

`release-main` 串行覆盖版本选择、全量验证、部署、回退和发布记录，推送 `main` 与手动 `Release` 共用同一工作流。它使用 GitHub `queue: max`，最多可排队 100 项。`actionlint` 1.7.12 还不认识此键，CI 只忽略这一条语法诊断。

1. 以同一版本线最近发布的稳定版为基准。API 比较 Git blob，历史迁移不可修改、删除或重编号。首次使用此前生产提交 `c17f5a44`。新增迁移仅接受顺序追加的建表、普通索引或可空列。脚本是保守的语法检查，评审时还需验证旧版查询、写入与数据语义。存在未应用迁移时发布停止，单独获批并应用后重跑。工作流不执行迁移。
2. API 部署前取 D1 时间书签，再通过命名管道把 `wrangler d1 export` 直接交给 age。公开仓库的 Actions artifact 只包含 `<bookmark>.sql.age`，保留 7 天。备份失败阻断部署。导出可能短暂影响查询。恢复前在受控环境离线验证备份，数据库恢复需要单独授权。
3. 先部署 API，核对 `https://api.gomate.live/healthz` 的环境、版本和完整 SHA。再部署 Web，对照本地构建核对 `/`、`/about` 的版本、提交和打包脚本内容。边缘传播允许重试。Web 关于页显示版本和短提交号，HTML 中 `gomate-version` 与 `gomate-commit` 保存完整值。
4. 冒烟失败时重部署该线上一已发布 tag 对应的提交并复验。没有上一 tag、手动回退失败或重建恢复失败时，使用部署前记录的 Worker ID。两端联发中 Web 失败也会恢复本次已成功的 API。原运行保留失败，检查恢复日志和线上版本。代码回退不撤销数据库变更。
5. 全部选中组件都成功后，在同一运行创建指向已验证 SHA 的 tag 和仅含说明的 GitHub Release。API 占用 Latest 并记录书签。Web 明确关闭 Latest。若发布记录阶段失败，先比对实际 Worker、tag 与 Release 再处理，两个 GitHub 写操作不具备原子性。遇到已占用的 tag 会停止，不强推、不覆盖。

## 本地验证

在仓库根目录运行 `node --test .github/scripts/*.test.mjs`、`bash .github/scripts/backup.test.sh` 和 `bash .github/scripts/native-needed.test.sh`（需 age）。测试使用临时 Git 对象、模拟 HTTP、模拟 D1 和一次性密钥，不触碰在线数据。正式故障演练需另行安排。
