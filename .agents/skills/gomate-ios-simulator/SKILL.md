---
name: gomate-ios-simulator
description: 在真实 iOS Simulator 上验证 GoMate 原生客户端的 UIKit / 系统绘制行为并截图（nsh test --target ios），或在本地交互调试原生宿主（nsh run App.tsx --target ios）。覆盖安全区、软键盘、系统弹层、底部 tab、深色模式；也给出没有 Mac 时在 PR 分支临时用 GitHub Actions macOS runner 截图的模板（合并前必须删除），以及「什么该上模拟器、什么留在 headless」的判定和排错。
---

# 在 iOS Simulator 上验证 GoMate 原生客户端

适用：`apps/mobile` / `packages/app` 的改动涉及 **UIKit 或系统绘制**，headless `nsh test` 和 Web 端看不出来的时候。命令、耗时和截图路径已在 2026-12-21 共享构建机上实测（见 §7）。

## 1. 判定：什么上模拟器，什么留 headless

| 场景 | 用哪一层 | 说明 |
| --- | --- | --- |
| 登录/刷新/退出状态机、Bearer 传输、401 单飞刷新、Storage 写穿、路由与深链、表单校验、错误码与文案 | **headless `nsh test`**（`apps/mobile/App.test.tsx`） | CI `native (macos-arm64)` job 必跑（`pnpm --filter @gomate/mobile run test`）。用 `open("./App.tsx", { platform: "ios", ... })` + 假 `modules`/`network`/`storage`，快、稳定、不画像素。 |
| 真实 UIKit 绘制 / 系统行为：顶部与底部安全区、软键盘弹起与收起（输入框、底部按钮不被挡）、原生底部 tab、Dialog/系统弹层居中与长列表滚动、系统字体与深浅色外观切换、滚动边界、原生返回手势（如用到） | **iOS Simulator**（`nsh test --target ios`） | 本文档。真实 iOS 开发宿主 + 真触摸/软键盘 + `app.screenshot()` 真画面。 |
| 真实 preview API、App 内登录/注册（#47 后；不再跳 Safari / 授权同意页）、相机扫码、推送/后台唤醒、图片 CDN、真实账号与 D1 数据 | **真机 / 发布前人工验收** | 不进自动化模拟器测试；模拟器测试**绝不**连真实 preview、不写 D1、不依赖真实账号。 |

**原则**：同一份 `nsh/test` 双模式。headless 下 `app.screenshot()` 被拒，跳过截图、断言照跑；模拟器下真跑真截 PNG（`app.screenshot()` 截的是 App 窗口，系统状态栏和软键盘不在其中，见 §5）。只把 headless 画不出来、或模拟器上才暴露的系统行为放进模拟器测试；不要为截图重复一份业务逻辑测试。

## 2. 前置（本地 macOS，每台开发机一次）

- **Xcode + iOS Simulator runtime**：`xcodebuild -downloadPlatform iOS`；`xcrun simctl list devices available` 能看到可用 iPhone。
- **Rust 模拟器 target**：`rustup target add aarch64-apple-ios-sim`。`apps/mobile` 依赖自有 Rust crate `ext/gomate-native`，`nsh run/test --target ios` 会用它构建应用自己的 iOS 开发宿主（不是共享预编译宿主），所以比纯 TSX 应用多一次 Rust 编译。真机打包另需 `aarch64-apple-ios`（`native-nightly.yml` 已有）。
- **RUSTFMT**：PATH 里要有 `rustfmt`；必要时 `export RUSTFMT="$(command -v rustfmt)"`（iOS 构建含 Rust 时 NSH 会找 rustfmt，见任务 #10 / #6802；`native-nightly.yml` 已显式导出）。
- **NSH**：当前仓库固定 `v0.12.0`（`native-nightly.yml` 的 `setup-nsh`）。本机 `nsh --version` 应一致；不一致先对齐版本再排查。
- **Cargo**：本机按 AGENTS.md 使用 huacnlee/cargo；原生编译一律 `CARGO_BUILD_JOBS=4`。
- **共享构建机锁**：开始前按现有习惯 `mkdir /tmp/gomate-mac.lock` 并写入 owner，结束立即 `rm -rf /tmp/gomate-mac.lock`（占不到就等待或看 CI）。
- **截图目录已 gitignore**：`apps/mobile/.nsh/` 在 `apps/mobile/.gitignore` 里，截图放 `apps/mobile/.nsh/ios-screenshots/`，**不要提交 PNG**。

## 3. 命令速查（在仓库根目录执行）

### 3.1 本地交互调试（热更新，参考命令，本次未实测）

```bash
CARGO_BUILD_JOBS=4 pnpm --filter @gomate/mobile exec nsh run App.tsx --target ios
```

- 可加 `--device "iPhone 17 Pro"` 或 UDID；不给就用已启动的模拟器，没有则自动启动最新 iPhone。行为与参数见 NSH 文档；模拟器参数给应用时用 `host.params`（真实目标不支持 `modules` / `url` / `host.handlers`，见 §4）。

### 3.2 自动化模拟器截图测试（已实测）

```bash
# 0) 占共享构建机锁（占不到就等待，不要删别人的锁）
mkdir /tmp/gomate-mac.lock && echo "jef #<task> ios-sim" > /tmp/gomate-mac.lock/owner

# 1) 选一台可用 iPhone 或直接用已有 UDID 并启动；固定状态栏（可选，截图更稳定）
SIM_UDID=$(xcrun simctl list devices available -j | node -e '
  let s = ""; process.stdin.on("data", (d) => s += d).on("end", () => {
    const data = JSON.parse(s);
    const runtimes = Object.keys(data.devices).filter((r) => r.includes("iOS")).sort().reverse();
    for (const r of runtimes) {
      const iphones = (data.devices[r] || []).filter((d) => d.isAvailable && d.name.startsWith("iPhone"));
      const pick = iphones.find((d) => /iPhone (18|17|16|15) Pro$/.test(d.name)) || iphones[0];
      if (pick) { console.log(pick.udid); process.exit(0); }
    }
    process.exit(1);
  });
')
xcrun simctl boot "$SIM_UDID" || true
xcrun simctl bootstatus "$SIM_UDID" -b
xcrun simctl status_bar "$SIM_UDID" override \
  --time "9:41" --batteryState charged --batteryLevel 100 \
  --wifiBars 3 --cellularMode active --cellularBars 4 || true

# 2) 跑模拟器测试（cwd 是 apps/mobile；测试文件写相对 apps/mobile 的路径）
rm -rf apps/mobile/.nsh/ios-screenshots
mkdir -p apps/mobile/.nsh/ios-screenshots
CARGO_BUILD_JOBS=4 pnpm --filter @gomate/mobile exec nsh test -v --target ios \
  --device "$SIM_UDID" test/ios-simulator-screenshots.test.tsx
ls -lh apps/mobile/.nsh/ios-screenshots

# 3) 结束：还原环境、释放锁
xcrun simctl shutdown "$SIM_UDID"
rm -rf /tmp/gomate-mac.lock
```

- `--device` 可传名称或 UDID（实测传 UDID）；不给时用已启动的模拟器，否则 `nsh test` 会启动最新 iPhone。注意本机可能有多个 iOS runtime（如 iOS 27.1 的 `iPhone Duo`），需要固定设备时直接传 UDID。
- 真实目标下测试在模拟器的 iOS 开发宿主里执行：步骤是手指触摸与软键盘输入；`setColorScheme` 切模拟器外观并在结束后恢复；`app.screenshot(path)` 截 App 窗口 PNG（相对 cwd = `apps/mobile`）。
- 逐张打开 PNG 检查（`read_file` 等），贴 PR 或任务会话时按需上传，不提交 git。
- 测试结束后确认 `git status` 没有改写受跟踪文件（如 `apps/mobile/nsh.lock`）。

### 3.3 打包模拟器产物（人工走查 / 图标断言）

```bash
CARGO_BUILD_JOBS=4 pnpm --filter @gomate/mobile exec nsh package --target ios-simulator
pnpm --filter @gomate/mobile exec node scripts/verify-ios-package.mjs
# 产物不在默认 .nsh/out/GoMate.app 时显式传：--app <path-to-GoMate.app>
```

### 3.4 没有 Mac / 需要 CI 截图：按需临时 workflow

- 模板：`.agents/skills/gomate-ios-simulator/references/ios-simulator-workflow.yml`。
- 只在需要截图的 PR 分支上复制为 `.github/workflows/ios-simulator-screenshots.yml` 并推送；PR 命中路径或 `workflow_dispatch` 触发，产物上传为 artifact `ios-simulator-screenshots`。
- **合并前必须 `git rm .github/workflows/ios-simulator-screenshots.yml` 并确认 `.github/workflows/` 下没有 `ios-simulator*` 文件**；不建常驻 workflow、不扩 `native-nightly.yml`。
- 模板默认 runner 用 `macos-15`（与 `ci.yml` 的 `native (macos-arm64)` / `native-nightly.yml` 一致；本机 `macos-26` + Xcode 27.3 实测可用，GitHub runner 上的冷/热耗时尚未实测）。模板注释里写的是本机实测耗时，不是 CI 数字。

## 4. 写双模式截图测试

参考文件：`apps/mobile/test/ios-simulator-screenshots.test.tsx` + `apps/mobile/test/fixtures/ios-simulator-showcase.tsx`。Eta 的参考实现：`0xfe-project/eta` 的 `apps/client/test/ios-simulator-screenshots.test.tsx` 和 `.agents/skills/eta-ios-simulator/SKILL.md`。

### 4.1 双模式骨架

```tsx
import type { App } from "nsh/test";
import { expect, open, test } from "nsh/test";

const fixture = "./fixtures/ios-simulator-showcase.tsx";
const shotDir = ".nsh/ios-screenshots"; // 相对 cwd = apps/mobile；.nsh 已 gitignore

let canCaptureScreenshots = true;

async function capture(app: App, name: string): Promise<void> {
  if (!canCaptureScreenshots) return;
  try {
    await app.wait(500);
    await app.screenshot(`${shotDir}/${name}`);
  } catch {
    // headless 不渲染像素，app.screenshot() 会 reject：之后的截图全部跳过
    canCaptureScreenshots = false;
  }
}

test("...", async () => {
  const app = await open(fixture, { colorScheme: "light", host: { params: { mode: "guest" } }, network, storage: {} });
  await app.waitFor("...");
  expect(app.shows("...")).toBe(true);
  await capture(app, "01-xxx.png");
}, 120_000);
```

规则：

1. 截图目录固定用相对路径 `.nsh/ios-screenshots`；**不要读 `process.env`**（NSH 在自身 JS 运行时执行测试，不继承 shell 环境；需要参数用 `host.params`）。不要 `console.log`。
2. headless 第一次 `screenshot()` 失败后短路，避免每个 `app.wait(500)` 白等；断言照跑，所以同一测试在 CI 仍验证页面结构。
3. 测试超时给 `120_000` ms，给模拟器启动、UIKit 动画和 `setColorScheme` 留余量。
4. **不要照搬 `App.test.tsx` 的 `launch()`**：真实 `--target ios` 下这些 `open` 选项会以 `ERR_NSH_TEST_UNSUPPORTED` 拒绝：`modules`（例如 stub `gomate-native`）、`url`、`host.handlers`、`width`/`height`、与当前设备类型不符的 `platform`、`reservedRegions`、`keyboardHeight`。`network` 路由（含 `"live"`）、`storage`、`host.params`、`colorScheme` 可用。真实目标上 `open("./App.tsx")` 会走真实 `GoMateNativeApp` + 真实原生模块 + 真实网络，不适合做脱机截图测试。
5. **fixture 用假数据直接渲染共享组件**：当前 fixture 挂 `GoMateApp`，注入假 `AppRuntime`（`host.params.mode` 选 `guest` / `signedIn`），用 `safeArea()` 包一层复刻 `native.tsx` 的安全区 padding；测试文件用 `network` stub 返回固定城市、地点、活动、用户（林默 `linmo@example.com`）等常量。不依赖真实 preview、不读写 D1、不依赖真实账号与网络。假数据用固定常量（日期、深圳城市、地点、活动、用户 `ME` 等），不要随机和时间依赖。
6. **不要写死 Safari / ASWebAuthenticationSession 登录流程**：#47 之后原生登录改为 App 内登录/注册，fixture 从访客首页点「登录」进入 App 内登录页，直接用登录页自己的邮箱/密码输入和按钮测试软键盘场景（`app.type` 在模拟器上会弹起软键盘）。
7. 交互步骤用 `await app.press(...)`、`await app.type(...)`、`await app.waitFor(...)`；滚动用 `app.scroll(...)`；深色用 `app.setColorScheme("dark")`（模拟器上会切系统外观，测试结束恢复）。

### 4.2 首版覆盖（7 张关键画面）

| 画面 | 文件 | 验证点 |
| --- | --- | --- |
| 访客首页 | `01-guest-home.png` | 顶部/底部安全区，内容不被刘海/Home Indicator 遮住；无底部 tab；登录入口可见 |
| App 内登录页（#47 后） | `02-login.png` | 从访客首页点登录进入 App 内表单；`app.type` 输入邮箱/密码时真实软键盘弹起，输入框与登录按钮仍可见可点（键盘弹起时 `app.press("id:sign-in")` 成功并进入发现）；无浏览器等待卡/OAuth 页脚 |
| 发现 | `03-discover.png` | 底部 tab、筛选条、列表滚动、卡片与封面占位 |
| 活动详情 | `04-activity-detail.png` | `activity-back`（`‹ 返回`，`#45`）可点并回到来源页；滚动与底部安全区 |
| 地点详情 | `05-place-detail.png` | `place-back`（`‹ 返回`）可点并回到地点列表；长内容与这里的活动列表 |
| 我的 | `06-me.png` | 底部 tab 选中态、资料卡、邮箱、当前城市、退出登录 |
| 退出确认弹层 | `07-signout-confirm.png` | 点退出登录后确认 Dialog 居中/可见，取消后回到我的 |

每张一张 PNG，文件名带序号和状态。逐张打开检查；`app.screenshot()` 只截 App 窗口（不含系统状态栏和软键盘），键盘场景另外在测试运行时用 `xcrun simctl io <UDID> screenshot <path>` 截全屏核对（见 §5）。

## 5. 排错

| 现象 | 处理 |
| --- | --- |
| `ERR_NSH_TEST_UNSUPPORTED` | `open` 用了真实目标不支持的选项：改 fixture 绕开 `modules`/`url`/`host.handlers`/`width`/`height`/`keyboardHeight`/`reservedRegions`，参数改走 `host.params`。 |
| headless 下截图失败 / 没有 PNG | 正常，双模式设计就是跳过并继续断言；模拟器下仍失败时检查 `--target ios`、`--device`、目录 `.nsh/ios-screenshots` 是否已创建和页面是否 `waitFor` 到可见内容。 |
| `app.screenshot()` 里看不到软键盘或状态栏 | 正常：`app.screenshot()` 只截 App 窗口。软键盘用 `xcrun simctl io <UDID> screenshot <file>` 在测试运行期间（或暂停时）截全屏核对；断言上用 `app.value(...)` 确认输入成功、用 `app.press("id:sign-in")` 确认按钮不被键盘遮住（被遮会报 `ERR_NSH_TEST_COVERED`）。 |
| `nsh test --target ios` 找不到模拟器 / 启动失败 | `xcrun simctl list devices available` 确认有可用 iPhone；`xcodebuild -downloadPlatform iOS` 装 runtime；`--device` 可用名称或 UDID。 |
| Rust 编译失败 / 找不到 target | `rustup target add aarch64-apple-ios-sim`；确认 `RUSTFMT`；`CARGO_BUILD_JOBS=4`；首次冷编译耗时见 §7。 |
| 应用发真实网络请求 / 数据泄漏 | fixture 的 `network` stub 覆盖所有 API/Web 域；截图测试不连真实 preview、不写 D1。检查 `open` 是否误走 `./App.tsx`。 |
| 受跟踪文件被改写（`apps/*/nsh.lock` 等） | 与 CI 同规则：`git status` 检查，若被改写需提交解析后的 lockfile，不要藏。 |
| 模拟器残留 / 外观未恢复 | NSH 测试结束会恢复外观；关闭模拟器 `xcrun simctl shutdown <UDID>`，临时设备 `xcrun simctl delete <UDID>`；清理残留产物，释放 `/tmp/gomate-mac.lock`。 |
| 文本/字体与预期有细微差异 | headless 用近似文本引擎，设备用 CoreText；以模拟器截图为准。 |
| 占不到构建锁 | 说明有人在跑原生测试/编译：等待或先看 CI；不要删别人的锁。 |

## 6. 不做

- 不把模拟器测试放进常驻 PR CI（不改 `ci.yml` 的 `native` job、不扩 `native-nightly.yml`）；只保留 skill 内的按需临时模板。
- 不自动化真实 preview 全流程验收（真实账号、D1 写入、App 外流程）——继续真机/发布前人工验收。
- 不引入 XCUITest / Appium / Maestro 等另一套原生测试框架；NSH `testID` 会映射到 iOS `accessibilityIdentifier`，以后确有需要再接。

## 7. 实测记录（2026-12-21，Victor-Mac-mini）

历史环境记录（2026-12-21，NSH 升级前）：macOS 26.6.1 (25G76)、Xcode 27.3 (27C47)、nsh 0.10.1 (b799cb0)、iPhone 18 Pro 模拟器（iOS 27.0，UDID `3A731D56-32DA-48BF-BCE0-3E40C51F7E8D`）、共享构建机锁 + `CARGO_BUILD_JOBS=4`。当前仓库固定 NSH v0.12.0，参见 §1。

- **冷跑耗时**（首次编译 iOS 模拟器开发宿主，当时测试文件只有 2 个用例）：总 `10m 1s`；Rust 开发宿主 `Built the development host for the iOS simulator (9m 33s)`（cargo `Finished dev profile in 9m 31s`）；用例 `4.7s` + `10.4s`。
- **热跑耗时**（缓存后，最终 3 个用例）：总 `26s`、`3 tests: 3 passed, 0 failed (25.4s)`；单用例 `3.5s` / `9.7s` / `9.4s`。
- **改依赖后的增量重建**：#47 合并到 main 后再跑，`nsh.json` 去掉旧原生依赖触发开发宿主增量重建 `9.8s`，整轮 `66s`（含 3 个用例）。
- **命令校验**：`pnpm --filter @gomate/mobile exec nsh test -v --target ios --device <UDID> test/ios-simulator-screenshots.test.tsx` 可用；`--device` 接受 UDID；截图写到 `apps/mobile/.nsh/ios-screenshots/`；跑完 `git status` 干净（没有改写 `nsh.lock`）；headless 同一测试 `1.2–2.1s` 通过并跳过截图。
- **首版截图清单与路径**：`apps/mobile/.nsh/ios-screenshots/` 下 `01-guest-home.png`、`02-login.png`、`03-discover.png`、`04-activity-detail.png`、`05-place-detail.png`、`06-me.png`、`07-signout-confirm.png`（测试输出，`app.screenshot()` 只含 App 窗口）；另有测试运行时用 `xcrun simctl io <UDID> screenshot` 截的全屏键盘核对图（`02-login-full-screen-with-keyboard.png`，存于 #48 证据目录）。
- **观测**：`app.type` 在 iOS 模拟器上会弹起软键盘并逐字输入；登录按钮在键盘弹起时仍可 `app.press` 成功并进入发现。`app.screenshot()` 不含系统状态栏/软键盘；安全区 padding 生效（顶部状态栏区域留白，底部 tab 不与 Home Indicator 重叠）。

## 8. 参考

- Eta skill：`0xfe-project/eta` `.agents/skills/eta-ios-simulator/SKILL.md`、`references/ios-simulator-workflow.yml`、`apps/client/test/ios-simulator-screenshots.test.tsx`（2026-12-20 #1657 合入；冷跑 38m34s、热跑 7m21s–8m45s，macos-26）。
- NSH 文档：`AkaraChen/nsh` `website/zh-CN/docs/ios.md`、`dev-server-and-debugging.md`、测试文档「在真实平台上运行」。
- GoMate 现有约定：根 `AGENTS.md`（构建锁、`CARGO_BUILD_JOBS=4`、huacnlee/cargo、nsh.lock 漂移规则）、`.github/workflows/ci.yml` 的 `native` job、`.github/workflows/native-nightly.yml`、`apps/mobile/scripts/verify-ios-package.mjs`。
