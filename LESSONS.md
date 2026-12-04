# 踩坑经验

记录已合并工作中出现的错误，以及能提前发现或避免这些错误的规则。每条经验先写规则，再说明原因和证据；同类问题合并记录，并更新出现次数与日期。

## 删除产品功能时同步核对全局导航

**规则：** 删除页面和翻译时，检查桌面与移动端导航、页脚及跨页面入口，并用中英文浏览器测试断言退役链接不存在。

- 原因：极简改造删除 `/discover` 页面与文案后，导航配置仍保留该入口，线上显示 `nav.discover` 并指向 404。
- 证据：[PR #644](https://github.com/redisread/gomate/pull/644) 合并后在 Chrome 复现；[PR #645](https://github.com/redisread/gomate/pull/645)（`78b51d28`，修复提交 `71618000`）删除 `src/components/layout/navbar.tsx` 中的导航项，新增 `e2e/bilingual.spec.ts` 双语浏览器回归先失败后通过。
- 检查方式：运行 `e2e/bilingual.spec.ts` 中退役导航回归；对删除的路由和翻译键搜索全仓引用。
- 出现记录：1 次；2026-10-17。
- 复核记录：1 个日期；2026-10-17，对照修复差异与当前回归断言，确认规则仍适用；关联 PR 的 `validate` 已通过。本轮未重跑浏览器测试。

## 删除图片服务时核对 SSR 分享元数据

**规则：** 删除图片生成 API 后，检查 HTML 中的 Open Graph 图片及尺寸声明，并用真实 SSR 页面与公开 API 数据对照验证。

- 原因：分享海报功能退役后，地点和队伍详情仍输出已删除的分享图片 URL；页面主体测试无法发现链接预览失效。
- 证据：[PR #650](https://github.com/redisread/gomate/pull/650)（`3bf7185f`）修复 `src/pages/locations/[id].astro` 与 `src/pages/teams/[id].astro`，新增地点双语及队伍分享元数据回归。PR 验证记录显示地点回归在原构建上失败，改用地点封面后通过。
- 检查方式：运行 `e2e/link-preview.spec.ts` 和 `e2e/teams.spec.ts`；删除服务时搜索 SSR 元数据消费者。
- 出现记录：1 次；2026-10-17。
- 复核记录：1 个日期；2026-10-17，对照修复差异与当前回归断言，确认规则仍适用；关联 PR 的 `validate` 已通过。本轮未重跑浏览器测试。

## 翻译完整性测试必须读取实际发布的语言文件

**规则：** 校验翻译完整性时，直接读取每种语言的发布文件并按公开枚举核对缺失键；通过删除真实翻译键的故障注入确认测试会失败，不能用自造 fixture 或语言回退证明完整性。

- 原因：旧 `src/__tests__/copy.test.ts` 将手写中文文案同时注入中文和英文缓存，再断言这些文案存在；真实英文文件缺键也不会被这组测试发现。这是验证盲区，并不证明线上当时实际缺少英文翻译。
- 证据：[PR #650](https://github.com/redisread/gomate/pull/650)（`3bf7185f`）将测试改为直接导入 `public/locales/en/enums.json` 等发布文件，并遍历共享 schema 的枚举；PR 记录了临时删除英文枚举翻译时测试失败、恢复后通过。
- 检查方式：运行 `pnpm exec vitest run src/__tests__/copy.test.ts`；在隔离工作区临时移除一个受测英文枚举键，确认对应断言失败后恢复文件。不得仅验证缓存 fixture 或允许回退后的显示值。
- 出现记录：1 次验证盲区；2026-10-17。
- 复核记录：1 个日期；2026-10-17，对照 `3bf7185f` 前后的 fixture 与真实 JSON 导入、枚举断言，以及 PR 故障注入记录和通过的 `validate`。本轮未重复故障注入。

## 动效取消必须与退出清理一起管理

**规则：** 使用动画完成来释放退出节点时，同时定义动画取消、减少动态效果切换和节点重新进入的清理路径；在真实浏览器中主动中断动画验证节点释放及焦点，不以极短动画时长替代生命周期管理。

- 原因：封面相册依赖 Motion exit 完成回调，动态切换减少动态效果后旧卡片可能滞留。设置 0.001 秒退出时长不能保证已取消的原生动画完成回调到达。
- 证据：[PR #668 的 CI](https://github.com/redisread/gomate/actions/runs/39152033880) 在 `location-gallery.spec.ts` 连续三次得到 3 个卡片而非 1 个；基线 `4294bf66` 在本地通过主动取消原生退出动画稳定复现相同残留，原断言失败。该 CI 失败不是生产事故证明。
- 检查方式：运行相册浏览器测试，覆盖原生退出中断、减少动态效果即时切换、反向切回和焦点保持；单纯单元环境切图无法代表浏览器原生动画取消。
- 出现记录：1 次；2026-10-19。

## 上传结果必须服从表单重置边界

**规则：** 放弃修改或恢复草稿时显式废弃在途上传；不能只比较图片 URL，因为重置前后的图片值可能相同。验证真实表单操作后，旧成功结果不能重新填入封面或相册、不能重新标记表单已修改。

- 原因：上传组件没有卸载时，表单重置不会自动使旧回调失效；仅在 URL 变化时递增版本会漏掉同值重置。
- 证据：[PR #671 审查](https://github.com/redisread/gomate/pull/671#discussion_r4308181768) 指出同值重置遗漏；两个浏览器回归分别在旧封面与相册实现上显示迟到图片，加入表单重置版本后通过。此为本地复现，不是生产事故证明。
- 检查方式：修改名称、开始上传、确认放弃，表单重置后再释放上传响应，确认没有新图片且表单保持未修改；同时保留取消确认及普通字段编辑的行为。
- 出现记录：1 次；2026-10-19。

## 邮件发送必须检查供应商返回值

**规则：** 对邮件传输同时测试 HTTP 失败、返回 error 和抛异常，不能只靠 catch 判断发送成功。

- 原因：验证、重置和欢迎邮件忽略 Resend 返回值，HTTP 422 被误报成功；反馈邮件原有检查未被其他模板复用。
- 证据：基线 `4b1f937c` 使用实际 SDK 与模拟 HTTP 422，三个发送函数返回 success:true；统一传输边界后回归通过。这是本地复现，不是生产事故证明。
- 检查方式：运行 `src/server/lib/email-http.test.ts` 与 `src/server/lib/resend-http.test.ts`，同时保留超时不重试与日志脱敏测试。
- 出现记录：1 次；2026-10-21。

## 主题 class 只能有一个状态来源

**规则：** 从暗色 Cookie 首屏进入后，验证切换到浅色时根节点和页面背景一起改变。

- 原因：Layout 同时在 html 和 body 写 dark；客户端切换 html 后，body 仍保留暗色。
- 证据：基线 `4b1f937c` 构建产物浏览器回归中，切换 html 后 body 背景仍为暗色。
- 检查方式：运行 `e2e/layout-boundaries.spec.ts`，覆盖亮暗初始状态、切换后的计算颜色及主题变量有效性。
- 出现记录：1 次；2026-10-21。

## 焦点恢复不能假定异步目标已经挂载

**规则：** 工具栏可先于内容启用时，焦点恢复应保留目标直到对应节点就绪；用户已主动移到别处时不抢焦点。Tab 测试先等待可交互目标就绪，再验证真实按键顺序。

- 原因：地图返回按钮先于 SVG 轮廓出现，旧实现只在下一帧尝试聚焦一次，慢网下目标不存在时会丢失恢复意图。
- 证据：[PR #682](https://github.com/redisread/gomate/pull/682) 的 CI 暴露返回焦点偶发失败；延迟地图 SVG、先点返回再释放响应的确定性回归在修复前失败。这是本地与 CI 复现，不是生产事故证明。
- 检查方式：运行 `e2e/home-map.spec.ts` 的延迟地图返回及可见 Tab 焦点回归，覆盖目标迟到和用户主动转移焦点。
- 出现记录：1 次；2026-11-01。

## 动画清理应覆盖响应式隐藏

当动画元素在断点切换中隐藏或移除时，清理应取消动画；提交中间样式前先确认元素仍参与布局。

- 原因是顶部导航滑块在动态 reduced-motion 与桌面切手机交错时，对已隐藏元素调用 Motion `stop()`，触发 WAAPI `commitStyles` 异常。
- 本次 `180332e0` 构建的本地 Chromium 表单验证记录了两次 `Target element is not rendered`，堆栈指向自已合并提交 `c96bf807` 引入的 `main-nav.tsx` 动画清理。
- 运行 `e2e/team-form-experience.spec.ts` 与 `e2e/main-navigation.spec.ts`，检查断点切换、动态 reduced-motion 和页面异常。
- 出现记录为 1 次，2026-11-06，本地复现。

## 认证转发统一规范化资源路径

**规则：** 调用 Better Auth handler 前规范化到 `/api/auth/*`，同时验证完整 URL 和本地 dispatcher 的资源相对 URL。

- 原因：原有退出处理直接转发请求，本地 dispatcher 已去掉 `/api` 前缀时，Better Auth 无法匹配 `/auth/sign-out`，返回 404。
- 证据：本次 iOS 隔离联调复现该入口返回 404；真实 D1 的 `native-auth.test.ts` 退出回归先失败，采用现有 `normalizeBetterAuthUrl` 后通过，并确认会话已撤销。此为本地验证。
- 检查方式：运行 `tests/worker/native-auth.test.ts` 的退出回归，断言 HTTP 200 及后续权威会话读取为空。
- 出现记录：1 次，2026-11-07。

## 表单日期与时钟必须来自同一时区和时间点

**规则：** 默认开始时间从一个完整的未来时间点拆分本地日期与时钟，最小可选日期另取本地今天；测试早晨、跨日、跨年及 UTC 两侧时区。

- 原因：创建队伍使用 UTC 日期和本地四小时后时钟拼接，在上海时区早上 7 点或晚上 10 点会得到过去 20 小时。
- 证据：[PR #704](https://github.com/redisread/gomate/pull/704)（`9b907482`）记录基线 `299d3c57` 的三项真实表单回归先失败，修复后上海与洛杉矶时区各 12 项通过；`src/components/features/teams/form/team-default-schedule.ts` 统一从同一时间点生成日期和时钟。这是本地复现，不是生产事故证明。
- 检查方式：运行 `src/__tests__/create-team-contract.test.tsx` 的默认时间用例，分别设置 `TZ=Asia/Shanghai` 和 `TZ=America/Los_Angeles`。
- 出现记录：1 次，2026-11-14。
- 复核记录：1 个日期；2026-11-15，在 `9b907482` 分别以 `TZ=Asia/Shanghai`、`TZ=America/Los_Angeles` 运行上述真实表单测试，各 20 项通过，包含早晨、跨日和跨年默认时间断言；未重复执行旧版本红灯验证。

## 海报回归必须覆盖真实媒体域名的代理路径

**规则：** 海报照片测试除同源 fixture 外，还要通过实际图片代理校验公开地点媒体域名，并保留近似域名、HTTP、重定向和非栅格内容的拒绝测试。

- 原因：已有海报成功测试使用同源图片，未覆盖 `cos.gomate.live` 被代理白名单遗漏的情况；详情可见的照片在海报中回退为文字卡。
- 证据：[Issue #700](https://github.com/redisread/gomate/issues/700) 的马峦山封面直接读取返回 200 image/jpeg，代理返回 403 Domain not allowed；`src/server/proxy-image.test.ts` 在修复前复现预期 200、实际 403。
- 检查方式：运行 `pnpm exec vitest run --config vitest.server.config.ts src/server/proxy-image.test.ts`，并用浏览器验证外链照片海报。
- 出现记录：1 次；2026-11-09。

## 异步清理改造必须同步 API 成功语义

**规则：** 将对象删除改为引用先提交、后台重试清理时，同步核对 OpenAPI 的成功条件与失败描述；用存储删除失败的回归结果逐句对照公开说明，不能只验证 HTTP 状态和响应 schema。

- 原因：头像删除改为可恢复清理后，公开 description 仍保留“成功清空头像引用并删除对象后返回”，同时又说明清理失败会重试，成功条件自相矛盾。已有故障测试验证了引用清空、对象暂留与后续恢复，但这些行为断言没有核对说明文字，无法拦截这类语义漂移。
- 证据：[PR #704](https://github.com/redisread/gomate/pull/704) 的合并提交 `9b9074820eda35c020b2a4c7aae1d3fa7467027e` 在 [upload.ts](https://github.com/redisread/gomate/blob/9b9074820eda35c020b2a4c7aae1d3fa7467027e/src/server/routes/upload.ts#L422) 保留上述描述，handler 清空引用后即使清理失败仍返回 200；[media-recovery.test.ts](https://github.com/redisread/gomate/blob/9b9074820eda35c020b2a4c7aae1d3fa7467027e/tests/worker/media-recovery.test.ts#L118) 明确断言 R2 删除失败时响应 200、对象仍存在。[PR #707](https://github.com/redisread/gomate/pull/707) 已将该说明列为待单独修正项；截至 `f33a5845209fec3f3ab1216528f229923b4ebafd` 仍存在。本项为已确认的文档冲突，不是生产数据删除事故证明。
- 检查方式：对照 `src/server/routes/upload.ts` 的 `deleteAvatarContract`、handler 和 `tests/worker/media-recovery.test.ts` 的存储不可用用例；有匹配构建时执行该 Workers 回归，再核对生成的公开 OpenAPI 描述是否准确区分“引用已移除”和“对象已清理”。修正描述后还需验证公开文档输出，本轮仅记录教训，不修改接口源码。
- 出现记录：1 次；2026-11-14 随 #704 合并引入；2026-12-04 复盘确认仍未修正，未计为重复发生。
- 复核记录：1 个日期；2026-12-04，静态对照上述提交、当前 handler、故障测试及 #707 披露，确认冲突与检查缺口。#707、#708、#709 的目标提交 `validate` 均成功；本轮未重跑 Workers 回归，也未读取生产 OpenAPI，CI 成功不能证明说明文字正确。

## 记录模板

```markdown
## <主题>

**规则：** <一句话说明在什么情况下应执行什么检查或操作。>

- 原因：<曾经出现什么错误，为什么原有检查没有发现。>
- 证据：<关联 PR、提交或问题链接，以及实际修复与验证结果。>
- 检查方式：<能复现该错误的测试、命令或审查步骤。>
- 出现记录：<次数；YYYY-MM-DD、YYYY-MM-DD。>
- 复核记录：<不同日期数；每个日期的实际检查、结果和未验证范围。同日只计一次。>
```

格式参考 [magpie 的 LESSONS.md](https://github.com/yetone/magpie/blob/main/LESSONS.md)。
